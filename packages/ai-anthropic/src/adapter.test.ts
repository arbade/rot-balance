import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { z } from "zod";

// ---------------------------------------------------------------------------
// Mock the Anthropic SDK before importing the adapter
// ---------------------------------------------------------------------------

const mockCreate = vi.fn();
const mockStream = vi.fn();

vi.mock("@anthropic-ai/sdk", () => {
  class APIError extends Error {
    status: number;
    headers: unknown;
    error: unknown;
    constructor(
      status: number,
      error: unknown,
      message: string | undefined,
      headers: unknown,
    ) {
      super(message ?? String(error));
      this.status = status;
      this.error = error;
      this.headers = headers;
      this.name = "APIError";
    }
  }

  class MockAnthropic {
    messages = {
      create: mockCreate,
      stream: mockStream,
    };
  }

  (MockAnthropic as unknown as Record<string, unknown>).APIError = APIError;

  return { default: MockAnthropic, APIError };
});

import { AnthropicAdapter } from "./adapter.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeTextResponse(text: string, model = "claude-sonnet-4-20250514") {
  return {
    content: [{ type: "text", text }],
    model,
    usage: {
      input_tokens: 10,
      output_tokens: 20,
    },
  };
}

function makeToolUseResponse(
  input: unknown,
  model = "claude-sonnet-4-20250514",
) {
  return {
    content: [
      {
        type: "tool_use",
        id: "tool_123",
        name: "structured_output",
        input,
      },
    ],
    model,
    usage: {
      input_tokens: 15,
      output_tokens: 30,
      cache_read_input_tokens: 5,
    },
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("AnthropicAdapter", () => {
  const FAKE_KEY = "sk-ant-test-fake-key";
  let adapter: AnthropicAdapter;

  beforeEach(() => {
    adapter = new AnthropicAdapter({ apiKey: FAKE_KEY });
    mockCreate.mockReset();
    mockStream.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ---- Constructor ---------------------------------------------------------

  describe("constructor", () => {
    it("uses the provided apiKey", () => {
      const a = new AnthropicAdapter({ apiKey: "sk-explicit" });
      expect(a.name).toBe("anthropic");
    });

    it("falls back to ANTHROPIC_API_KEY env var", () => {
      const original = process.env.ANTHROPIC_API_KEY;
      process.env.ANTHROPIC_API_KEY = "sk-env-key";
      try {
        const a = new AnthropicAdapter();
        expect(a.name).toBe("anthropic");
      } finally {
        if (original === undefined) {
          delete process.env.ANTHROPIC_API_KEY;
        } else {
          process.env.ANTHROPIC_API_KEY = original;
        }
      }
    });

    it("throws when no API key is available", () => {
      const original = process.env.ANTHROPIC_API_KEY;
      delete process.env.ANTHROPIC_API_KEY;
      try {
        expect(() => new AnthropicAdapter()).toThrow(
          /Anthropic API key is required/,
        );
      } finally {
        if (original !== undefined) {
          process.env.ANTHROPIC_API_KEY = original;
        }
      }
    });
  });

  // ---- Metadata ------------------------------------------------------------

  describe("metadata", () => {
    it('has name "anthropic"', () => {
      expect(adapter.name).toBe("anthropic");
    });

    it("lists supported models", () => {
      expect(adapter.models).toContain("claude-sonnet-4-20250514");
      expect(adapter.models).toContain("claude-opus-4-20250514");
      expect(adapter.models).toContain("claude-haiku-4-20250514");
    });
  });

  // ---- generate() without schema -------------------------------------------

  describe("generate() without schema", () => {
    it("returns text content as T", async () => {
      mockCreate.mockResolvedValueOnce(
        makeTextResponse("Hello, world!"),
      );

      const result = await adapter.generate({
        model: "claude-sonnet-4-20250514",
        systemPrompt: "You are helpful.",
        messages: [{ role: "user", content: "Say hello" }],
      });

      expect(result.content).toBe("Hello, world!");
      expect(result.usage.inputTokens).toBe(10);
      expect(result.usage.outputTokens).toBe(20);
      expect(result.model).toBe("claude-sonnet-4-20250514");
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
      expect(result.cached).toBe(false);
    });

    it("passes system prompt and temperature correctly", async () => {
      mockCreate.mockResolvedValueOnce(makeTextResponse("ok"));

      await adapter.generate({
        model: "claude-sonnet-4-20250514",
        systemPrompt: "Be concise.",
        messages: [{ role: "user", content: "hi" }],
        temperature: 0.5,
        maxTokens: 100,
      });

      expect(mockCreate).toHaveBeenCalledOnce();
      const callArgs = mockCreate.mock.calls[0][0];
      expect(callArgs.system).toBe("Be concise.");
      expect(callArgs.temperature).toBe(0.5);
      expect(callArgs.max_tokens).toBe(100);
    });

    it("filters out system messages from the messages array", async () => {
      mockCreate.mockResolvedValueOnce(makeTextResponse("ok"));

      await adapter.generate({
        model: "claude-sonnet-4-20250514",
        systemPrompt: "sys",
        messages: [
          { role: "system", content: "should be filtered" },
          { role: "user", content: "hi" },
        ],
      });

      const callArgs = mockCreate.mock.calls[0][0];
      expect(callArgs.messages).toEqual([
        { role: "user", content: "hi" },
      ]);
    });

    it("defaults maxTokens to 4096", async () => {
      mockCreate.mockResolvedValueOnce(makeTextResponse("ok"));

      await adapter.generate({
        model: "claude-sonnet-4-20250514",
        systemPrompt: "",
        messages: [{ role: "user", content: "hi" }],
      });

      const callArgs = mockCreate.mock.calls[0][0];
      expect(callArgs.max_tokens).toBe(4096);
    });
  });

  // ---- generate() with schema ----------------------------------------------

  describe("generate() with schema", () => {
    const TestSchema = z.object({
      name: z.string(),
      age: z.number(),
    });

    it("returns structured output parsed through the schema", async () => {
      mockCreate.mockResolvedValueOnce(
        makeToolUseResponse({ name: "Alice", age: 30 }),
      );

      const result = await adapter.generate({
        model: "claude-sonnet-4-20250514",
        systemPrompt: "Extract info.",
        messages: [
          { role: "user", content: "Alice is 30 years old." },
        ],
        schema: TestSchema,
      });

      expect(result.content).toEqual({ name: "Alice", age: 30 });
      expect(result.cached).toBe(true); // cache_read_input_tokens > 0
    });

    it("sends a tool with forced tool_choice", async () => {
      mockCreate.mockResolvedValueOnce(
        makeToolUseResponse({ name: "Bob", age: 25 }),
      );

      await adapter.generate({
        model: "claude-sonnet-4-20250514",
        systemPrompt: "",
        messages: [{ role: "user", content: "Bob, 25" }],
        schema: TestSchema,
      });

      const callArgs = mockCreate.mock.calls[0][0];
      expect(callArgs.tools).toHaveLength(1);
      expect(callArgs.tools[0].name).toBe("structured_output");
      expect(callArgs.tool_choice).toEqual({
        type: "tool",
        name: "structured_output",
      });
    });

    it("throws when no tool_use block in response", async () => {
      mockCreate.mockResolvedValueOnce(
        makeTextResponse("oops"),
      );

      await expect(
        adapter.generate({
          model: "claude-sonnet-4-20250514",
          systemPrompt: "",
          messages: [{ role: "user", content: "hi" }],
          schema: TestSchema,
        }),
      ).rejects.toThrow(/Expected structured output via tool_use/);
    });
  });

  // ---- stream() ------------------------------------------------------------

  describe("stream()", () => {
    it("yields text and done chunks", async () => {
      const events = [
        {
          type: "content_block_delta",
          index: 0,
          delta: { type: "text_delta", text: "Hello" },
        },
        {
          type: "content_block_delta",
          index: 0,
          delta: { type: "text_delta", text: " world" },
        },
        { type: "message_stop" },
      ];

      mockStream.mockReturnValueOnce(
        (async function* () {
          for (const e of events) yield e;
        })(),
      );

      const chunks: import("@rot-balance/core").StreamChunk[] = [];
      for await (const chunk of adapter.stream({
        model: "claude-sonnet-4-20250514",
        systemPrompt: "hi",
        messages: [{ role: "user", content: "hello" }],
      })) {
        chunks.push(chunk);
      }

      expect(chunks).toHaveLength(3);
      expect(chunks[0]).toEqual({ type: "text", content: "Hello" });
      expect(chunks[1]).toEqual({ type: "text", content: " world" });
      expect(chunks[2]).toEqual({ type: "done", content: "" });
    });

    it("yields tool_call chunks for input_json_delta", async () => {
      const events = [
        {
          type: "content_block_delta",
          index: 0,
          delta: { type: "input_json_delta", partial_json: '{"key":' },
        },
        {
          type: "content_block_delta",
          index: 0,
          delta: { type: "input_json_delta", partial_json: '"val"}' },
        },
        { type: "message_stop" },
      ];

      mockStream.mockReturnValueOnce(
        (async function* () {
          for (const e of events) yield e;
        })(),
      );

      const chunks: import("@rot-balance/core").StreamChunk[] = [];
      for await (const chunk of adapter.stream({
        model: "claude-sonnet-4-20250514",
        systemPrompt: "",
        messages: [{ role: "user", content: "hi" }],
      })) {
        chunks.push(chunk);
      }

      expect(chunks[0].type).toBe("tool_call");
      expect(chunks[0].content).toBe('{"key":');
    });

    it("yields error chunk on SDK failure", async () => {
      mockStream.mockReturnValueOnce(
        (async function* () {
          throw new Error("stream failure");
        })(),
      );

      const chunks: import("@rot-balance/core").StreamChunk[] = [];
      for await (const chunk of adapter.stream({
        model: "claude-sonnet-4-20250514",
        systemPrompt: "",
        messages: [{ role: "user", content: "hi" }],
      })) {
        chunks.push(chunk);
      }

      expect(chunks).toHaveLength(1);
      expect(chunks[0].type).toBe("error");
      expect(chunks[0].content).toBe("stream failure");
    });
  });

  // ---- healthCheck() -------------------------------------------------------

  describe("healthCheck()", () => {
    it("returns ok:true on success", async () => {
      mockCreate.mockResolvedValueOnce(
        makeTextResponse("hi", "claude-sonnet-4-20250514"),
      );

      const result = await adapter.healthCheck();

      expect(result.ok).toBe(true);
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
      expect(result.error).toBeUndefined();
    });

    it("returns ok:false on failure", async () => {
      mockCreate.mockRejectedValueOnce(new Error("connection refused"));

      const result = await adapter.healthCheck();

      expect(result.ok).toBe(false);
      expect(result.error).toBe("connection refused");
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    });

    it("sends minimal request (1 max_token)", async () => {
      mockCreate.mockResolvedValueOnce(
        makeTextResponse("h"),
      );

      await adapter.healthCheck();

      const callArgs = mockCreate.mock.calls[0][0];
      expect(callArgs.max_tokens).toBe(1);
      expect(callArgs.messages).toEqual([
        { role: "user", content: "hi" },
      ]);
    });
  });

  // ---- Error handling ------------------------------------------------------

  describe("error handling", () => {
    it("wraps 401 as authentication error", async () => {
      const { APIError } = await import("@anthropic-ai/sdk");
      mockCreate.mockRejectedValueOnce(
        new APIError(401, undefined, "Unauthorized", undefined),
      );

      await expect(
        adapter.generate({
          model: "claude-sonnet-4-20250514",
          systemPrompt: "",
          messages: [{ role: "user", content: "hi" }],
        }),
      ).rejects.toThrow(/authentication failed/);
    });

    it("wraps 429 as rate limit error", async () => {
      const { APIError } = await import("@anthropic-ai/sdk");
      mockCreate.mockRejectedValueOnce(
        new APIError(429, undefined, "Rate limited", undefined),
      );

      await expect(
        adapter.generate({
          model: "claude-sonnet-4-20250514",
          systemPrompt: "",
          messages: [{ role: "user", content: "hi" }],
        }),
      ).rejects.toThrow(/rate limit exceeded/);
    });

    it("wraps 5xx as server error", async () => {
      const { APIError } = await import("@anthropic-ai/sdk");
      mockCreate.mockRejectedValueOnce(
        new APIError(502, undefined, "Bad Gateway", undefined),
      );

      await expect(
        adapter.generate({
          model: "claude-sonnet-4-20250514",
          systemPrompt: "",
          messages: [{ role: "user", content: "hi" }],
        }),
      ).rejects.toThrow(/server error/);
    });

    it("handles timeout", async () => {
      // Create a promise that never resolves
      mockCreate.mockReturnValueOnce(
        new Promise(() => {
          /* never resolves */
        }),
      );

      await expect(
        adapter.generate({
          model: "claude-sonnet-4-20250514",
          systemPrompt: "",
          messages: [{ role: "user", content: "hi" }],
          timeout: 50,
        }),
      ).rejects.toThrow(/timed out after 50ms/);
    });
  });
});
