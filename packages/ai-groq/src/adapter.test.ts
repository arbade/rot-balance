import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { GroqAdapter } from "./adapter.js";

// ---------------------------------------------------------------------------
// Mock the OpenAI SDK
// ---------------------------------------------------------------------------
const mockCreate = vi.fn();

vi.mock("openai", () => {
  class MockAPIError extends Error {
    status: number;
    constructor(status: number, message: string) {
      super(message);
      this.status = status;
      this.name = "APIError";
    }
  }

  const MockOpenAI = vi.fn().mockImplementation(() => ({
    chat: {
      completions: {
        create: mockCreate,
      },
    },
  }));

  (MockOpenAI as unknown as Record<string, unknown>).APIError = MockAPIError;

  return { default: MockOpenAI, APIError: MockAPIError };
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function baseParams(overrides: Record<string, unknown> = {}) {
  return {
    model: "llama-3.3-70b-versatile",
    systemPrompt: "You are a helpful assistant.",
    messages: [{ role: "user" as const, content: "Hello" }],
    ...overrides,
  };
}

function completionResponse(
  content: string,
  model = "llama-3.3-70b-versatile",
) {
  return {
    id: "chatcmpl-abc",
    object: "chat.completion",
    model,
    choices: [
      {
        index: 0,
        message: { role: "assistant", content },
        finish_reason: "stop",
      },
    ],
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------
describe("GroqAdapter", () => {
  const ENV_KEY = "test-env-groq-key";
  let savedEnv: string | undefined;

  beforeEach(() => {
    savedEnv = process.env.GROQ_API_KEY;
    process.env.GROQ_API_KEY = ENV_KEY;
    mockCreate.mockReset();
  });

  afterEach(() => {
    if (savedEnv !== undefined) {
      process.env.GROQ_API_KEY = savedEnv;
    } else {
      delete process.env.GROQ_API_KEY;
    }
  });

  // ---------- Constructor -------------------------------------------------

  describe("constructor", () => {
    it("throws when no API key is available", () => {
      delete process.env.GROQ_API_KEY;
      expect(() => new GroqAdapter()).toThrow("API key is required");
    });

    it("uses env var fallback for API key", () => {
      const adapter = new GroqAdapter();
      expect(adapter.name).toBe("groq");
      expect(adapter.models).toContain("llama-3.3-70b-versatile");
    });

    it("passes custom baseURL to the SDK", async () => {
      const { default: MockOpenAI } = await import("openai");
      new GroqAdapter({
        apiKey: "gsk-test",
        baseURL: "https://custom.groq.endpoint.com/v1",
      });

      expect(MockOpenAI).toHaveBeenCalledWith(
        expect.objectContaining({
          apiKey: "gsk-test",
          baseURL: "https://custom.groq.endpoint.com/v1",
        }),
      );
    });
  });

  // ---------- name --------------------------------------------------------

  describe("name", () => {
    it('is "groq"', () => {
      const adapter = new GroqAdapter();
      expect(adapter.name).toBe("groq");
    });
  });

  // ---------- models ------------------------------------------------------

  describe("models", () => {
    it("has the correct model list", () => {
      const adapter = new GroqAdapter();
      expect(adapter.models).toContain("llama-3.3-70b-versatile");
      expect(adapter.models).toContain("llama-3.1-8b-instant");
      expect(adapter.models).toContain("gemma2-9b-it");
      expect(adapter.models).toContain("mixtral-8x7b-32768");
      expect(adapter.models).toContain("deepseek-r1-distill-llama-70b");
      expect(adapter.models).toContain("qwen-qwq-32b");
      expect(adapter.models).toContain("whisper-large-v3");
      expect(adapter.models).toContain("whisper-large-v3-turbo");
      expect(adapter.models.length).toBe(13);
    });
  });

  // ---------- generate() --------------------------------------------------

  describe("generate()", () => {
    it("returns correct content", async () => {
      mockCreate.mockResolvedValueOnce(completionResponse("Hello back!"));

      const adapter = new GroqAdapter();
      const result = await adapter.generate(baseParams());

      expect(result.content).toBe("Hello back!");
      expect(result.usage.inputTokens).toBe(10);
      expect(result.usage.outputTokens).toBe(5);
      expect(result.model).toBe("llama-3.3-70b-versatile");
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
      expect(result.cached).toBe(false);
    });

    it("returns structured output when schema is provided", async () => {
      const structuredJson = JSON.stringify({
        name: "Alice",
        age: 30,
      });
      mockCreate.mockResolvedValueOnce(completionResponse(structuredJson));

      // Minimal Zod-like mock schema
      const mockSchema = {
        _def: {
          typeName: "ZodObject",
          shape: () => ({
            name: {
              _def: { typeName: "ZodString" },
            },
            age: {
              _def: { typeName: "ZodNumber" },
            },
          }),
        },
        parse: (v: unknown) => v,
      };

      const adapter = new GroqAdapter();
      const result = await adapter.generate(
        baseParams({ schema: mockSchema }),
      );

      expect(result.content).toEqual({ name: "Alice", age: 30 });

      // Verify response_format was sent
      expect(mockCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          response_format: expect.objectContaining({
            type: "json_schema",
            json_schema: expect.objectContaining({
              name: "output",
            }),
          }),
        }),
      );
    });
  });

  // ---------- stream() ----------------------------------------------------

  describe("stream()", () => {
    it("yields text chunks and done", async () => {
      const mockStream = (async function* () {
        yield {
          choices: [{ delta: { content: "Hello" }, index: 0 }],
        };
        yield {
          choices: [{ delta: { content: " world" }, index: 0 }],
        };
      })();

      mockCreate.mockResolvedValueOnce(mockStream);

      const adapter = new GroqAdapter();
      const chunks: import("@rot-balance/core").StreamChunk[] = [];

      for await (const chunk of adapter.stream(baseParams())) {
        chunks.push(chunk);
      }

      expect(chunks).toEqual([
        { type: "text", content: "Hello" },
        { type: "text", content: " world" },
        { type: "done", content: "" },
      ]);
    });

    it("yields error chunk when stream creation fails", async () => {
      mockCreate.mockRejectedValueOnce(new Error("Network failure"));

      const adapter = new GroqAdapter();
      const chunks: import("@rot-balance/core").StreamChunk[] = [];

      for await (const chunk of adapter.stream(baseParams())) {
        chunks.push(chunk);
      }

      expect(chunks).toHaveLength(1);
      expect(chunks[0].type).toBe("error");
      expect(chunks[0].content).toContain("Network failure");
    });
  });

  // ---------- healthCheck() -----------------------------------------------

  describe("healthCheck()", () => {
    it("returns ok:true when the API is reachable", async () => {
      mockCreate.mockResolvedValueOnce(completionResponse("p"));

      const adapter = new GroqAdapter();
      const result = await adapter.healthCheck();

      expect(result.ok).toBe(true);
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
      expect(result.error).toBeUndefined();
    });

    it("returns ok:false when the API fails", async () => {
      mockCreate.mockRejectedValueOnce(new Error("Connection refused"));

      const adapter = new GroqAdapter();
      const result = await adapter.healthCheck();

      expect(result.ok).toBe(false);
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
      expect(result.error).toBe("Connection refused");
    });
  });

  // ---------- wrapError ---------------------------------------------------

  describe("wrapError", () => {
    it("normalizes 401 errors", async () => {
      const { APIError } = await import("openai");
      mockCreate.mockRejectedValueOnce(
        new APIError(401, undefined, "Unauthorized", undefined),
      );

      const adapter = new GroqAdapter();
      await expect(adapter.generate(baseParams())).rejects.toThrow(
        "Groq authentication failed",
      );
    });

    it("normalizes 429 errors", async () => {
      const { APIError } = await import("openai");
      mockCreate.mockRejectedValueOnce(
        new APIError(429, undefined, "Rate limited", undefined),
      );

      const adapter = new GroqAdapter();
      await expect(adapter.generate(baseParams())).rejects.toThrow(
        "Groq rate limit exceeded",
      );
    });

    it("normalizes 5xx errors", async () => {
      const { APIError } = await import("openai");
      mockCreate.mockRejectedValueOnce(
        new APIError(500, undefined, "Internal Server Error", undefined),
      );

      const adapter = new GroqAdapter();
      await expect(adapter.generate(baseParams())).rejects.toThrow(
        "Groq server error",
      );
    });
  });
});
