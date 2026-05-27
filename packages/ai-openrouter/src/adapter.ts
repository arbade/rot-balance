import OpenAI from "openai";
import type {
  AIEngineAdapter,
  GenerateParams,
  GenerateResult,
  StreamChunk,
  HealthCheckResult,
  ToolDefinition,
} from "@rot-balance/core";

export interface OpenRouterAdapterOptions {
  apiKey?: string;
  baseURL?: string;
  siteUrl?: string;
  siteName?: string;
}

const SUPPORTED_MODELS = [
  // Anthropic (via OpenRouter)
  "anthropic/claude-opus-4-20250514",
  "anthropic/claude-sonnet-4-20250514",
  "anthropic/claude-3.7-sonnet",
  "anthropic/claude-3.5-sonnet",
  "anthropic/claude-3-haiku",
  // OpenAI (via OpenRouter)
  "openai/gpt-4.1",
  "openai/gpt-4.1-mini",
  "openai/gpt-4.1-nano",
  "openai/gpt-4o",
  "openai/gpt-4o-mini",
  "openai/o3",
  "openai/o4-mini",
  // Google (via OpenRouter)
  "google/gemini-2.5-pro-preview",
  "google/gemini-2.5-flash-preview",
  "google/gemini-2.0-flash",
  // Meta (via OpenRouter)
  "meta-llama/llama-3.3-70b-instruct",
  "meta-llama/llama-3.1-405b-instruct",
  "meta-llama/llama-3.1-70b-instruct",
  "meta-llama/llama-3.1-8b-instruct",
  // Mistral (via OpenRouter)
  "mistralai/mistral-large",
  "mistralai/mistral-small",
  "mistralai/codestral",
  // DeepSeek (via OpenRouter)
  "deepseek/deepseek-chat-v3-0324",
  "deepseek/deepseek-r1",
  // Qwen (via OpenRouter)
  "qwen/qwen-2.5-72b-instruct",
  "qwen/qwq-32b",
  // xAI (via OpenRouter)
  "x-ai/grok-3",
  "x-ai/grok-3-mini",
  // Cohere (via OpenRouter)
  "cohere/command-r-plus",
  "cohere/command-r",
  // Microsoft (via OpenRouter)
  "microsoft/phi-4",
  // NousResearch (via OpenRouter)
  "nousresearch/hermes-3-llama-3.1-405b",
] as const;

export class OpenRouterAdapter implements AIEngineAdapter {
  readonly name = "openrouter";
  readonly models: string[] = [...SUPPORTED_MODELS];

  private readonly client: OpenAI;

  constructor(options: OpenRouterAdapterOptions = {}) {
    const apiKey = options.apiKey ?? process.env.OPENROUTER_API_KEY;
    if (!apiKey) {
      throw new Error(
        "OpenRouter API key is required. Provide it via constructor options or OPENROUTER_API_KEY environment variable.",
      );
    }

    this.client = new OpenAI({
      apiKey,
      baseURL: options.baseURL ?? "https://openrouter.ai/api/v1",
      defaultHeaders: {
        "HTTP-Referer":
          options.siteUrl ?? process.env.OPENROUTER_SITE_URL ?? "",
        "X-Title":
          options.siteName ?? process.env.OPENROUTER_SITE_NAME ?? "rot-balance",
      },
    });
  }

  async generate<T>(params: GenerateParams<T>): Promise<GenerateResult<T>> {
    const start = performance.now();

    const messages = this.buildMessages(params);
    const requestBody: OpenAI.Chat.ChatCompletionCreateParamsNonStreaming = {
      model: params.model,
      messages,
      stream: false,
      ...(params.temperature !== undefined
        ? { temperature: params.temperature }
        : {}),
      ...(params.maxTokens !== undefined
        ? { max_tokens: params.maxTokens }
        : {}),
    };

    if (params.schema) {
      const s = params.schema as unknown as Record<string, unknown>;
      let schemaObj: Record<string, unknown>;

      if ("jsonSchema" in s && typeof s.jsonSchema === "object") {
        schemaObj = s.jsonSchema as Record<string, unknown>;
      } else if (
        "_def" in s &&
        typeof s._def === "object" &&
        s._def !== null &&
        "jsonSchema" in (s._def as Record<string, unknown>) &&
        typeof (s._def as Record<string, unknown>).jsonSchema === "object"
      ) {
        schemaObj = (s._def as Record<string, unknown>)
          .jsonSchema as Record<string, unknown>;
      } else {
        schemaObj = zodToJsonSchema(params.schema);
      }

      requestBody.response_format = {
        type: "json_schema",
        json_schema: {
          name: "output",
          schema: schemaObj,
        },
      };
    }

    if (params.tools && params.tools.length > 0) {
      requestBody.tools = params.tools.map(mapToolDefinition);
    }

    try {
      const response = await this.callWithTimeout(
        () => this.client.chat.completions.create(requestBody),
        params.timeout,
      );

      const latencyMs = performance.now() - start;
      const choice = response.choices[0];
      const rawContent = choice?.message?.content ?? "";

      let content: T;
      if (params.schema) {
        const parsed = JSON.parse(rawContent);
        content = params.schema.parse(parsed) as T;
      } else {
        content = rawContent as unknown as T;
      }

      return {
        content,
        usage: {
          inputTokens: response.usage?.prompt_tokens ?? 0,
          outputTokens: response.usage?.completion_tokens ?? 0,
        },
        model: response.model,
        latencyMs,
        cached: false,
      };
    } catch (error) {
      throw this.wrapError(error);
    }
  }

  async *stream(params: GenerateParams): AsyncIterable<StreamChunk> {
    const messages = this.buildMessages(params);
    const requestBody: OpenAI.Chat.ChatCompletionCreateParamsStreaming = {
      model: params.model,
      messages,
      stream: true,
      ...(params.temperature !== undefined
        ? { temperature: params.temperature }
        : {}),
      ...(params.maxTokens !== undefined
        ? { max_tokens: params.maxTokens }
        : {}),
    };

    if (params.tools && params.tools.length > 0) {
      requestBody.tools = params.tools.map(mapToolDefinition);
    }

    let stream: AsyncIterable<OpenAI.Chat.Completions.ChatCompletionChunk>;

    try {
      stream = await this.callWithTimeout(
        () => this.client.chat.completions.create(requestBody),
        params.timeout,
      );
    } catch (error) {
      yield { type: "error", content: String(error) };
      return;
    }

    try {
      for await (const chunk of stream) {
        const delta = chunk.choices[0]?.delta;
        if (!delta) continue;

        if (delta.content) {
          yield { type: "text", content: delta.content };
        }

        if (delta.tool_calls) {
          for (const tc of delta.tool_calls) {
            yield {
              type: "tool_call",
              content: tc.function?.arguments ?? "",
              metadata: {
                toolCallId: tc.id,
                name: tc.function?.name,
                index: tc.index,
              },
            };
          }
        }
      }

      yield { type: "done", content: "" };
    } catch (error) {
      yield { type: "error", content: String(error) };
    }
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const start = performance.now();

    try {
      await this.client.chat.completions.create({
        model: "openai/gpt-4o-mini",
        messages: [{ role: "user", content: "ping" }],
        max_tokens: 1,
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

  private buildMessages(
    params: GenerateParams,
  ): OpenAI.Chat.ChatCompletionMessageParam[] {
    const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [];

    if (params.systemPrompt) {
      messages.push({ role: "system", content: params.systemPrompt });
    }

    for (const msg of params.messages) {
      if (msg.role === "system") {
        messages.push({ role: "system", content: msg.content });
      } else if (msg.role === "assistant") {
        messages.push({ role: "assistant", content: msg.content });
      } else {
        messages.push({ role: "user", content: msg.content });
      }
    }

    return messages;
  }

  private async callWithTimeout<R>(
    fn: () => Promise<R>,
    timeoutMs?: number,
  ): Promise<R> {
    if (!timeoutMs) {
      return fn();
    }

    return Promise.race([
      fn(),
      new Promise<never>((_, reject) => {
        setTimeout(
          () => reject(new Error(`Request timed out after ${timeoutMs}ms`)),
          timeoutMs,
        );
      }),
    ]);
  }

  private wrapError(error: unknown): Error {
    if (error instanceof OpenAI.APIError) {
      const status = error.status;

      if (status === 401) {
        return new Error(
          "OpenRouter authentication failed. Check your API key.",
        );
      }
      if (status === 429) {
        return new Error(
          "OpenRouter rate limit exceeded. Please retry after a delay.",
        );
      }
      if (status && status >= 500) {
        return new Error(
          `OpenRouter server error (${status}). Please retry later.`,
        );
      }

      return new Error(`OpenRouter API error (${status}): ${error.message}`);
    }

    if (error instanceof Error) {
      if (error.message.includes("timed out")) {
        return error;
      }
      return error;
    }

    return new Error(String(error));
  }
}

function mapToolDefinition(
  tool: ToolDefinition,
): OpenAI.Chat.ChatCompletionTool {
  return {
    type: "function",
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.inputSchema,
    },
  };
}

/**
 * Minimal Zod-to-JSON-Schema conversion for structured output.
 * Handles the common Zod types used in GenerateParams schemas.
 */
function zodToJsonSchema(schema: unknown): Record<string, unknown> {
  const zodSchema = schema as {
    _def?: { typeName?: string };
    parse?: (v: unknown) => unknown;
  };

  if (zodSchema._def && typeof zodSchema._def === "object") {
    return extractZodShape(zodSchema);
  }

  // Fallback: treat as opaque JSON object schema
  return { type: "object" };
}

function extractZodShape(schema: unknown): Record<string, unknown> {
  const def = (schema as { _def: Record<string, unknown> })._def;
  const typeName = def.typeName as string | undefined;

  if (typeName === "ZodObject") {
    const shape = def.shape as
      | (() => Record<string, unknown>)
      | Record<string, unknown>;
    const resolved = typeof shape === "function" ? shape() : shape;
    const properties: Record<string, unknown> = {};
    const required: string[] = [];

    for (const [key, value] of Object.entries(resolved)) {
      properties[key] = extractZodShape(value);
      const valDef = (value as { _def?: { typeName?: string } })._def;
      if (valDef?.typeName !== "ZodOptional") {
        required.push(key);
      }
    }

    return {
      type: "object",
      properties,
      required,
      additionalProperties: false,
    };
  }

  if (typeName === "ZodString") return { type: "string" };
  if (typeName === "ZodNumber") return { type: "number" };
  if (typeName === "ZodBoolean") return { type: "boolean" };

  if (typeName === "ZodArray") {
    const innerType = def.type as unknown;
    return { type: "array", items: extractZodShape(innerType) };
  }

  if (typeName === "ZodOptional") {
    const innerType = def.innerType as unknown;
    return extractZodShape(innerType);
  }

  if (typeName === "ZodEnum") {
    const values = def.values as string[];
    return { type: "string", enum: values };
  }

  return { type: "object" };
}
