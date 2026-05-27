// Core engine
export { Orchestrator, PluginNotFoundError, StepExecutionError, ActionNotDeclaredError } from "./orchestrator.js";
export type { ExecuteOptions } from "./orchestrator.js";
export { RollbackEngine } from "./rollback.js";
export type { RollbackReport } from "./rollback.js";
export { StateMachine, InvalidTransitionError } from "./state-machine.js";
export { Checkpointer } from "./checkpoint.js";
export { LockManager, LockAcquisitionError } from "./lock-manager.js";
export { setup as setupSignals, onShutdown } from "./signal-handler.js";

// Security
export { sanitize, sanitizeString, assertNoSecrets, SecretLeakageError } from "./security/sanitizer.js";
export { SecretBox, scrubSecrets, secretSafeReplacer } from "./security/secret-box.js";
export { validateWorkflowAgainstPolicy, DEFAULT_POLICY, PolicyViolationError } from "./security/policy.js";
export type { ExecutionPolicy } from "./security/policy.js";
export { validateAIOutput, AIOutputGuardError } from "./security/ai-output-guard.js";
export type { AIGeneratedPlan, AIGeneratedStep } from "./security/ai-output-guard.js";

// Compliance
export { ComplianceScanner } from "./compliance-scanner.js";
export type {
  ComplianceCheck,
  ComplianceDomain,
  ScanBinding,
  CheckResult,
  DomainResult,
  ComplianceReport,
} from "./compliance-scanner.js";

// Agent system
export { AgentRuntime, AgentPermissionError, AgentToolCallError, AgentMaxTurnsError } from "./agent-runtime.js";
export { WorkflowRunner, PhaseGateRejectedError } from "./workflow-runner.js";

// Types — AI Engine
export type {
  AIEngineAdapter,
  GenerateParams,
  GenerateResult,
  ToolCallResult,
  StreamChunk,
  HealthCheckResult,
  Message,
  ToolDefinition,
  TokenUsage,
} from "./types/ai-engine.js";

// Types — Plugin
export type {
  Plugin,
  PluginConfig,
  ActionDefinition,
  ActionResult,
  UndoFunction,
  DiscoveryResult,
  SanitizedResource,
} from "./types/plugin.js";

// Types — Workflow
export type {
  WorkflowDefinition,
  AgentPersona,
  AgentDefinition,
  AgentHandoff,
  AgentTurn,
  AgentToolCall,
  WorkflowPhase,
  PhaseGate,
  PhaseGateType,
  AgentWorkflowTemplate,
  AgentSessionState,
  AgentTurnOptions,
  AgentRunOptions,
  WorkflowRunnerOptions,
  AIConfig,
  StepDefinition,
  ErrorStrategy,
  WorkflowConstraints,
  ParameterValue,
} from "./types/workflow.js";

// Types — Execution
export type {
  ExecutionState,
  ExecutionStatus,
  StepExecution,
  StepStatus,
  DryRunResult,
  PermissionCheck,
  RollbackLogEntry,
  ExecutionError,
} from "./types/execution.js";
