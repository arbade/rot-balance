import {
  BedrockRuntimeClient,
  ConverseCommand,
  ConverseStreamCommand,
  type ContentBlock,
  type ConversationRole,
  type ConverseCommandInput,
  type ConverseStreamCommandInput,
  type SystemContentBlock,
  type ToolConfiguration,
  type ToolInputSchema,
} from "@aws-sdk/client-bedrock-runtime";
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
  // Anthropic Claude (via Bedrock)
  "anthropic.claude-opus-4-20250514-v1:0",
  "anthropic.claude-sonnet-4-20250514-v1:0",
  "anthropic.claude-3-7-sonnet-20250219-v1:0",
  "anthropic.claude-3-5-sonnet-20241022-v2:0",
  "anthropic.claude-3-5-haiku-20241022-v1:0",
  "anthropic.claude-3-opus-20240229-v1:0",
  "anthropic.claude-3-haiku-20240307-v1:0",
  // Amazon Nova
  "amazon.nova-pro-v1:0",
  "amazon.nova-lite-v1:0",
  "amazon.nova-micro-v1:0",
  // Amazon Titan
  "amazon.titan-text-express-v1",
  "amazon.titan-text-lite-v1",
  // Meta Llama (via Bedrock)
  "meta.llama3-1-405b-instruct-v1:0",
  "meta.llama3-1-70b-instruct-v1:0",
  "meta.llama3-1-8b-instruct-v1:0",
  "meta.llama3-70b-instruct-v1:0",
  "meta.llama3-8b-instruct-v1:0",
  // Mistral (via Bedrock)
  "mistral.mistral-large-2407-v1:0",
  "mistral.mixtral-8x7b-instruct-v0:1",
  "mistral.mistral-7b-instruct-v0:2",
  // Cohere (via Bedrock)
  "cohere.command-r-plus-v1:0",
  "cohere.command-r-v1:0",
  "cohere.command-text-v14",
  // AI21 Labs (via Bedrock)
  "ai21.jamba-instruct-v1:0",
] as const;

export interface BedrockAdapterOptions {
  region?: string;
}

export class BedrockAdapter implements AIEngineAdapter {
  readonly name = "bedrock";
  readonly models: string[] = [...SUPPORTED_MODELS];

  private readonly client: BedrockRuntimeClient;

  constructor(options: BedrockAdapterOptions = {}) {
    const region = options.region ?? process.env.AWS_REGION ?? "us-east-1";
    this.client = new BedrockRuntimeClient({ region });
  }

  async generate<T>(params: GenerateParams<T>): Promise<GenerateResult<T>> {
    const start = performance.now();

    const messages = this.buildMessages(params.messages);
    const system = this.buildSystem(params.systemPrompt);

    const input: ConverseCommandInput = {
      modelId: params.model,
      messages,
      ...(system.length > 0 ? { system } : {}),
      inferenceConfig: {
        maxTokens: params.maxTokens ?? DEFAULT_MAX_TOKENS,
        ...(params.temperature !== undefined
          ? { temperature: params.temperature }
          : {}),
      },
    };

    // For structured output, use tool_use to force JSON conformance
    if (params.schema) {
      const jsonSchema = zodToJsonSchema(params.schema);
      const toolConfig: ToolConfiguration = {
        tools: [
          {
            toolSpec: {
              name: "structured_output",
              description:
                "Return the result conforming to the required JSON schema.",
              inputSchema: {
                json: jsonSchema,
              } as ToolInputSchema,
            },
          },
        ],
        toolChoice: {
          tool: { name: "structured_output" },
        },
      };
      input.toolConfig = toolConfig;
    }

    // If tools are provided (without schema), map them
    if (!params.schema && params.tools?.length) {
      const toolConfig: ToolConfiguration = {
        tools: params.tools.map((t) => ({
          toolSpec: {
            name: t.name,
            description: t.description,
            inputSchema: {
              json: t.inputSchema,
            } as ToolInputSchema,
          },
        })),
      };
      input.toolConfig = toolConfig;
    }

    try {
      const command = new ConverseCommand(input);
      const response = await this.withTimeout(
        this.client.send(command),
        params.timeout,
      );

      const latencyMs = performance.now() - start;

      let content: T;
      if (params.schema) {
        // Extract the toolUse block
        const toolBlock = response.output?.message?.content?.find(
          (block) => "toolUse" in block,
        );
        if (!toolBlock || !("toolUse" in toolBlock)) {
          throw new Error(
            "Expected structured output via toolUse but received none.",
          );
        }
        content = params.schema.parse(toolBlock.toolUse?.input) as T;
      } else {
        // Extract text content
        const textBlock = response.output?.message?.content?.find(
          (block) => "text" in block,
        );
        content = (
          textBlock && "text" in textBlock ? textBlock.text ?? "" : ""
        ) as unknown as T;
      }

      return {
        content,
        usage: {
          inputTokens: response.usage?.inputTokens ?? 0,
          outputTokens: response.usage?.outputTokens ?? 0,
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
    const messages = this.buildMessages(params.messages);
    const system = this.buildSystem(params.systemPrompt);

    const input: ConverseStreamCommandInput = {
      modelId: params.model,
      messages,
      ...(system.length > 0 ? { system } : {}),
      inferenceConfig: {
        maxTokens: params.maxTokens ?? DEFAULT_MAX_TOKENS,
        ...(params.temperature !== undefined
          ? { temperature: params.temperature }
          : {}),
      },
    };

    if (params.tools?.length) {
      const toolConfig: ToolConfiguration = {
        tools: params.tools.map((t) => ({
          toolSpec: {
            name: t.name,
            description: t.description,
            inputSchema: {
              json: t.inputSchema,
            } as ToolInputSchema,
          },
        })),
      };
      input.toolConfig = toolConfig;
    }

    try {
      const command = new ConverseStreamCommand(input);
      const response = await this.client.send(command);

      if (!response.stream) {
        yield { type: "error", content: "No stream returned from Bedrock." };
        return;
      }

      for await (const event of response.stream) {
        if (event.contentBlockDelta) {
          const delta = event.contentBlockDelta.delta;
          if (delta && "text" in delta && delta.text) {
            yield {
              type: "text",
              content: delta.text,
            };
          }
          if (delta && "toolUse" in delta && delta.toolUse) {
            yield {
              type: "tool_call",
              content: delta.toolUse.input ?? "",
              metadata: {
                index: event.contentBlockDelta.contentBlockIndex,
              },
            };
          }
        } else if (event.messageStop) {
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
      const command = new ConverseCommand({
        modelId: SUPPORTED_MODELS[0],
        messages: [
          {
            role: "user" as ConversationRole,
            content: [{ text: "hi" }] as ContentBlock[],
          },
        ],
        inferenceConfig: {
          maxTokens: HEALTH_CHECK_MAX_TOKENS,
        },
      });

      await this.client.send(command);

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
   * Map GenerateParams messages to Bedrock Converse message format.
   * System messages are filtered out (they go to the system param).
   */
  private buildMessages(
    messages: GenerateParams["messages"],
  ): ConverseCommandInput["messages"] {
    return messages
      .filter((m) => m.role !== "system")
      .map((m) => ({
        role: (m.role === "assistant" ? "assistant" : "user") as ConversationRole,
        content: [{ text: m.content }] as ContentBlock[],
      }));
  }

  /**
   * Build the system content blocks from the system prompt.
   */
  private buildSystem(systemPrompt?: string): SystemContentBlock[] {
    if (!systemPrompt) return [];
    return [{ text: systemPrompt } as SystemContentBlock];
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
      const name = error.name;

      if (
        name === "AccessDeniedException" ||
        name === "UnrecognizedClientException" ||
        message.includes("security token") ||
        message.includes("credentials")
      ) {
        return new Error(
          "Bedrock authentication failed: check your AWS credentials.",
        );
      }
      if (name === "ThrottlingException" || message.includes("Rate exceeded")) {
        return new Error(
          "Bedrock rate limit exceeded. Please retry later.",
        );
      }
      if (
        name === "InternalServerException" ||
        name === "ServiceUnavailableException"
      ) {
        return new Error(`Bedrock server error: ${message}`);
      }
      if (name === "ModelTimeoutException") {
        return new Error(`Bedrock model timed out: ${message}`);
      }
      return new Error(`Bedrock API error: ${message}`);
    }

    return new Error(String(error));
  }
}
