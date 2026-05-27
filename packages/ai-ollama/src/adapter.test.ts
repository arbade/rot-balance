import { describe, it, expect, vi, beforeEach } from "vitest";
import { OllamaAdapter } from "./adapter.js";

// ── Mock the ollama SDK ─────────────────────────────────────────────

const mockChat = vi.fn();
const mockList = vi.fn();

vi.mock("ollama", () => ({
  Ollama: vi.fn().mockImplementation(() => ({
    chat: mockChat,
    list: mockList,
  })),
}));

describe("OllamaAdapter", () => {
  let adapter: OllamaAdapter;

  beforeEach(() => {
    vi.clearAllMocks();
    adapter = new OllamaAdapter();
  });

  // ── Constructor ───────────────────────────────────────────────────

  it("has name 'ollama'", () => {
    expect(adapter.name).toBe("ollama");
  });

  it("exposes a list of common models", () => {
    expect(adapter.models).toContain("llama3.1");
    expect(adapter.models).toContain("mistral");
    expect(adapter.models.length).toBeGreaterThan(0);
  });

  it("accepts a custom host", () => {
    const custom = new OllamaAdapter({ host: "http://gpu-server:11434" });
    expect(custom).toBeDefined();
  });

  // ── generate() ────────────────────────────────────────────────────

  it("returns a text response from generate()", async () => {
    mockChat.mockResolvedValueOnce({
      message: { role: "assistant", content: "Hello from Ollama!" },
      prompt_eval_count: 10,
      eval_count: 5,
    });

    const result = await adapter.generate({
      model: "llama3.1",
      systemPrompt: "You are helpful.",
      messages: [{ role: "user", content: "Hi" }],
    });

    expect(result.content).toBe("Hello from Ollama!");
    expect(result.model).toBe("llama3.1");
    expect(result.usage.inputTokens).toBe(10);
    expect(result.usage.outputTokens).toBe(5);
    expect(result.cached).toBe(false);
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);

    expect(mockChat).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "llama3.1",
        messages: expect.arrayContaining([
          expect.objectContaining({ role: "system" }),
          expect.objectContaining({ role: "user", content: "Hi" }),
        ]),
      }),
    );
  });

  it("returns parsed JSON when schema is provided", async () => {
    const fakeSchema = {
      parse: (v: unknown) => v as { answer: number },
    };

    mockChat.mockResolvedValueOnce({
      message: { role: "assistant", content: '{"answer": 42}' },
      prompt_eval_count: 15,
      eval_count: 8,
    });

    const result = await adapter.generate({
      model: "llama3.1",
      systemPrompt: "Answer in JSON.",
      messages: [{ role: "user", content: "What is 6*7?" }],
      schema: fakeSchema as any,
    });

    expect(result.content).toEqual({ answer: 42 });
    expect(fakeSchema.parse).toBeDefined();

    // format: "json" should be passed when schema is present
    expect(mockChat).toHaveBeenCalledWith(
      expect.objectContaining({ format: "json" }),
    );
  });

  it("strips markdown code fences from JSON responses", async () => {
    const fakeSchema = {
      parse: (v: unknown) => v as { value: string },
    };

    mockChat.mockResolvedValueOnce({
      message: {
        role: "assistant",
        content: '```json\n{"value": "wrapped"}\n```',
      },
      prompt_eval_count: 10,
      eval_count: 5,
    });

    const result = await adapter.generate({
      model: "llama3.1",
      systemPrompt: "Answer in JSON.",
      messages: [{ role: "user", content: "test" }],
      schema: fakeSchema as any,
    });

    expect(result.content).toEqual({ value: "wrapped" });
  });

  it("includes temperature and maxTokens in options", async () => {
    mockChat.mockResolvedValueOnce({
      message: { role: "assistant", content: "ok" },
      prompt_eval_count: 5,
      eval_count: 1,
    });

    await adapter.generate({
      model: "mistral",
      systemPrompt: "Be creative.",
      messages: [{ role: "user", content: "Write a haiku" }],
      temperature: 0.9,
      maxTokens: 100,
    });

    expect(mockChat).toHaveBeenCalledWith(
      expect.objectContaining({
        options: expect.objectContaining({
          temperature: 0.9,
          num_predict: 100,
        }),
      }),
    );
  });

  // ── stream() ──────────────────────────────────────────────────────

  it("yields text and done chunks from stream()", async () => {
    const asyncChunks = (async function* () {
      yield {
        message: { content: "Hello" },
        done: false,
      };
      yield {
        message: { content: " world" },
        done: false,
      };
      yield {
        message: { content: "" },
        done: true,
        prompt_eval_count: 5,
        eval_count: 2,
      };
    })();

    mockChat.mockResolvedValueOnce(asyncChunks);

    const chunks: Array<{ type: string; content: string; metadata?: Record<string, unknown> }> = [];
    for await (const chunk of adapter.stream({
      model: "llama3.1",
      systemPrompt: "Greet.",
      messages: [{ role: "user", content: "Hi" }],
    })) {
      chunks.push(chunk);
    }

    expect(chunks).toHaveLength(3);
    expect(chunks[0]).toEqual({ type: "text", content: "Hello" });
    expect(chunks[1]).toEqual({ type: "text", content: " world" });
    expect(chunks[2]).toMatchObject({ type: "done", content: "" });
    expect(chunks[2].metadata).toBeDefined();

    expect(mockChat).toHaveBeenCalledWith(
      expect.objectContaining({ stream: true }),
    );
  });

  it("yields an error chunk when streaming fails", async () => {
    mockChat.mockRejectedValueOnce(new Error("fetch failed"));

    const chunks: Array<{ type: string; content: string; metadata?: Record<string, unknown> }> = [];
    for await (const chunk of adapter.stream({
      model: "llama3.1",
      systemPrompt: "Go.",
      messages: [{ role: "user", content: "Hi" }],
    })) {
      chunks.push(chunk);
    }

    expect(chunks).toHaveLength(1);
    expect(chunks[0].type).toBe("error");
    expect(chunks[0].content).toContain("not running");
  });

  // ── healthCheck() ─────────────────────────────────────────────────

  it("returns ok when Ollama server is running", async () => {
    mockList.mockResolvedValueOnce({ models: [{ name: "llama3.1" }] });

    const result = await adapter.healthCheck();

    expect(result.ok).toBe(true);
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    expect(result.error).toBeUndefined();
  });

  it("returns not ok when Ollama server is down", async () => {
    mockList.mockRejectedValueOnce(new Error("ECONNREFUSED"));

    const result = await adapter.healthCheck();

    expect(result.ok).toBe(false);
    expect(result.error).toContain("ECONNREFUSED");
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
  });

  // ── Error handling ────────────────────────────────────────────────

  it("wraps connection refused into a helpful message", async () => {
    mockChat.mockRejectedValueOnce(new Error("connect ECONNREFUSED 127.0.0.1:11434"));

    await expect(
      adapter.generate({
        model: "llama3.1",
        systemPrompt: "hi",
        messages: [{ role: "user", content: "test" }],
      }),
    ).rejects.toThrow(/not running/);
  });

  it("wraps model-not-found into a helpful message", async () => {
    mockChat.mockRejectedValueOnce(new Error('model "noexist" not found'));

    await expect(
      adapter.generate({
        model: "noexist",
        systemPrompt: "hi",
        messages: [{ role: "user", content: "test" }],
      }),
    ).rejects.toThrow(/Pull it first/);
  });

  it("wraps timeout errors into a helpful message", async () => {
    mockChat.mockRejectedValueOnce(new Error("ETIMEDOUT"));

    await expect(
      adapter.generate({
        model: "llama3.1",
        systemPrompt: "hi",
        messages: [{ role: "user", content: "test" }],
      }),
    ).rejects.toThrow(/timed out/);
  });
});
