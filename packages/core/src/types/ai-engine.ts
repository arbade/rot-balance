import type { z } from "zod";

export interface AIEngineAdapter {
  readonly name: string;
  readonly models: string[];

  generate<T>(params: GenerateParams<T>): Promise<GenerateResult<T>>;
  stream(params: GenerateParams): AsyncIterable<StreamChunk>;
  healthCheck(): Promise<HealthCheckResult>;
}

export interface GenerateParams<T = unknown> {
  model: string;
  systemPrompt: string;
  messages: Message[];
  schema?: z.ZodType<T>;
  temperature?: number;
  maxTokens?: number;
  tools?: ToolDefinition[];
  timeout?: number;
}

export interface Message {
  role: "user" | "assistant" | "system";
  content: string;
}

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface ToolCallResult {
  id: string;
  name: string;
  input: Record<string, unknown>;
}

export interface GenerateResult<T = unknown> {
  content: T;
  usage: TokenUsage;
  model: string;
  latencyMs: number;
  cached: boolean;
  toolCalls?: ToolCallResult[];
  stopReason?: "end_turn" | "tool_use" | "max_tokens";
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cost?: number;
}

export interface StreamChunk {
  type: "text" | "tool_call" | "error" | "done";
  content: string;
  metadata?: Record<string, unknown>;
}

export interface HealthCheckResult {
  ok: boolean;
  latencyMs: number;
  error?: string;
}
