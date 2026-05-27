import { CohereClient } from "cohere-ai";
import type {
  AIEngineAdapter,
  GenerateParams,
  GenerateResult,
  StreamChunk,
  HealthCheckResult,
  Message,
} from "@rot-balance/core";

const DEFAULT_MAX_TOKENS = 4096;
const HEALTH_CHECK_MAX_TOKENS = 1;

const SUPPORTED_MODELS = [
  // Command R+ family
  "command-r-plus",
  "command-r-plus-08-2024",
  "command-r-plus-04-2024",
  // Command R family
  "command-r",
  "command-r-08-2024",
  "command-r-03-2024",
  // Command family (legacy)
  "command",
  "command-nightly",
  "command-light",
  "command-light-nightly",
  // Aya (multilingual)
  "c4ai-aya-expanse-32b",
  "c4ai-aya-expanse-8b",
  // Embed models
  "embed-english-v3.0",
  "embed-multilingual-v3.0",
  "embed-english-light-v3.0",
  "embed-multilingual-light-v3.0",
  // Rerank models
  "rerank-english-v3.0",
  "rerank-multilingual-v3.0",
] as const;

export interface CohereAdapterOptions {
  apiKey?: string;
}

export class CohereAdapter implements AIEngineAdapter {
  readonly name = "cohere";
  readonly models: string[] = [...SUPPORTED_MODELS];

  private readonly client: CohereClient;

  constructor(options: CohereAdapterOptions = {}) {
    const apiKey = options.apiKey ?? process.env.COHERE_API_KEY;
    if (!apiKey) {
      throw new Error(
        "Cohere API key is required. Provide it via the apiKey option or the COHERE_API_KEY environment variable.",
      );
    }
    this.client = new CohereClient({ token: apiKey });
  }

  async generate<T>(params: GenerateParams<T>): Promise<GenerateResult<T>> {
    const start = performance.now();

    const { message, chatHistory, preamble } = this.buildChatParams(
      params.systemPrompt,
      params.messages,
    );

    const requestParams: Record<string, unknown> = {
      model: params.model,
      message,
      chatHistory,
      preamble,
      maxTokens: params.maxTokens ?? DEFAULT_MAX_TOKENS,
      ...(params.temperature !== undefined
        ? { temperature: params.temperature }
        : {}),
    };

    if (params.schema) {
      requestParams.responseFormat = { type: "json_object" };
    }

    try {
      const response = await this.withTimeout(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        this.client.chat(requestParams as any),
        params.timeout,
      );

      const latencyMs = performance.now() - start;

      let content: T;
      if (params.schema) {
        const parsed: unknown = JSON.parse(response.text);
        content = params.schema.parse(parsed) as T;
      } else {
        content = response.text as T;
      }

      return {
        content,
        usage: {
          inputTokens: response.meta?.tokens?.inputTokens ?? 0,
          outputTokens: response.meta?.tokens?.outputTokens ?? 0,
        },
        model: params.model,
        latencyMs,
        cached: false,
      };
    } catch (error) {
      throw this.wrapError(error);
    }
  }

  async *stream(params: GenerateParams): AsyncIterable<StreamChunk> {
    const { message, chatHistory, preamble } = this.buildChatParams(
      params.systemPrompt,
      params.messages,
    );

    const requestParams: Record<string, unknown> = {
      model: params.model,
      message,
      chatHistory,
      preamble,
      maxTokens: params.maxTokens ?? DEFAULT_MAX_TOKENS,
      ...(params.temperature !== undefined
        ? { temperature: params.temperature }
        : {}),
    };

    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const stream = await this.client.chatStream(
        requestParams as any,
      );

      for await (const event of stream) {
        if (event.eventType === "text-generation") {
          yield {
            type: "text" as const,
            content: (event as { eventType: string; text: string }).text,
          };
        } else if (event.eventType === "stream-end") {
          yield {
            type: "done" as const,
            content: "",
          };
        }
      }
    } catch (error) {
      yield {
        type: "error" as const,
        content: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const start = performance.now();
    try {
      await this.client.chat({
        model: SUPPORTED_MODELS[0],
        message: "hi",
        maxTokens: HEALTH_CHECK_MAX_TOKENS,
      } as Parameters<typeof this.client.chat>[0]);
      return {
        ok: true,
        latencyMs: performance.now() - start,
      };
    } catch (error) {
      return {
        ok: false,
        latencyMs: performance.now() - start,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  // ── Private helpers ──────────────────────────────────────────────

  /**
   * Convert GenerateParams messages into Cohere's chat format.
   *
   * Cohere uses:
   * - `message` — the last user message (string)
   * - `chatHistory` — all previous messages with role mapping
   * - `preamble` — the system prompt
   */
  private buildChatParams(
    systemPrompt: string,
    messages: Message[],
  ): {
    message: string;
    chatHistory: Array<{ role: string; message: string }>;
    preamble: string;
  } {
    let preamble = systemPrompt;

    // Collect system messages from the messages array and prepend to preamble
    const nonSystemMessages: Message[] = [];
    for (const msg of messages) {
      if (msg.role === "system") {
        preamble = preamble
          ? `${preamble}\n${msg.content}`
          : msg.content;
      } else {
        nonSystemMessages.push(msg);
      }
    }

    // The last user message becomes `message`
    const lastMessage = nonSystemMessages[nonSystemMessages.length - 1];
    const message = lastMessage?.content ?? "";

    // Everything before the last message becomes chatHistory
    const history = nonSystemMessages.slice(0, -1);
    const chatHistory = history.map((msg) => ({
      role: this.mapRole(msg.role),
      message: msg.content,
    }));

    return { message, chatHistory, preamble };
  }

  private mapRole(role: "user" | "assistant" | "system"): string {
    switch (role) {
      case "user":
        return "USER";
      case "assistant":
        return "CHATBOT";
      default:
        return "USER";
    }
  }

  /**
   * Wrap a promise with an optional timeout.
   */
  private async withTimeout<T>(
    promise: Promise<T>,
    timeoutMs?: number,
  ): Promise<T> {
    if (!timeoutMs) {
      return promise;
    }
    return Promise.race([
      promise,
      new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error(`Request timed out after ${timeoutMs}ms`)),
          timeoutMs,
        ),
      ),
    ]);
  }

  /**
   * Normalise SDK / HTTP errors into plain Error instances with clear messages.
   */
  wrapError(error: unknown): Error {
    if (
      error instanceof Error &&
      error.message.startsWith("Request timed out")
    ) {
      return error;
    }

    const message = error instanceof Error ? error.message : String(error);
    const statusCode = (error as { statusCode?: number }).statusCode;

    if (statusCode === 401 || message.includes("Unauthorized") || message.includes("invalid api token")) {
      return new Error("Cohere authentication failed: invalid API key.");
    }
    if (statusCode === 429 || message.includes("rate limit") || message.includes("too many requests")) {
      return new Error("Cohere rate limit exceeded. Please retry later.");
    }
    if (statusCode !== undefined && statusCode >= 500) {
      return new Error(
        `Cohere server error (${statusCode}): ${message}`,
      );
    }

    if (error instanceof Error) {
      return error;
    }
    return new Error(String(error));
  }
}
