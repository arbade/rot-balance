import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { z } from "zod";

// ---------------------------------------------------------------------------
// Mock the Google Generative AI SDK before importing the adapter
// ---------------------------------------------------------------------------

const mockGenerateContent = vi.fn();
const mockGenerateContentStream = vi.fn();

vi.mock("@google/generative-ai", () => {
  class MockGoogleGenerativeAI {
    getGenerativeModel() {
      return {
        generateContent: mockGenerateContent,
        generateContentStream: mockGenerateContentStream,
      };
    }
  }

  return { GoogleGenerativeAI: MockGoogleGenerativeAI };
});

import { GoogleAdapter } from "./adapter.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeTextResponse(
  text: string,
  promptTokenCount = 10,
  candidatesTokenCount = 20,
) {
  return {
    response: {
      text: () => text,
      usageMetadata: {
        promptTokenCount,
        candidatesTokenCount,
        cachedContentTokenCount: 0,
      },
    },
  };
}

function makeCachedResponse(text: string) {
  return {
    response: {
      text: () => text,
      usageMetadata: {
        promptTokenCount: 10,
        candidatesTokenCount: 20,
        cachedContentTokenCount: 5,
      },
    },
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("GoogleAdapter", () => {
  const FAKE_KEY = "test-google-api-key";
  let adapter: GoogleAdapter;

  beforeEach(() => {
    adapter = new GoogleAdapter({ apiKey: FAKE_KEY });
    mockGenerateContent.mockReset();
    mockGenerateContentStream.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ---- Constructor ---------------------------------------------------------

  describe("constructor", () => {
    it("uses the provided apiKey", () => {
      const a = new GoogleAdapter({ apiKey: "explicit-key" });
      expect(a.name).toBe("google");
    });

    it("falls back to GOOGLE_API_KEY env var", () => {
      const original = process.env.GOOGLE_API_KEY;
      process.env.GOOGLE_API_KEY = "env-key";
      try {
        const a = new GoogleAdapter();
        expect(a.name).toBe("google");
      } finally {
        if (original === undefined) {
          delete process.env.GOOGLE_API_KEY;
        } else {
          process.env.GOOGLE_API_KEY = original;
        }
      }
    });

    it("throws when no API key is available", () => {
      const original = process.env.GOOGLE_API_KEY;
      delete process.env.GOOGLE_API_KEY;
      try {
        expect(() => new GoogleAdapter()).toThrow(
          /Google API key is required/,
        );
      } finally {
        if (original !== undefined) {
          process.env.GOOGLE_API_KEY = original;
        }
      }
    });
  });

  // ---- Metadata ------------------------------------------------------------

  describe("metadata", () => {
    it('has name "google"', () => {
      expect(adapter.name).toBe("google");
    });

    it("lists supported models", () => {
      expect(adapter.models).toContain("gemini-2.5-pro-preview-05-06");
      expect(adapter.models).toContain("gemini-2.5-flash-preview-04-17");
      expect(adapter.models).toContain("gemini-2.0-flash");
      expect(adapter.models.length).toBeGreaterThan(10);
    });
  });

  // ---- generate() without schema -------------------------------------------

  describe("generate() without schema", () => {
    it("returns text content as T", async () => {
      mockGenerateContent.mockResolvedValueOnce(
        makeTextResponse("Hello, world!"),
      );

      const result = await adapter.generate({
        model: "gemini-2.5-pro",
        systemPrompt: "You are helpful.",
        messages: [{ role: "user", content: "Say hello" }],
      });

      expect(result.content).toBe("Hello, world!");
      expect(result.usage.inputTokens).toBe(10);
      expect(result.usage.outputTokens).toBe(20);
      expect(result.model).toBe("gemini-2.5-pro");
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
      expect(result.cached).toBe(false);
    });

    it("reports cached when cachedContentTokenCount > 0", async () => {
      mockGenerateContent.mockResolvedValueOnce(
        makeCachedResponse("cached response"),
      );

      const result = await adapter.generate({
        model: "gemini-2.5-pro",
        systemPrompt: "",
        messages: [{ role: "user", content: "hi" }],
      });

      expect(result.cached).toBe(true);
    });

    it("filters out system messages from contents", async () => {
      mockGenerateContent.mockResolvedValueOnce(
        makeTextResponse("ok"),
      );

      await adapter.generate({
        model: "gemini-2.5-pro",
        systemPrompt: "sys",
        messages: [
          { role: "system", content: "should be filtered" },
          { role: "user", content: "hi" },
        ],
      });

      const callArgs = mockGenerateContent.mock.calls[0][0];
      expect(callArgs.contents).toEqual([
        { role: "user", parts: [{ text: "hi" }] },
      ]);
    });

    it("maps assistant role to model role", async () => {
      mockGenerateContent.mockResolvedValueOnce(
        makeTextResponse("ok"),
      );

      await adapter.generate({
        model: "gemini-2.5-pro",
        systemPrompt: "",
        messages: [
          { role: "user", content: "hi" },
          { role: "assistant", content: "hello" },
          { role: "user", content: "how are you" },
        ],
      });

      const callArgs = mockGenerateContent.mock.calls[0][0];
      expect(callArgs.contents[1].role).toBe("model");
    });
  });

  // ---- generate() with schema ----------------------------------------------

  describe("generate() with schema", () => {
    const TestSchema = z.object({
      name: z.string(),
      age: z.number(),
    });

    it("returns structured output parsed through the schema", async () => {
      mockGenerateContent.mockResolvedValueOnce(
        makeTextResponse(JSON.stringify({ name: "Alice", age: 30 })),
      );

      const result = await adapter.generate({
        model: "gemini-2.5-pro",
        systemPrompt: "Extract info.",
        messages: [
          { role: "user", content: "Alice is 30 years old." },
        ],
        schema: TestSchema,
      });

      expect(result.content).toEqual({ name: "Alice", age: 30 });
    });

    it("throws when JSON parsing fails", async () => {
      mockGenerateContent.mockResolvedValueOnce(
        makeTextResponse("not valid json"),
      );

      await expect(
        adapter.generate({
          model: "gemini-2.5-pro",
          systemPrompt: "",
          messages: [{ role: "user", content: "hi" }],
          schema: TestSchema,
        }),
      ).rejects.toThrow();
    });
  });

  // ---- stream() ------------------------------------------------------------

  describe("stream()", () => {
    it("yields text and done chunks", async () => {
      const mockStream = (async function* () {
        yield { text: () => "Hello" };
        yield { text: () => " world" };
      })();

      mockGenerateContentStream.mockResolvedValueOnce({
        stream: mockStream,
      });

      const chunks: import("@rot-balance/core").StreamChunk[] = [];
      for await (const chunk of adapter.stream({
        model: "gemini-2.5-pro",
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

    it("skips empty text chunks", async () => {
      const mockStream = (async function* () {
        yield { text: () => "" };
        yield { text: () => "content" };
      })();

      mockGenerateContentStream.mockResolvedValueOnce({
        stream: mockStream,
      });

      const chunks: import("@rot-balance/core").StreamChunk[] = [];
      for await (const chunk of adapter.stream({
        model: "gemini-2.5-pro",
        systemPrompt: "",
        messages: [{ role: "user", content: "hi" }],
      })) {
        chunks.push(chunk);
      }

      expect(chunks).toHaveLength(2);
      expect(chunks[0]).toEqual({ type: "text", content: "content" });
      expect(chunks[1]).toEqual({ type: "done", content: "" });
    });

    it("yields error chunk on SDK failure", async () => {
      mockGenerateContentStream.mockRejectedValueOnce(
        new Error("stream failure"),
      );

      const chunks: import("@rot-balance/core").StreamChunk[] = [];
      for await (const chunk of adapter.stream({
        model: "gemini-2.5-pro",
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
      mockGenerateContent.mockResolvedValueOnce(
        makeTextResponse("hi"),
      );

      const result = await adapter.healthCheck();

      expect(result.ok).toBe(true);
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
      expect(result.error).toBeUndefined();
    });

    it("returns ok:false on failure", async () => {
      mockGenerateContent.mockRejectedValueOnce(
        new Error("connection refused"),
      );

      const result = await adapter.healthCheck();

      expect(result.ok).toBe(false);
      expect(result.error).toBe("connection refused");
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    });
  });

  // ---- Error handling ------------------------------------------------------

  describe("error handling", () => {
    it("wraps authentication errors", async () => {
      mockGenerateContent.mockRejectedValueOnce(
        new Error("API_KEY_INVALID: The provided API key is invalid."),
      );

      await expect(
        adapter.generate({
          model: "gemini-2.5-pro",
          systemPrompt: "",
          messages: [{ role: "user", content: "hi" }],
        }),
      ).rejects.toThrow(/authentication failed/);
    });

    it("wraps rate limit errors", async () => {
      mockGenerateContent.mockRejectedValueOnce(
        new Error("429 RESOURCE_EXHAUSTED: Quota exceeded"),
      );

      await expect(
        adapter.generate({
          model: "gemini-2.5-pro",
          systemPrompt: "",
          messages: [{ role: "user", content: "hi" }],
        }),
      ).rejects.toThrow(/rate limit exceeded/);
    });

    it("wraps server errors", async () => {
      mockGenerateContent.mockRejectedValueOnce(
        new Error("500 INTERNAL: Server error"),
      );

      await expect(
        adapter.generate({
          model: "gemini-2.5-pro",
          systemPrompt: "",
          messages: [{ role: "user", content: "hi" }],
        }),
      ).rejects.toThrow(/server error/);
    });

    it("handles timeout", async () => {
      mockGenerateContent.mockReturnValueOnce(
        new Promise(() => {
          /* never resolves */
        }),
      );

      await expect(
        adapter.generate({
          model: "gemini-2.5-pro",
          systemPrompt: "",
          messages: [{ role: "user", content: "hi" }],
          timeout: 50,
        }),
      ).rejects.toThrow(/timed out after 50ms/);
    });
  });
});
