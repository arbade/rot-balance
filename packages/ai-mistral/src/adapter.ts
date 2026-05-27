import { Mistral } from "@mistralai/mistralai";
import type {
  AIEngineAdapter,
  GenerateParams,
  GenerateResult,
  HealthCheckResult,
  StreamChunk,
} from "@rot-balance/core";

const DEFAULT_MAX_TOKENS = 4096;
const HEALTH_CHECK_MAX_TOKENS = 1;

const SUPPORTED_MODELS = [
  // Premier models
  "mistral-large-latest",
  "mistral-large-2411",
  "mistral-large-2407",
  // Medium
  "mistral-medium-latest",
  // Small / efficient
  "mistral-small-latest",
  "mistral-small-2501",
  "mistral-small-2409",
  // Ministral (edge)
  "ministral-3b-latest",
  "ministral-3b-2410",
  "ministral-8b-latest",
  "ministral-8b-2410",
  // Code
  "codestral-latest",
  "codestral-2501",
  "codestral-2405",
  // Codestral Mamba
  "open-codestral-mamba",
  // Nemo
  "open-mistral-nemo",
  "open-mistral-nemo-2407",
  // Mixtral
  "open-mixtral-8x22b",
  "open-mixtral-8x22b-2404",
  "open-mixtral-8x7b",
  // Pixtral (multimodal)
  "pixtral-large-latest",
  "pixtral-large-2411",
  "pixtral-12b-2409",
  // Embedding
  "mistral-embed",
] as const;

export interface MistralAdapterOptions {
  apiKey?: string;
}

export class MistralAdapter implements AIEngineAdapter {
  readonly name = "mistral";
  readonly models: string[] = [...SUPPORTED_MODELS];

  private readonly client: Mistral;

  constructor(options: MistralAdapterOptions = {}) {
    const apiKey = options.apiKey ?? process.env.MISTRAL_API_KEY;
    if (!apiKey) {
      throw new Error(
        "Mistral API key is required. Provide it via the apiKey option or the MISTRAL_API_KEY environment variable.",
      );
    }
    this.client = new Mistral({ apiKey });
  }

  async generate<T>(params: GenerateParams<T>): Promise<GenerateResult<T>> {
    const start = performance.now();

    const messages = this.buildMessages(params.systemPrompt, params.messages);

    const requestBody: Record<string, unknown> = {
      model: params.model,
      messages,
      maxTokens: params.maxTokens ?? DEFAULT_MAX_TOKENS,
      ...(params.temperature !== undefined
        ? { temperature: params.temperature }
        : {}),
    };

    // If a schema is provided, use JSON mode
    if (params.schema) {
      requestBody.responseFormat = { type: "json_object" };
    }

    try {
      const response = await this.withTimeout(
        this.client.chat.complete(requestBody as Parameters<typeof this.client.chat.complete>[0]),
        params.timeout,
      );

      const latencyMs = performance.now() - start;

      const rawContent =
        (response as Record<string, unknown>).choices &&
        Array.isArray((response as Record<string, unknown>).choices)
          ? ((response as { choices: Array<{ message: { content: string } }> }).choices[0]?.message?.content ?? "")
          : "";

      let content: T;
      if (params.schema) {
        const parsed = JSON.parse(rawContent);
        content = params.schema.parse(parsed) as T;
      } else {
        content = rawContent as unknown as T;
      }

      const usage = (response as { usage?: { promptTokens?: number; completionTokens?: number } }).usage;

      return {
        content,
        usage: {
          inputTokens: usage?.promptTokens ?? 0,
          outputTokens: usage?.completionTokens ?? 0,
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
    const messages = this.buildMessages(params.systemPrompt, params.messages);

    try {
      const stream = await this.client.chat.stream({
        model: params.model,
        messages: messages as Parameters<typeof this.client.chat.stream>[0]["messages"],
        maxTokens: params.maxTokens ?? DEFAULT_MAX_TOKENS,
        ...(params.temperature !== undefined
          ? { temperature: params.temperature }
          : {}),
      });

      for await (const event of stream) {
        const delta = (event as { data: { choices: Array<{ delta: { content?: string } }> } }).data?.choices?.[0]?.delta;
        if (delta?.content) {
          yield {
            type: "text",
            content: delta.content,
          };
        }
      }

      yield {
        type: "done",
        content: "",
      };
    } catch (error) {
      yield {
        type: "error",
        content: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const start = performance.now();
    try {
      await this.client.chat.complete({
        model: SUPPORTED_MODELS[0],
        messages: [{ role: "user", content: "hi" }],
        maxTokens: HEALTH_CHECK_MAX_TOKENS,
      } as Parameters<typeof this.client.chat.complete>[0]);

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

  /**
   * Build the messages array for the Mistral API.
   * System messages use role "system", user messages use "user", assistant uses "assistant".
   */
  private buildMessages(
    systemPrompt: string,
    messages: GenerateParams["messages"],
  ): Array<{ role: string; content: string }> {
    const mapped: Array<{ role: string; content: string }> = [];

    if (systemPrompt) {
      mapped.push({ role: "system", content: systemPrompt });
    }

    for (const msg of messages) {
      mapped.push({ role: msg.role, content: msg.content });
    }

    return mapped;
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
  private wrapError(error: unknown): Error {
    if (
      error instanceof Error &&
      error.message.startsWith("Request timed out")
    ) {
      return error;
    }

    // The Mistral SDK throws errors with status codes as properties
    if (error instanceof Error) {
      const statusCode =
        (error as { statusCode?: number }).statusCode ??
        (error as { status?: number }).status;

      if (statusCode === 401) {
        return new Error(
          "Mistral authentication failed: invalid API key.",
        );
      }
      if (statusCode === 429) {
        return new Error(
          "Mistral rate limit exceeded. Please retry later.",
        );
      }
      if (statusCode !== undefined && statusCode >= 500) {
        return new Error(
          `Mistral server error (${statusCode}): ${error.message}`,
        );
      }

      // Also check message content for status-related hints
      if (
        error.message.includes("401") ||
        error.message.toLowerCase().includes("unauthorized") ||
        error.message.toLowerCase().includes("api key")
      ) {
        return new Error(
          "Mistral authentication failed: invalid API key.",
        );
      }
      if (
        error.message.includes("429") ||
        error.message.toLowerCase().includes("rate limit")
      ) {
        return new Error(
          "Mistral rate limit exceeded. Please retry later.",
        );
      }
      if (error.message.includes("5") && error.message.includes("00")) {
        // Check more carefully for 5xx
        const match = error.message.match(/\b(5\d{2})\b/);
        if (match) {
          return new Error(
            `Mistral server error (${match[1]}): ${error.message}`,
          );
        }
      }

      return error;
    }

    return new Error(String(error));
  }
}
