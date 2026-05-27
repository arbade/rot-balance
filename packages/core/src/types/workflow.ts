export interface WorkflowDefinition {
  id: string;
  name: string;
  description: string;
  version: string;
  agent?: AgentPersona;
  ai: AIConfig;
  steps: StepDefinition[];
  onError: ErrorStrategy;
  constraints?: WorkflowConstraints;
}

export interface AgentPersona {
  name: string;
  role: string;
  expertise: string[];
  guidelines: string[];
}

export interface AgentDefinition {
  id: string;
  name: string;
  role: string;
  icon: string;
  expertise: string[];
  systemPrompt: string;
  guidelines: string[];
  allowedPlugins?: string[];
  allowedActions?: Record<string, string[]>;
  temperature?: number;
  maxTokens?: number;
}

export interface AgentHandoff {
  from: string;
  to: string;
  reason: string;
  context: string;
}

export interface AgentTurn {
  agentId: string;
  role: "agent" | "user" | "system";
  content: string;
  toolCalls?: AgentToolCall[];
  timestamp: string;
}

export interface AgentToolCall {
  plugin: string;
  action: string;
  parameters: Record<string, unknown>;
  result?: import("./plugin.js").ActionResult;
}

export interface WorkflowPhase {
  id: string;
  name: string;
  description: string;
  agents: string[];
  gate?: PhaseGate;
}

export type PhaseGateType = "approval" | "auto" | "condition";

export interface PhaseGate {
  type: PhaseGateType;
  approver?: string;
  condition?: string;
}

export interface AgentWorkflowTemplate {
  id: string;
  name: string;
  description: string;
  version: string;
  phases: WorkflowPhase[];
  agents: Record<string, AgentDefinition>;
  ai: AIConfig;
  onError: ErrorStrategy;
  constraints?: WorkflowConstraints;
}

export interface AgentSessionState {
  sessionId: string;
  workflowTemplateId?: string;
  currentPhase?: string;
  activeAgent: string;
  turns: AgentTurn[];
  phaseResults: Record<string, string>;
  startedAt: string;
  completedAt?: string;
}

export interface AgentTurnOptions {
  onToolCall?: (call: AgentToolCall) => void;
  onToolResult?: (call: AgentToolCall) => void;
  maxToolCalls?: number;
}

export interface AgentRunOptions extends AgentTurnOptions {
  maxTurns?: number;
  onTurn?: (turn: AgentTurn) => void;
  onHandoff?: (handoff: AgentHandoff) => void;
}

export interface WorkflowRunnerOptions extends AgentRunOptions {
  onPhaseStart?: (phase: WorkflowPhase) => void;
  onPhaseComplete?: (phase: WorkflowPhase, summary: string) => void;
  onGateApproval?: (phase: WorkflowPhase, summary: string) => Promise<boolean>;
}

export interface AIConfig {
  engine: string;
  model: string;
  fallback?: AIConfig;
  temperature?: number;
  maxRetries?: number;
}

export interface StepDefinition {
  sequence: number;
  name: string;
  plugin: string;
  action: string;
  parameters: Record<string, unknown>;
  dependsOn?: number[];
  timeout?: number;
  retries?: number;
  condition?: string;
}

export type ErrorStrategy = "rollback" | "continue" | "pause" | "custom";

export interface WorkflowConstraints {
  maxDuration?: number;
  maxConcurrentSteps?: number;
  requireDryRun?: boolean;
  requireApproval?: boolean;
}

export type ParameterValue =
  | { type: "literal"; value: unknown }
  | { type: "reference"; step: number; path: string }
  | { type: "ai"; prompt: string }
  | { type: "secret"; key: string }
  | { type: "env"; variable: string };
