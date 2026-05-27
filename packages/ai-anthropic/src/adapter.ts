import Anthropic from "@anthropic-ai/sdk";
import type {
  AIEngineAdapter,
  GenerateParams,
  GenerateResult,
  HealthCheckResult,
  StreamChunk,
} from "@rot-balance/core";
import { zodToJsonSchema } from "./zod-to-json-schema.js";

const DEFAULT_MAX_TOKENS = 4096;
const HEALTH_CHECK_MAX_TOKENS = 1;

const SUPPORTED_MODELS = [
  // Claude 4 family
  "claude-opus-4-20250514",
  "claude-sonnet-4-20250514",
  "claude-haiku-4-20250514",
  // Claude 3.7
  "claude-3-7-sonnet-20250219",
  // Claude 3.5 family
  "claude-3-5-sonnet-20241022",
  "claude-3-5-sonnet-20240620",
  "claude-3-5-haiku-20241022",
  // Claude 3 family
  "claude-3-opus-20240229",
  "claude-3-sonnet-20240229",
  "claude-3-haiku-20240307",
] as const;

export interface AnthropicAdapterOptions {
  apiKey?: string;
}

export class AnthropicAdapter implements AIEngineAdapter {
  readonly name = "anthropic";
  readonly models: string[] = [...SUPPORTED_MODELS];

  private readonly client: Anthropic;

  constructor(options: AnthropicAdapterOptions = {}) {
    const apiKey = options.apiKey ?? process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      throw new Error(
        "Anthropic API key is required. Provide it via the apiKey option or the ANTHROPIC_API_KEY environment variable.",
      );
    }
    this.client = new Anthropic({ apiKey });
  }

  async generate<T>(params: GenerateParams<T>): Promise<GenerateResult<T>> {
    const start = performance.now();

    const messages = this.mapMessages(params.messages);
    const requestParams: Anthropic.MessageCreateParamsNonStreaming = {
      model: params.model,
      max_tokens: params.maxTokens ?? DEFAULT_MAX_TOKENS,
      messages,
      ...(params.systemPrompt ? { system: params.systemPrompt } : {}),
      ...(params.temperature !== undefined
        ? { temperature: params.temperature }
        : {}),
    };

    // If a schema is provided, use tool_use to force structured output
    if (params.schema) {
      const jsonSchema = zodToJsonSchema(params.schema);
      requestParams.tools = [
        {
          name: "structured_output",
          description:
            "Return the result conforming to the required JSON schema.",
          input_schema: jsonSchema as Anthropic.Tool.InputSchema,
        },
      ];
      requestParams.tool_choice = {
        type: "tool",
        name: "structured_output",
      };
    }

    // If tools are provided (without schema), map them
    if (!params.schema && params.tools?.length) {
      requestParams.tools = params.tools.map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: t.inputSchema as Anthropic.Tool.InputSchema,
      }));
    }

    try {
      const response = await this.withTimeout(
        this.client.messages.create(requestParams),
        params.timeout,
      );

      const latencyMs = performance.now() - start;

      let content: T;
      if (params.schema) {
        const toolBlock = response.content.find(
          (block): block is Anthropic.ContentBlock & { type: "tool_use" } =>
            block.type === "tool_use",
        );
        if (!toolBlock) {
          throw new Error(
            "Expected structured output via tool_use but received none.",
          );
        }
        content = params.schema.parse(toolBlock.input) as T;
      } else {
        const textBlock = response.content.find(
          (block): block is Anthropic.TextBlock => block.type === "text",
        );
        content = (textBlock?.text ?? "") as T;
      }

      const toolUseBlocks = response.content.filter(
        (block): block is Anthropic.ContentBlock & { type: "tool_use"; id: string; name: string; input: Record<string, unknown> } =>
          block.type === "tool_use",
      );

      const toolCalls = !params.schema && toolUseBlocks.length > 0
        ? toolUseBlocks.map((block) => ({
            id: block.id,
            name: block.name,
            input: block.input as Record<string, unknown>,
          }))
        : undefined;

      const stopReason = response.stop_reason === "tool_use"
        ? ("tool_use" as const)
        : response.stop_reason === "max_tokens"
          ? ("max_tokens" as const)
          : ("end_turn" as const);

      return {
        content,
        usage: {
          inputTokens: response.usage.input_tokens,
          outputTokens: response.usage.output_tokens,
        },
        model: response.model,
        latencyMs,
        cached: response.usage.cache_read_input_tokens
          ? response.usage.cache_read_input_tokens > 0
          : false,
        toolCalls,
        stopReason,
      };
    } catch (error) {
      throw this.wrapError(error);
    }
  }

  async *stream(params: GenerateParams): AsyncIterable<StreamChunk> {
    const messages = this.mapMessages(params.messages);
    const requestParams: Anthropic.MessageCreateParamsStreaming = {
      model: params.model,
      max_tokens: params.maxTokens ?? DEFAULT_MAX_TOKENS,
      messages,
      stream: true,
      ...(params.systemPrompt ? { system: params.systemPrompt } : {}),
      ...(params.temperature !== undefined
        ? { temperature: params.temperature }
        : {}),
    };

    if (params.tools?.length) {
      requestParams.tools = params.tools.map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: t.inputSchema as Anthropic.Tool.InputSchema,
      }));
    }

    try {
      const stream = this.client.messages.stream(requestParams);

      for await (const event of stream) {
        if (
          event.type === "content_block_delta" &&
          event.delta.type === "text_delta"
        ) {
          yield {
            type: "text",
            content: event.delta.text,
          };
        } else if (
          event.type === "content_block_delta" &&
          event.delta.type === "input_json_delta"
        ) {
          yield {
            type: "tool_call",
            content: event.delta.partial_json,
            metadata: { index: event.index },
          };
        } else if (event.type === "message_stop") {
          yield {
            type: "done",
            content: "",
          };
        }
      }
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
      await this.client.messages.create({
        model: SUPPORTED_MODELS[0],
        max_tokens: HEALTH_CHECK_MAX_TOKENS,
        messages: [{ role: "user", content: "hi" }],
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
   * Map GenerateParams messages to Anthropic message format.
   * System messages are filtered out (they go to the system param).
   */
  private mapMessages(
    messages: GenerateParams["messages"],
  ): Anthropic.MessageParam[] {
    return messages
      .filter((m) => m.role !== "system")
      .map((m) => ({
        role: m.role as "user" | "assistant",
        content: m.content,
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
    if (error instanceof Error && error.message.startsWith("Request timed out")) {
      return error;
    }

    if (error instanceof Anthropic.APIError) {
      const status = error.status;
      if (status === 401) {
        return new Error("Anthropic authentication failed: invalid API key.");
      }
      if (status === 429) {
        return new Error("Anthropic rate limit exceeded. Please retry later.");
      }
      if (status >= 500) {
        return new Error(
          `Anthropic server error (${status}): ${error.message}`,
        );
      }
      return new Error(`Anthropic API error (${status}): ${error.message}`);
    }

    if (error instanceof Error) {
      return error;
    }
    return new Error(String(error));
  }
}
