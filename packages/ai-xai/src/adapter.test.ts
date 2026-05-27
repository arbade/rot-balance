import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { XAIAdapter } from "./adapter.js";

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
    model: "grok-3",
    systemPrompt: "You are a helpful assistant.",
    messages: [{ role: "user" as const, content: "Hello" }],
    ...overrides,
  };
}

function completionResponse(content: string, model = "grok-3") {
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
describe("XAIAdapter", () => {
  const ENV_KEY = "test-xai-api-key";
  let savedEnv: string | undefined;

  beforeEach(() => {
    savedEnv = process.env.XAI_API_KEY;
    process.env.XAI_API_KEY = ENV_KEY;
    mockCreate.mockReset();
  });

  afterEach(() => {
    if (savedEnv !== undefined) {
      process.env.XAI_API_KEY = savedEnv;
    } else {
      delete process.env.XAI_API_KEY;
    }
  });

  // ---------- Constructor -------------------------------------------------

  describe("constructor", () => {
    it("throws when no API key is available", () => {
      delete process.env.XAI_API_KEY;
      expect(() => new XAIAdapter()).toThrow("API key is required");
    });

    it("uses env var fallback for API key", () => {
      const adapter = new XAIAdapter();
      expect(adapter.name).toBe("xai");
      expect(adapter.models).toContain("grok-3");
    });

    it("passes custom baseURL to the SDK", async () => {
      const { default: MockOpenAI } = await import("openai");
      new XAIAdapter({
        apiKey: "xai-test",
        baseURL: "https://custom.xai.endpoint.com/v1",
      });

      expect(MockOpenAI).toHaveBeenCalledWith(
        expect.objectContaining({
          apiKey: "xai-test",
          baseURL: "https://custom.xai.endpoint.com/v1",
        }),
      );
    });

    it("uses default xAI baseURL when none is provided", async () => {
      const { default: MockOpenAI } = await import("openai");
      new XAIAdapter({ apiKey: "xai-test" });

      expect(MockOpenAI).toHaveBeenCalledWith(
        expect.objectContaining({
          apiKey: "xai-test",
          baseURL: "https://api.x.ai/v1",
        }),
      );
    });
  });

  // ---------- name --------------------------------------------------------

  describe("name", () => {
    it("is 'xai'", () => {
      const adapter = new XAIAdapter();
      expect(adapter.name).toBe("xai");
    });
  });

  // ---------- models ------------------------------------------------------

  describe("models", () => {
    it("contains all supported Grok models", () => {
      const adapter = new XAIAdapter();
      expect(adapter.models).toEqual([
        "grok-3",
        "grok-3-fast",
        "grok-3-mini",
        "grok-3-mini-fast",
        "grok-2-1212",
        "grok-2-vision-1212",
        "grok-beta",
        "grok-vision-beta",
      ]);
    });
  });

  // ---------- generate() --------------------------------------------------

  describe("generate()", () => {
    it("returns correct content", async () => {
      mockCreate.mockResolvedValueOnce(completionResponse("Hello from Grok!"));

      const adapter = new XAIAdapter();
      const result = await adapter.generate(baseParams());

      expect(result.content).toBe("Hello from Grok!");
      expect(result.usage.inputTokens).toBe(10);
      expect(result.usage.outputTokens).toBe(5);
      expect(result.model).toBe("grok-3");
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

      const adapter = new XAIAdapter();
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

      const adapter = new XAIAdapter();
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

      const adapter = new XAIAdapter();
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
      mockCreate.mockResolvedValueOnce(completionResponse("p", "grok-3-mini-fast"));

      const adapter = new XAIAdapter();
      const result = await adapter.healthCheck();

      expect(result.ok).toBe(true);
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
      expect(result.error).toBeUndefined();
    });

    it("returns ok:false when the API fails", async () => {
      mockCreate.mockRejectedValueOnce(new Error("Connection refused"));

      const adapter = new XAIAdapter();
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

      const adapter = new XAIAdapter();
      await expect(adapter.generate(baseParams())).rejects.toThrow(
        "xAI authentication failed",
      );
    });

    it("normalizes 429 errors", async () => {
      const { APIError } = await import("openai");
      mockCreate.mockRejectedValueOnce(
        new APIError(429, undefined, "Rate limited", undefined),
      );

      const adapter = new XAIAdapter();
      await expect(adapter.generate(baseParams())).rejects.toThrow(
        "xAI rate limit exceeded",
      );
    });

    it("normalizes 5xx errors", async () => {
      const { APIError } = await import("openai");
      mockCreate.mockRejectedValueOnce(
        new APIError(500, undefined, "Internal Server Error", undefined),
      );

      const adapter = new XAIAdapter();
      await expect(adapter.generate(baseParams())).rejects.toThrow(
        "xAI server error",
      );
    });

    it("passes through timeout errors", async () => {
      mockCreate.mockImplementation(
        () =>
          new Promise((resolve) => {
            setTimeout(() => resolve(completionResponse("late")), 5000);
          }),
      );

      const adapter = new XAIAdapter();
      await expect(
        adapter.generate(baseParams({ timeout: 10 })),
      ).rejects.toThrow("timed out");
    });
  });
});
