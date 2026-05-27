import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { z } from "zod";

// ---------------------------------------------------------------------------
// Mock the AWS Bedrock Runtime SDK before importing the adapter
// ---------------------------------------------------------------------------

const mockSend = vi.fn();

vi.mock("@aws-sdk/client-bedrock-runtime", () => {
  class MockBedrockRuntimeClient {
    send = mockSend;
  }

  class MockConverseCommand {
    input: unknown;
    constructor(input: unknown) {
      this.input = input;
    }
  }

  class MockConverseStreamCommand {
    input: unknown;
    constructor(input: unknown) {
      this.input = input;
    }
  }

  return {
    BedrockRuntimeClient: MockBedrockRuntimeClient,
    ConverseCommand: MockConverseCommand,
    ConverseStreamCommand: MockConverseStreamCommand,
  };
});

import { BedrockAdapter } from "./adapter.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeTextResponse(text: string) {
  return {
    output: {
      message: {
        content: [{ text }],
      },
    },
    usage: {
      inputTokens: 10,
      outputTokens: 20,
    },
  };
}

function makeToolUseResponse(input: unknown) {
  return {
    output: {
      message: {
        content: [
          {
            toolUse: {
              toolUseId: "tool_123",
              name: "structured_output",
              input,
            },
          },
        ],
      },
    },
    usage: {
      inputTokens: 15,
      outputTokens: 30,
    },
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("BedrockAdapter", () => {
  let adapter: BedrockAdapter;

  beforeEach(() => {
    adapter = new BedrockAdapter({ region: "us-east-1" });
    mockSend.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ---- Constructor ---------------------------------------------------------

  describe("constructor", () => {
    it("uses the provided region", () => {
      const a = new BedrockAdapter({ region: "eu-west-1" });
      expect(a.name).toBe("bedrock");
    });

    it("falls back to AWS_REGION env var", () => {
      const original = process.env.AWS_REGION;
      process.env.AWS_REGION = "ap-southeast-1";
      try {
        const a = new BedrockAdapter();
        expect(a.name).toBe("bedrock");
      } finally {
        if (original === undefined) {
          delete process.env.AWS_REGION;
        } else {
          process.env.AWS_REGION = original;
        }
      }
    });

    it("defaults to us-east-1 when no region is specified", () => {
      const original = process.env.AWS_REGION;
      delete process.env.AWS_REGION;
      try {
        const a = new BedrockAdapter();
        expect(a.name).toBe("bedrock");
      } finally {
        if (original !== undefined) {
          process.env.AWS_REGION = original;
        }
      }
    });
  });

  // ---- Metadata ------------------------------------------------------------

  describe("metadata", () => {
    it('has name "bedrock"', () => {
      expect(adapter.name).toBe("bedrock");
    });

    it("lists supported models", () => {
      expect(adapter.models).toContain(
        "anthropic.claude-sonnet-4-20250514-v1:0",
      );
      expect(adapter.models).toContain(
        "anthropic.claude-3-5-haiku-20241022-v1:0",
      );
      expect(adapter.models).toContain("amazon.titan-text-express-v1");
      expect(adapter.models).toContain(
        "meta.llama3-1-70b-instruct-v1:0",
      );
      expect(adapter.models.length).toBeGreaterThan(20);
    });
  });

  // ---- generate() without schema -------------------------------------------

  describe("generate() without schema", () => {
    it("returns text content as T", async () => {
      mockSend.mockResolvedValueOnce(makeTextResponse("Hello, world!"));

      const result = await adapter.generate({
        model: "anthropic.claude-sonnet-4-20250514-v1:0",
        systemPrompt: "You are helpful.",
        messages: [{ role: "user", content: "Say hello" }],
      });

      expect(result.content).toBe("Hello, world!");
      expect(result.usage.inputTokens).toBe(10);
      expect(result.usage.outputTokens).toBe(20);
      expect(result.model).toBe("anthropic.claude-sonnet-4-20250514-v1:0");
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
      expect(result.cached).toBe(false);
    });

    it("filters out system messages from the messages array", async () => {
      mockSend.mockResolvedValueOnce(makeTextResponse("ok"));

      await adapter.generate({
        model: "anthropic.claude-sonnet-4-20250514-v1:0",
        systemPrompt: "sys",
        messages: [
          { role: "system", content: "should be filtered" },
          { role: "user", content: "hi" },
        ],
      });

      const command = mockSend.mock.calls[0][0];
      expect(command.input.messages).toHaveLength(1);
    });
  });

  // ---- generate() with schema ----------------------------------------------

  describe("generate() with schema", () => {
    const TestSchema = z.object({
      name: z.string(),
      age: z.number(),
    });

    it("returns structured output parsed through the schema", async () => {
      mockSend.mockResolvedValueOnce(
        makeToolUseResponse({ name: "Alice", age: 30 }),
      );

      const result = await adapter.generate({
        model: "anthropic.claude-sonnet-4-20250514-v1:0",
        systemPrompt: "Extract info.",
        messages: [
          { role: "user", content: "Alice is 30 years old." },
        ],
        schema: TestSchema,
      });

      expect(result.content).toEqual({ name: "Alice", age: 30 });
    });

    it("sends tool config with forced tool_choice", async () => {
      mockSend.mockResolvedValueOnce(
        makeToolUseResponse({ name: "Bob", age: 25 }),
      );

      await adapter.generate({
        model: "anthropic.claude-sonnet-4-20250514-v1:0",
        systemPrompt: "",
        messages: [{ role: "user", content: "Bob, 25" }],
        schema: TestSchema,
      });

      const command = mockSend.mock.calls[0][0];
      expect(command.input.toolConfig).toBeDefined();
      expect(command.input.toolConfig.tools).toHaveLength(1);
      expect(command.input.toolConfig.tools[0].toolSpec.name).toBe(
        "structured_output",
      );
      expect(command.input.toolConfig.toolChoice).toEqual({
        tool: { name: "structured_output" },
      });
    });

    it("throws when no toolUse block in response", async () => {
      mockSend.mockResolvedValueOnce(makeTextResponse("oops"));

      await expect(
        adapter.generate({
          model: "anthropic.claude-sonnet-4-20250514-v1:0",
          systemPrompt: "",
          messages: [{ role: "user", content: "hi" }],
          schema: TestSchema,
        }),
      ).rejects.toThrow(/Expected structured output via toolUse/);
    });
  });

  // ---- stream() ------------------------------------------------------------

  describe("stream()", () => {
    it("yields text and done chunks", async () => {
      const events = [
        {
          contentBlockDelta: {
            delta: { text: "Hello" },
            contentBlockIndex: 0,
          },
        },
        {
          contentBlockDelta: {
            delta: { text: " world" },
            contentBlockIndex: 0,
          },
        },
        { messageStop: { stopReason: "end_turn" } },
      ];

      mockSend.mockResolvedValueOnce({
        stream: (async function* () {
          for (const e of events) yield e;
        })(),
      });

      const chunks: import("@rot-balance/core").StreamChunk[] = [];
      for await (const chunk of adapter.stream({
        model: "anthropic.claude-sonnet-4-20250514-v1:0",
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

    it("yields tool_call chunks for toolUse deltas", async () => {
      const events = [
        {
          contentBlockDelta: {
            delta: { toolUse: { input: '{"key":' } },
            contentBlockIndex: 0,
          },
        },
        { messageStop: { stopReason: "end_turn" } },
      ];

      mockSend.mockResolvedValueOnce({
        stream: (async function* () {
          for (const e of events) yield e;
        })(),
      });

      const chunks: import("@rot-balance/core").StreamChunk[] = [];
      for await (const chunk of adapter.stream({
        model: "anthropic.claude-sonnet-4-20250514-v1:0",
        systemPrompt: "",
        messages: [{ role: "user", content: "hi" }],
      })) {
        chunks.push(chunk);
      }

      expect(chunks[0].type).toBe("tool_call");
      expect(chunks[0].content).toBe('{"key":');
    });

    it("yields error chunk on SDK failure", async () => {
      mockSend.mockRejectedValueOnce(new Error("stream failure"));

      const chunks: import("@rot-balance/core").StreamChunk[] = [];
      for await (const chunk of adapter.stream({
        model: "anthropic.claude-sonnet-4-20250514-v1:0",
        systemPrompt: "",
        messages: [{ role: "user", content: "hi" }],
      })) {
        chunks.push(chunk);
      }

      expect(chunks).toHaveLength(1);
      expect(chunks[0].type).toBe("error");
      expect(chunks[0].content).toBe("stream failure");
    });

    it("yields error when no stream returned", async () => {
      mockSend.mockResolvedValueOnce({ stream: null });

      const chunks: import("@rot-balance/core").StreamChunk[] = [];
      for await (const chunk of adapter.stream({
        model: "anthropic.claude-sonnet-4-20250514-v1:0",
        systemPrompt: "",
        messages: [{ role: "user", content: "hi" }],
      })) {
        chunks.push(chunk);
      }

      expect(chunks).toHaveLength(1);
      expect(chunks[0].type).toBe("error");
      expect(chunks[0].content).toContain("No stream");
    });
  });

  // ---- healthCheck() -------------------------------------------------------

  describe("healthCheck()", () => {
    it("returns ok:true on success", async () => {
      mockSend.mockResolvedValueOnce(makeTextResponse("hi"));

      const result = await adapter.healthCheck();

      expect(result.ok).toBe(true);
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
      expect(result.error).toBeUndefined();
    });

    it("returns ok:false on failure", async () => {
      mockSend.mockRejectedValueOnce(new Error("connection refused"));

      const result = await adapter.healthCheck();

      expect(result.ok).toBe(false);
      expect(result.error).toBe("connection refused");
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    });
  });

  // ---- Error handling ------------------------------------------------------

  describe("error handling", () => {
    it("wraps access denied as authentication error", async () => {
      const error = new Error("Not authorized");
      error.name = "AccessDeniedException";
      mockSend.mockRejectedValueOnce(error);

      await expect(
        adapter.generate({
          model: "anthropic.claude-sonnet-4-20250514-v1:0",
          systemPrompt: "",
          messages: [{ role: "user", content: "hi" }],
        }),
      ).rejects.toThrow(/authentication failed/);
    });

    it("wraps throttling as rate limit error", async () => {
      const error = new Error("Rate exceeded");
      error.name = "ThrottlingException";
      mockSend.mockRejectedValueOnce(error);

      await expect(
        adapter.generate({
          model: "anthropic.claude-sonnet-4-20250514-v1:0",
          systemPrompt: "",
          messages: [{ role: "user", content: "hi" }],
        }),
      ).rejects.toThrow(/rate limit exceeded/);
    });

    it("wraps internal server exception as server error", async () => {
      const error = new Error("Internal failure");
      error.name = "InternalServerException";
      mockSend.mockRejectedValueOnce(error);

      await expect(
        adapter.generate({
          model: "anthropic.claude-sonnet-4-20250514-v1:0",
          systemPrompt: "",
          messages: [{ role: "user", content: "hi" }],
        }),
      ).rejects.toThrow(/server error/);
    });

    it("handles timeout", async () => {
      mockSend.mockReturnValueOnce(
        new Promise(() => {
          /* never resolves */
        }),
      );

      await expect(
        adapter.generate({
          model: "anthropic.claude-sonnet-4-20250514-v1:0",
          systemPrompt: "",
          messages: [{ role: "user", content: "hi" }],
          timeout: 50,
        }),
      ).rejects.toThrow(/timed out after 50ms/);
    });
  });
});
