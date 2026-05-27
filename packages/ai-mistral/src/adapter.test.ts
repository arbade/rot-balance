import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { z } from "zod";

// ---------------------------------------------------------------------------
// Mock the Mistral SDK before importing the adapter
// ---------------------------------------------------------------------------

const mockComplete = vi.fn();
const mockStream = vi.fn();

vi.mock("@mistralai/mistralai", () => {
  class MockMistral {
    chat = {
      complete: mockComplete,
      stream: mockStream,
    };
  }

  return { Mistral: MockMistral };
});

import { MistralAdapter } from "./adapter.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeCompletionResponse(
  content: string,
  model = "mistral-large-latest",
) {
  return {
    choices: [
      {
        message: { role: "assistant", content },
        finishReason: "stop",
        index: 0,
      },
    ],
    model,
    usage: {
      promptTokens: 10,
      completionTokens: 20,
    },
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("MistralAdapter", () => {
  const FAKE_KEY = "test-mistral-api-key";
  let adapter: MistralAdapter;

  beforeEach(() => {
    adapter = new MistralAdapter({ apiKey: FAKE_KEY });
    mockComplete.mockReset();
    mockStream.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ---- Constructor ---------------------------------------------------------

  describe("constructor", () => {
    it("throws when no API key is available", () => {
      const original = process.env.MISTRAL_API_KEY;
      delete process.env.MISTRAL_API_KEY;
      try {
        expect(() => new MistralAdapter()).toThrow(
          /Mistral API key is required/,
        );
      } finally {
        if (original !== undefined) {
          process.env.MISTRAL_API_KEY = original;
        }
      }
    });

    it("falls back to MISTRAL_API_KEY env var", () => {
      const original = process.env.MISTRAL_API_KEY;
      process.env.MISTRAL_API_KEY = "env-key";
      try {
        const a = new MistralAdapter();
        expect(a.name).toBe("mistral");
      } finally {
        if (original === undefined) {
          delete process.env.MISTRAL_API_KEY;
        } else {
          process.env.MISTRAL_API_KEY = original;
        }
      }
    });

    it("uses the provided apiKey", () => {
      const a = new MistralAdapter({ apiKey: "explicit-key" });
      expect(a.name).toBe("mistral");
    });
  });

  // ---- Metadata ------------------------------------------------------------

  describe("metadata", () => {
    it('has name "mistral"', () => {
      expect(adapter.name).toBe("mistral");
    });

    it("lists supported models", () => {
      expect(adapter.models.length).toBeGreaterThan(0);
      expect(adapter.models).toContain("mistral-large-latest");
      expect(adapter.models).toContain("mistral-small-latest");
      expect(adapter.models).toContain("codestral-latest");
      expect(adapter.models).toContain("mistral-embed");
    });
  });

  // ---- generate() without schema -------------------------------------------

  describe("generate() without schema", () => {
    it("returns correct content", async () => {
      mockComplete.mockResolvedValueOnce(
        makeCompletionResponse("Hello from Mistral!"),
      );

      const result = await adapter.generate({
        model: "mistral-large-latest",
        systemPrompt: "You are helpful.",
        messages: [{ role: "user", content: "Say hello" }],
      });

      expect(result.content).toBe("Hello from Mistral!");
      expect(result.usage.inputTokens).toBe(10);
      expect(result.usage.outputTokens).toBe(20);
      expect(result.model).toBe("mistral-large-latest");
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
      expect(result.cached).toBe(false);
    });

    it("passes temperature and maxTokens", async () => {
      mockComplete.mockResolvedValueOnce(
        makeCompletionResponse("ok"),
      );

      await adapter.generate({
        model: "mistral-large-latest",
        systemPrompt: "Be concise.",
        messages: [{ role: "user", content: "hi" }],
        temperature: 0.7,
        maxTokens: 200,
      });

      expect(mockComplete).toHaveBeenCalledOnce();
      const callArgs = mockComplete.mock.calls[0][0];
      expect(callArgs.temperature).toBe(0.7);
      expect(callArgs.maxTokens).toBe(200);
    });

    it("includes system prompt as a system message", async () => {
      mockComplete.mockResolvedValueOnce(
        makeCompletionResponse("ok"),
      );

      await adapter.generate({
        model: "mistral-large-latest",
        systemPrompt: "You are a poet.",
        messages: [{ role: "user", content: "Write a haiku" }],
      });

      const callArgs = mockComplete.mock.calls[0][0];
      expect(callArgs.messages[0]).toEqual({
        role: "system",
        content: "You are a poet.",
      });
      expect(callArgs.messages[1]).toEqual({
        role: "user",
        content: "Write a haiku",
      });
    });
  });

  // ---- generate() with schema ----------------------------------------------

  describe("generate() with schema", () => {
    const TestSchema = z.object({
      name: z.string(),
      age: z.number(),
    });

    it("parses structured output through the schema", async () => {
      mockComplete.mockResolvedValueOnce(
        makeCompletionResponse(JSON.stringify({ name: "Alice", age: 30 })),
      );

      const result = await adapter.generate({
        model: "mistral-large-latest",
        systemPrompt: "Extract info.",
        messages: [
          { role: "user", content: "Alice is 30 years old." },
        ],
        schema: TestSchema,
      });

      expect(result.content).toEqual({ name: "Alice", age: 30 });
    });

    it("sends responseFormat json_object when schema is provided", async () => {
      mockComplete.mockResolvedValueOnce(
        makeCompletionResponse(JSON.stringify({ name: "Bob", age: 25 })),
      );

      await adapter.generate({
        model: "mistral-large-latest",
        systemPrompt: "",
        messages: [{ role: "user", content: "Bob, 25" }],
        schema: TestSchema,
      });

      const callArgs = mockComplete.mock.calls[0][0];
      expect(callArgs.responseFormat).toEqual({ type: "json_object" });
    });
  });

  // ---- stream() ------------------------------------------------------------

  describe("stream()", () => {
    it("yields text chunks and done", async () => {
      mockStream.mockResolvedValueOnce(
        (async function* () {
          yield {
            data: {
              choices: [{ delta: { content: "Hello" } }],
            },
          };
          yield {
            data: {
              choices: [{ delta: { content: " world" } }],
            },
          };
        })(),
      );

      const chunks: import("@rot-balance/core").StreamChunk[] = [];
      for await (const chunk of adapter.stream({
        model: "mistral-large-latest",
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

    it("yields error on failure", async () => {
      mockStream.mockRejectedValueOnce(new Error("stream failure"));

      const chunks: import("@rot-balance/core").StreamChunk[] = [];
      for await (const chunk of adapter.stream({
        model: "mistral-large-latest",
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
      mockComplete.mockResolvedValueOnce(
        makeCompletionResponse("hi"),
      );

      const result = await adapter.healthCheck();

      expect(result.ok).toBe(true);
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
      expect(result.error).toBeUndefined();
    });

    it("returns ok:false on error", async () => {
      mockComplete.mockRejectedValueOnce(new Error("connection refused"));

      const result = await adapter.healthCheck();

      expect(result.ok).toBe(false);
      expect(result.error).toBe("connection refused");
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    });
  });

  // ---- Error handling ------------------------------------------------------

  describe("error handling", () => {
    it("normalizes auth errors (401)", async () => {
      const authError = new Error("Unauthorized");
      (authError as { statusCode?: number }).statusCode = 401;
      mockComplete.mockRejectedValueOnce(authError);

      await expect(
        adapter.generate({
          model: "mistral-large-latest",
          systemPrompt: "",
          messages: [{ role: "user", content: "hi" }],
        }),
      ).rejects.toThrow(/authentication failed/);
    });

    it("normalizes rate limit errors (429)", async () => {
      const rateLimitError = new Error("Too Many Requests");
      (rateLimitError as { statusCode?: number }).statusCode = 429;
      mockComplete.mockRejectedValueOnce(rateLimitError);

      await expect(
        adapter.generate({
          model: "mistral-large-latest",
          systemPrompt: "",
          messages: [{ role: "user", content: "hi" }],
        }),
      ).rejects.toThrow(/rate limit exceeded/);
    });

    it("normalizes server errors (5xx)", async () => {
      const serverError = new Error("Internal Server Error");
      (serverError as { statusCode?: number }).statusCode = 502;
      mockComplete.mockRejectedValueOnce(serverError);

      await expect(
        adapter.generate({
          model: "mistral-large-latest",
          systemPrompt: "",
          messages: [{ role: "user", content: "hi" }],
        }),
      ).rejects.toThrow(/server error/);
    });

    it("handles timeout", async () => {
      mockComplete.mockReturnValueOnce(
        new Promise(() => {
          /* never resolves */
        }),
      );

      await expect(
        adapter.generate({
          model: "mistral-large-latest",
          systemPrompt: "",
          messages: [{ role: "user", content: "hi" }],
          timeout: 50,
        }),
      ).rejects.toThrow(/timed out after 50ms/);
    });
  });
});
