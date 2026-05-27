import { Ollama } from "ollama";
import type {
  AIEngineAdapter,
  GenerateParams,
  GenerateResult,
  StreamChunk,
  HealthCheckResult,
  Message,
} from "@rot-balance/core";

export interface OllamaAdapterOptions {
  host?: string;
}

export class OllamaAdapter implements AIEngineAdapter {
  readonly name = "ollama" as const;

  readonly models: string[] = [
    // Meta Llama family
    "llama3.1",
    "llama3.1:70b",
    "llama3.1:405b",
    "llama3.2",
    "llama3.2:1b",
    "llama3.2-vision",
    "llama3.2-vision:90b",
    "llama3",
    "llama3:70b",
    // Mistral family
    "mistral",
    "mixtral",
    "mixtral:8x22b",
    "mistral-small",
    "mistral-large",
    // Code models
    "codellama",
    "codellama:34b",
    "qwen2.5-coder",
    "qwen2.5-coder:32b",
    "deepseek-coder-v2",
    // Reasoning / general
    "qwen2.5",
    "qwen2.5:72b",
    "deepseek-r1",
    "deepseek-r1:70b",
    "deepseek-v3",
    "gemma2",
    "gemma2:27b",
    // Microsoft
    "phi3",
    "phi3:medium",
    "phi4",
    // Cohere
    "command-r",
    "command-r-plus",
    // Multimodal
    "llava",
    "llava-llama3",
    // Embedding
    "nomic-embed-text",
    "mxbai-embed-large",
  ];

  private readonly client: Ollama;

  constructor(options: OllamaAdapterOptions = {}) {
    const host =
      options.host ?? process.env.OLLAMA_HOST ?? "http://localhost:11434";
    this.client = new Ollama({ host });
  }

  async generate<T>(params: GenerateParams<T>): Promise<GenerateResult<T>> {
    const start = performance.now();

    const messages = this.buildMessages(params.systemPrompt, params.messages, params.schema);

    try {
      const response = await this.client.chat({
        model: params.model,
        messages,
        options: {
          temperature: params.temperature,
          num_predict: params.maxTokens,
        },
        ...(params.schema ? { format: "json" } : {}),
      });

      const latencyMs = Math.round(performance.now() - start);

      const content = params.schema
        ? this.parseStructured<T>(response.message.content, params.schema)
        : (response.message.content as T);

      return {
        content,
        usage: {
          inputTokens: response.prompt_eval_count ?? 0,
          outputTokens: response.eval_count ?? 0,
          // Ollama is local — no cost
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
      const response = await this.client.chat({
        model: params.model,
        messages,
        stream: true,
        options: {
          temperature: params.temperature,
          num_predict: params.maxTokens,
        },
      });

      for await (const chunk of response) {
        if (chunk.message?.content) {
          yield {
            type: "text" as const,
            content: chunk.message.content,
          };
        }

        if (chunk.done) {
          yield {
            type: "done" as const,
            content: "",
            metadata: {
              promptTokens: chunk.prompt_eval_count,
              completionTokens: chunk.eval_count,
            },
          };
        }
      }
    } catch (error) {
      yield {
        type: "error" as const,
        content: this.wrapError(error).message,
      };
    }
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const start = performance.now();

    try {
      await this.client.list();
      return {
        ok: true,
        latencyMs: Math.round(performance.now() - start),
      };
    } catch (error) {
      return {
        ok: false,
        latencyMs: Math.round(performance.now() - start),
        error: this.extractErrorMessage(error),
      };
    }
  }

  // ── Private helpers ──────────────────────────────────────────────

  private buildMessages(
    systemPrompt: string,
    messages: Message[],
    schema?: unknown,
  ): Array<{ role: string; content: string }> {
    const mapped: Array<{ role: string; content: string }> = [];

    let system = systemPrompt;
    if (schema) {
      system += "\n\nYou MUST respond with valid JSON only. No markdown, no explanation — just the JSON object.";
    }

    mapped.push({ role: "system", content: system });

    for (const msg of messages) {
      mapped.push({ role: msg.role, content: msg.content });
    }

    return mapped;
  }

  private parseStructured<T>(raw: string, schema: { parse: (v: unknown) => T }): T {
    let cleaned = raw.trim();

    // Strip markdown code fences if present
    if (cleaned.startsWith("```")) {
      cleaned = cleaned.replace(/^```(?:json)?\s*\n?/, "").replace(/\n?```\s*$/, "");
    }

    const parsed: unknown = JSON.parse(cleaned);
    return schema.parse(parsed);
  }

  private wrapError(error: unknown): Error {
    const message = this.extractErrorMessage(error);

    if (message.includes("ECONNREFUSED") || message.includes("fetch failed")) {
      return new Error(
        `Ollama server is not running. Start it with "ollama serve" or check the host configuration. (${message})`,
      );
    }

    if (message.includes("model") && message.includes("not found")) {
      return new Error(
        `Model not found. Pull it first with "ollama pull <model>". (${message})`,
      );
    }

    if (message.includes("timeout") || message.includes("ETIMEDOUT")) {
      return new Error(`Ollama request timed out. (${message})`);
    }

    return new Error(`Ollama error: ${message}`);
  }

  private extractErrorMessage(error: unknown): string {
    if (error instanceof Error) return error.message;
    return String(error);
  }
}
