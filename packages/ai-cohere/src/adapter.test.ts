import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { z } from "zod";

// ---------------------------------------------------------------------------
// Mock the Cohere SDK before importing the adapter
// ---------------------------------------------------------------------------

const mockChat = vi.fn();
const mockChatStream = vi.fn();

vi.mock("cohere-ai", () => {
  class MockCohereClient {
    chat = mockChat;
    chatStream = mockChatStream;
  }

  return { CohereClient: MockCohereClient };
});

import { CohereAdapter } from "./adapter.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeChatResponse(
  text: string,
  inputTokens = 10,
  outputTokens = 20,
) {
  return {
    text,
    meta: {
      tokens: {
        inputTokens,
        outputTokens,
      },
    },
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("CohereAdapter", () => {
  const FAKE_KEY = "cohere-test-fake-key";
  let adapter: CohereAdapter;

  beforeEach(() => {
    adapter = new CohereAdapter({ apiKey: FAKE_KEY });
    mockChat.mockReset();
    mockChatStream.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ---- Constructor ---------------------------------------------------------

  describe("constructor", () => {
    it("uses the provided apiKey", () => {
      const a = new CohereAdapter({ apiKey: "explicit-key" });
      expect(a.name).toBe("cohere");
    });

    it("falls back to COHERE_API_KEY env var", () => {
      const original = process.env.COHERE_API_KEY;
      process.env.COHERE_API_KEY = "env-key";
      try {
        const a = new CohereAdapter();
        expect(a.name).toBe("cohere");
      } finally {
        if (original === undefined) {
          delete process.env.COHERE_API_KEY;
        } else {
          process.env.COHERE_API_KEY = original;
        }
      }
    });

    it("throws when no API key is available", () => {
      const original = process.env.COHERE_API_KEY;
      delete process.env.COHERE_API_KEY;
      try {
        expect(() => new CohereAdapter()).toThrow(
          /Cohere API key is required/,
        );
      } finally {
        if (original !== undefined) {
          process.env.COHERE_API_KEY = original;
        }
      }
    });
  });

  // ---- Metadata ------------------------------------------------------------

  describe("metadata", () => {
    it('has name "cohere"', () => {
      expect(adapter.name).toBe("cohere");
    });

    it("lists supported models", () => {
      expect(adapter.models).toContain("command-r-plus");
      expect(adapter.models).toContain("command-r");
      expect(adapter.models).toContain("command");
      expect(adapter.models).toContain("c4ai-aya-expanse-32b");
      expect(adapter.models).toContain("embed-english-v3.0");
      expect(adapter.models).toContain("rerank-english-v3.0");
      expect(adapter.models.length).toBeGreaterThan(0);
    });
  });

  // ---- generate() without schema -------------------------------------------

  describe("generate() without schema", () => {
    it("returns text content", async () => {
      mockChat.mockResolvedValueOnce(makeChatResponse("Hello from Cohere!"));

      const result = await adapter.generate({
        model: "command-r-plus",
        systemPrompt: "You are helpful.",
        messages: [{ role: "user", content: "Say hello" }],
      });

      expect(result.content).toBe("Hello from Cohere!");
      expect(result.usage.inputTokens).toBe(10);
      expect(result.usage.outputTokens).toBe(20);
      expect(result.model).toBe("command-r-plus");
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
      expect(result.cached).toBe(false);
    });

    it("passes system prompt as preamble", async () => {
      mockChat.mockResolvedValueOnce(makeChatResponse("ok"));

      await adapter.generate({
        model: "command-r-plus",
        systemPrompt: "Be concise.",
        messages: [{ role: "user", content: "hi" }],
      });

      expect(mockChat).toHaveBeenCalledOnce();
      const callArgs = mockChat.mock.calls[0][0];
      expect(callArgs.preamble).toBe("Be concise.");
    });

    it("correctly maps messages to chatHistory + message", async () => {
      mockChat.mockResolvedValueOnce(makeChatResponse("ok"));

      await adapter.generate({
        model: "command-r-plus",
        systemPrompt: "sys",
        messages: [
          { role: "user", content: "first question" },
          { role: "assistant", content: "first answer" },
          { role: "user", content: "second question" },
        ],
      });

      const callArgs = mockChat.mock.calls[0][0];
      // Last user message goes to `message`
      expect(callArgs.message).toBe("second question");
      // Previous messages become chatHistory
      expect(callArgs.chatHistory).toEqual([
        { role: "USER", message: "first question" },
        { role: "CHATBOT", message: "first answer" },
      ]);
    });

    it("prepends system messages from messages array to preamble", async () => {
      mockChat.mockResolvedValueOnce(makeChatResponse("ok"));

      await adapter.generate({
        model: "command-r-plus",
        systemPrompt: "Main system prompt.",
        messages: [
          { role: "system", content: "Additional context." },
          { role: "user", content: "hi" },
        ],
      });

      const callArgs = mockChat.mock.calls[0][0];
      expect(callArgs.preamble).toBe(
        "Main system prompt.\nAdditional context.",
      );
      // system messages should not appear in chatHistory
      expect(callArgs.chatHistory).toEqual([]);
    });

    it("passes temperature and maxTokens correctly", async () => {
      mockChat.mockResolvedValueOnce(makeChatResponse("ok"));

      await adapter.generate({
        model: "command-r-plus",
        systemPrompt: "",
        messages: [{ role: "user", content: "hi" }],
        temperature: 0.7,
        maxTokens: 200,
      });

      const callArgs = mockChat.mock.calls[0][0];
      expect(callArgs.temperature).toBe(0.7);
      expect(callArgs.maxTokens).toBe(200);
    });

    it("defaults maxTokens to 4096", async () => {
      mockChat.mockResolvedValueOnce(makeChatResponse("ok"));

      await adapter.generate({
        model: "command-r-plus",
        systemPrompt: "",
        messages: [{ role: "user", content: "hi" }],
      });

      const callArgs = mockChat.mock.calls[0][0];
      expect(callArgs.maxTokens).toBe(4096);
    });
  });

  // ---- generate() with schema ----------------------------------------------

  describe("generate() with schema", () => {
    const TestSchema = z.object({
      name: z.string(),
      age: z.number(),
    });

    it("returns structured output parsed through the schema", async () => {
      mockChat.mockResolvedValueOnce(
        makeChatResponse(JSON.stringify({ name: "Alice", age: 30 })),
      );

      const result = await adapter.generate({
        model: "command-r-plus",
        systemPrompt: "Extract info.",
        messages: [{ role: "user", content: "Alice is 30 years old." }],
        schema: TestSchema,
      });

      expect(result.content).toEqual({ name: "Alice", age: 30 });
    });

    it("sends responseFormat when schema is provided", async () => {
      mockChat.mockResolvedValueOnce(
        makeChatResponse(JSON.stringify({ name: "Bob", age: 25 })),
      );

      await adapter.generate({
        model: "command-r-plus",
        systemPrompt: "",
        messages: [{ role: "user", content: "Bob, 25" }],
        schema: TestSchema,
      });

      const callArgs = mockChat.mock.calls[0][0];
      expect(callArgs.responseFormat).toEqual({ type: "json_object" });
    });

    it("throws when JSON parsing fails", async () => {
      mockChat.mockResolvedValueOnce(
        makeChatResponse("not valid json"),
      );

      await expect(
        adapter.generate({
          model: "command-r-plus",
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
      const events = [
        { eventType: "text-generation", text: "Hello" },
        { eventType: "text-generation", text: " world" },
        { eventType: "stream-end" },
      ];

      mockChatStream.mockResolvedValueOnce(
        (async function* () {
          for (const e of events) yield e;
        })(),
      );

      const chunks: import("@rot-balance/core").StreamChunk[] = [];
      for await (const chunk of adapter.stream({
        model: "command-r-plus",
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

    it("yields error chunk on failure", async () => {
      mockChatStream.mockResolvedValueOnce(
        (async function* () {
          throw new Error("stream failure");
        })(),
      );

      const chunks: import("@rot-balance/core").StreamChunk[] = [];
      for await (const chunk of adapter.stream({
        model: "command-r-plus",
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
      mockChat.mockResolvedValueOnce(makeChatResponse("hi"));

      const result = await adapter.healthCheck();

      expect(result.ok).toBe(true);
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
      expect(result.error).toBeUndefined();
    });

    it("returns ok:false on failure", async () => {
      mockChat.mockRejectedValueOnce(new Error("connection refused"));

      const result = await adapter.healthCheck();

      expect(result.ok).toBe(false);
      expect(result.error).toBe("connection refused");
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    });

    it("sends minimal request (maxTokens: 1)", async () => {
      mockChat.mockResolvedValueOnce(makeChatResponse("h"));

      await adapter.healthCheck();

      const callArgs = mockChat.mock.calls[0][0];
      expect(callArgs.maxTokens).toBe(1);
      expect(callArgs.message).toBe("hi");
    });
  });

  // ---- Error handling / wrapError ------------------------------------------

  describe("wrapError", () => {
    it("normalizes 401 as authentication error", async () => {
      const err = new Error("Unauthorized");
      (err as unknown as Record<string, unknown>).statusCode = 401;
      mockChat.mockRejectedValueOnce(err);

      await expect(
        adapter.generate({
          model: "command-r-plus",
          systemPrompt: "",
          messages: [{ role: "user", content: "hi" }],
        }),
      ).rejects.toThrow(/authentication failed/);
    });

    it("normalizes 429 as rate limit error", async () => {
      const err = new Error("too many requests");
      (err as unknown as Record<string, unknown>).statusCode = 429;
      mockChat.mockRejectedValueOnce(err);

      await expect(
        adapter.generate({
          model: "command-r-plus",
          systemPrompt: "",
          messages: [{ role: "user", content: "hi" }],
        }),
      ).rejects.toThrow(/rate limit exceeded/);
    });

    it("normalizes 5xx as server error", async () => {
      const err = new Error("Internal Server Error");
      (err as unknown as Record<string, unknown>).statusCode = 502;
      mockChat.mockRejectedValueOnce(err);

      await expect(
        adapter.generate({
          model: "command-r-plus",
          systemPrompt: "",
          messages: [{ role: "user", content: "hi" }],
        }),
      ).rejects.toThrow(/server error/);
    });

    it("passes through timeout errors", async () => {
      mockChat.mockReturnValueOnce(
        new Promise(() => {
          /* never resolves */
        }),
      );

      await expect(
        adapter.generate({
          model: "command-r-plus",
          systemPrompt: "",
          messages: [{ role: "user", content: "hi" }],
          timeout: 50,
        }),
      ).rejects.toThrow(/timed out after 50ms/);
    });

    it("normalizes error by message content (invalid api token)", () => {
      const err = new Error("invalid api token");
      const result = adapter.wrapError(err);
      expect(result.message).toMatch(/authentication failed/);
    });

    it("normalizes error by message content (rate limit)", () => {
      const err = new Error("rate limit hit");
      const result = adapter.wrapError(err);
      expect(result.message).toMatch(/rate limit exceeded/);
    });

    it("passes through generic errors unchanged", () => {
      const err = new Error("something weird");
      const result = adapter.wrapError(err);
      expect(result.message).toBe("something weird");
    });

    it("converts non-Error values to Error", () => {
      const result = adapter.wrapError("string error");
      expect(result).toBeInstanceOf(Error);
      expect(result.message).toBe("string error");
    });
  });
});
