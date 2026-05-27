import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { OpenRouterAdapter } from "./adapter.js";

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
    model: "openai/gpt-4o",
    systemPrompt: "You are a helpful assistant.",
    messages: [{ role: "user" as const, content: "Hello" }],
    ...overrides,
  };
}

function completionResponse(content: string, model = "openai/gpt-4o") {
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
describe("OpenRouterAdapter", () => {
  const ENV_KEY = "test-env-api-key";
  let savedEnv: string | undefined;
  let savedSiteUrl: string | undefined;
  let savedSiteName: string | undefined;

  beforeEach(() => {
    savedEnv = process.env.OPENROUTER_API_KEY;
    savedSiteUrl = process.env.OPENROUTER_SITE_URL;
    savedSiteName = process.env.OPENROUTER_SITE_NAME;
    process.env.OPENROUTER_API_KEY = ENV_KEY;
    delete process.env.OPENROUTER_SITE_URL;
    delete process.env.OPENROUTER_SITE_NAME;
    mockCreate.mockReset();
  });

  afterEach(() => {
    if (savedEnv !== undefined) {
      process.env.OPENROUTER_API_KEY = savedEnv;
    } else {
      delete process.env.OPENROUTER_API_KEY;
    }
    if (savedSiteUrl !== undefined) {
      process.env.OPENROUTER_SITE_URL = savedSiteUrl;
    } else {
      delete process.env.OPENROUTER_SITE_URL;
    }
    if (savedSiteName !== undefined) {
      process.env.OPENROUTER_SITE_NAME = savedSiteName;
    } else {
      delete process.env.OPENROUTER_SITE_NAME;
    }
  });

  // ---------- Constructor -------------------------------------------------

  describe("constructor", () => {
    it("uses env var fallback for API key", () => {
      const adapter = new OpenRouterAdapter();
      expect(adapter.name).toBe("openrouter");
      expect(adapter.models).toContain("openai/gpt-4o");
    });

    it("throws when no API key is available", () => {
      delete process.env.OPENROUTER_API_KEY;
      expect(() => new OpenRouterAdapter()).toThrow("API key is required");
    });

    it("passes extra headers to the SDK", async () => {
      const { default: MockOpenAI } = await import("openai");
      new OpenRouterAdapter({
        apiKey: "sk-or-test",
        siteUrl: "https://myapp.com",
        siteName: "MyApp",
      });

      expect(MockOpenAI).toHaveBeenCalledWith(
        expect.objectContaining({
          apiKey: "sk-or-test",
          baseURL: "https://openrouter.ai/api/v1",
          defaultHeaders: {
            "HTTP-Referer": "https://myapp.com",
            "X-Title": "MyApp",
          },
        }),
      );
    });

    it("uses default baseURL and header values", async () => {
      const { default: MockOpenAI } = await import("openai");
      new OpenRouterAdapter({ apiKey: "sk-or-test" });

      expect(MockOpenAI).toHaveBeenCalledWith(
        expect.objectContaining({
          baseURL: "https://openrouter.ai/api/v1",
          defaultHeaders: expect.objectContaining({
            "X-Title": "rot-balance",
          }),
        }),
      );
    });

    it("allows custom baseURL", async () => {
      const { default: MockOpenAI } = await import("openai");
      new OpenRouterAdapter({
        apiKey: "sk-or-test",
        baseURL: "https://custom.openrouter.ai/v1",
      });

      expect(MockOpenAI).toHaveBeenCalledWith(
        expect.objectContaining({
          baseURL: "https://custom.openrouter.ai/v1",
        }),
      );
    });

    it("exposes the correct model list", () => {
      const adapter = new OpenRouterAdapter();
      expect(adapter.models).toContain("anthropic/claude-opus-4-20250514");
      expect(adapter.models).toContain("openai/gpt-4.1");
      expect(adapter.models).toContain("google/gemini-2.5-pro-preview");
      expect(adapter.models).toContain("meta-llama/llama-3.3-70b-instruct");
      expect(adapter.models).toContain("deepseek/deepseek-r1");
      expect(adapter.models).toContain("x-ai/grok-3");
      expect(adapter.models).toContain("microsoft/phi-4");
      expect(adapter.models.length).toBeGreaterThan(25);
    });

    it("has name 'openrouter'", () => {
      const adapter = new OpenRouterAdapter();
      expect(adapter.name).toBe("openrouter");
    });
  });

  // ---------- generate() --------------------------------------------------

  describe("generate()", () => {
    it("returns text content when no schema is provided", async () => {
      mockCreate.mockResolvedValueOnce(completionResponse("Hello back!"));

      const adapter = new OpenRouterAdapter();
      const result = await adapter.generate(baseParams());

      expect(result.content).toBe("Hello back!");
      expect(result.usage.inputTokens).toBe(10);
      expect(result.usage.outputTokens).toBe(5);
      expect(result.model).toBe("openai/gpt-4o");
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

      const adapter = new OpenRouterAdapter();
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

    it("passes tools to the API", async () => {
      mockCreate.mockResolvedValueOnce(completionResponse("tool result"));

      const tools = [
        {
          name: "get_weather",
          description: "Get current weather",
          inputSchema: {
            type: "object",
            properties: { city: { type: "string" } },
          },
        },
      ];

      const adapter = new OpenRouterAdapter();
      await adapter.generate(baseParams({ tools }));

      expect(mockCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          tools: [
            {
              type: "function",
              function: {
                name: "get_weather",
                description: "Get current weather",
                parameters: {
                  type: "object",
                  properties: { city: { type: "string" } },
                },
              },
            },
          ],
        }),
      );
    });
  });

  // ---------- stream() ----------------------------------------------------

  describe("stream()", () => {
    it("yields text chunks and done from the stream", async () => {
      const mockStream = (async function* () {
        yield {
          choices: [{ delta: { content: "Hello" }, index: 0 }],
        };
        yield {
          choices: [{ delta: { content: " world" }, index: 0 }],
        };
      })();

      mockCreate.mockResolvedValueOnce(mockStream);

      const adapter = new OpenRouterAdapter();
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

    it("yields tool_call chunks", async () => {
      const mockStream = (async function* () {
        yield {
          choices: [
            {
              delta: {
                tool_calls: [
                  {
                    id: "call_123",
                    index: 0,
                    function: {
                      name: "get_weather",
                      arguments: '{"city":"NYC"}',
                    },
                  },
                ],
              },
              index: 0,
            },
          ],
        };
      })();

      mockCreate.mockResolvedValueOnce(mockStream);

      const adapter = new OpenRouterAdapter();
      const chunks: import("@rot-balance/core").StreamChunk[] = [];

      for await (const chunk of adapter.stream(baseParams())) {
        chunks.push(chunk);
      }

      expect(chunks[0]).toEqual({
        type: "tool_call",
        content: '{"city":"NYC"}',
        metadata: {
          toolCallId: "call_123",
          name: "get_weather",
          index: 0,
        },
      });
    });

    it("yields error chunk when stream creation fails", async () => {
      mockCreate.mockRejectedValueOnce(new Error("Network failure"));

      const adapter = new OpenRouterAdapter();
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

      const adapter = new OpenRouterAdapter();
      const result = await adapter.healthCheck();

      expect(result.ok).toBe(true);
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
      expect(result.error).toBeUndefined();
    });

    it("returns ok:false when the API fails", async () => {
      mockCreate.mockRejectedValueOnce(new Error("Connection refused"));

      const adapter = new OpenRouterAdapter();
      const result = await adapter.healthCheck();

      expect(result.ok).toBe(false);
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
      expect(result.error).toBe("Connection refused");
    });
  });

  // ---------- wrapError() -------------------------------------------------

  describe("wrapError", () => {
    it("normalizes 401 errors", async () => {
      const { APIError } = await import("openai");
      mockCreate.mockRejectedValueOnce(
        new APIError(401, undefined, "Unauthorized", undefined),
      );

      const adapter = new OpenRouterAdapter();
      await expect(adapter.generate(baseParams())).rejects.toThrow(
        "OpenRouter authentication failed",
      );
    });

    it("normalizes 429 errors", async () => {
      const { APIError } = await import("openai");
      mockCreate.mockRejectedValueOnce(
        new APIError(429, undefined, "Rate limited", undefined),
      );

      const adapter = new OpenRouterAdapter();
      await expect(adapter.generate(baseParams())).rejects.toThrow(
        "OpenRouter rate limit exceeded",
      );
    });

    it("normalizes 5xx errors", async () => {
      const { APIError } = await import("openai");
      mockCreate.mockRejectedValueOnce(
        new APIError(500, undefined, "Internal Server Error", undefined),
      );

      const adapter = new OpenRouterAdapter();
      await expect(adapter.generate(baseParams())).rejects.toThrow(
        "OpenRouter server error",
      );
    });

    it("preserves timeout errors", async () => {
      mockCreate.mockImplementation(
        () =>
          new Promise((resolve) => {
            setTimeout(() => resolve(completionResponse("late")), 5000);
          }),
      );

      const adapter = new OpenRouterAdapter();
      await expect(
        adapter.generate(baseParams({ timeout: 10 })),
      ).rejects.toThrow("timed out");
    });
  });
});
