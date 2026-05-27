import { GoogleGenerativeAI } from "@google/generative-ai";
import type {
  AIEngineAdapter,
  GenerateParams,
  GenerateResult,
  StreamChunk,
  HealthCheckResult,
} from "@rot-balance/core";
import { zodToJsonSchema } from "./zod-to-json-schema.js";

const DEFAULT_MAX_TOKENS = 4096;
const HEALTH_CHECK_MAX_TOKENS = 1;

const SUPPORTED_MODELS = [
  // Gemini 2.5 (latest — preview)
  "gemini-2.5-pro-preview-05-06",
  "gemini-2.5-flash-preview-04-17",
  // Gemini 2.0
  "gemini-2.0-flash",
  "gemini-2.0-flash-001",
  "gemini-2.0-flash-lite",
  "gemini-2.0-flash-lite-001",
  // Gemini 1.5 family
  "gemini-1.5-pro",
  "gemini-1.5-pro-002",
  "gemini-1.5-pro-001",
  "gemini-1.5-flash",
  "gemini-1.5-flash-002",
  "gemini-1.5-flash-001",
  "gemini-1.5-flash-8b",
  "gemini-1.5-flash-8b-001",
] as const;

export interface GoogleAdapterOptions {
  apiKey?: string;
}

export class GoogleAdapter implements AIEngineAdapter {
  readonly name = "google";
  readonly models: string[] = [...SUPPORTED_MODELS];

  private readonly client: GoogleGenerativeAI;

  constructor(options: GoogleAdapterOptions = {}) {
    const apiKey = options.apiKey ?? process.env.GOOGLE_API_KEY;
    if (!apiKey) {
      throw new Error(
        "Google API key is required. Provide it via the apiKey option or the GOOGLE_API_KEY environment variable.",
      );
    }
    this.client = new GoogleGenerativeAI(apiKey);
  }

  async generate<T>(params: GenerateParams<T>): Promise<GenerateResult<T>> {
    const start = performance.now();

    const generationConfig: Record<string, unknown> = {
      maxOutputTokens: params.maxTokens ?? DEFAULT_MAX_TOKENS,
      ...(params.temperature !== undefined
        ? { temperature: params.temperature }
        : {}),
    };

    if (params.schema) {
      generationConfig.responseMimeType = "application/json";
      generationConfig.responseSchema = zodToJsonSchema(params.schema);
    }

    const model = this.client.getGenerativeModel({
      model: params.model,
      ...(params.systemPrompt
        ? { systemInstruction: params.systemPrompt }
        : {}),
      generationConfig,
    });

    const contents = this.buildContents(params.messages);

    try {
      const response = await this.withTimeout(
        model.generateContent({ contents }),
        params.timeout,
      );

      const latencyMs = performance.now() - start;
      const result = response.response;
      const text = result.text();
      const usage = result.usageMetadata;

      let content: T;
      if (params.schema) {
        const parsed: unknown = JSON.parse(text);
        content = params.schema.parse(parsed) as T;
      } else {
        content = text as unknown as T;
      }

      return {
        content,
        usage: {
          inputTokens: usage?.promptTokenCount ?? 0,
          outputTokens: usage?.candidatesTokenCount ?? 0,
        },
        model: params.model,
        latencyMs,
        cached: usage?.cachedContentTokenCount
          ? usage.cachedContentTokenCount > 0
          : false,
      };
    } catch (error) {
      throw this.wrapError(error);
    }
  }

  async *stream(params: GenerateParams): AsyncIterable<StreamChunk> {
    const generationConfig: Record<string, unknown> = {
      maxOutputTokens: params.maxTokens ?? DEFAULT_MAX_TOKENS,
      ...(params.temperature !== undefined
        ? { temperature: params.temperature }
        : {}),
    };

    const model = this.client.getGenerativeModel({
      model: params.model,
      ...(params.systemPrompt
        ? { systemInstruction: params.systemPrompt }
        : {}),
      generationConfig,
    });

    const contents = this.buildContents(params.messages);

    try {
      const response = await model.generateContentStream({ contents });

      for await (const chunk of response.stream) {
        const text = chunk.text();
        if (text) {
          yield {
            type: "text",
            content: text,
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
      const model = this.client.getGenerativeModel({
        model: SUPPORTED_MODELS[0],
        generationConfig: { maxOutputTokens: HEALTH_CHECK_MAX_TOKENS },
      });

      await model.generateContent({
        contents: [{ role: "user", parts: [{ text: "hi" }] }],
      });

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
   * Map GenerateParams messages to Google Content format.
   * System messages are filtered out (they go to systemInstruction).
   */
  private buildContents(
    messages: GenerateParams["messages"],
  ): Array<{ role: string; parts: Array<{ text: string }> }> {
    return messages
      .filter((m) => m.role !== "system")
      .map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      }));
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

    if (error instanceof Error) {
      const message = error.message;

      if (
        message.includes("API_KEY_INVALID") ||
        message.includes("401") ||
        message.includes("UNAUTHENTICATED")
      ) {
        return new Error(
          "Google authentication failed: invalid API key.",
        );
      }
      if (message.includes("429") || message.includes("RESOURCE_EXHAUSTED")) {
        return new Error(
          "Google rate limit exceeded. Please retry later.",
        );
      }
      if (message.includes("500") || message.includes("503") || message.includes("INTERNAL")) {
        return new Error(
          `Google server error: ${message}`,
        );
      }
      return new Error(`Google API error: ${message}`);
    }

    return new Error(String(error));
  }
}
