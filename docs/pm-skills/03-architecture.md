# Phase 3: Senior Architect System Design

> Full architectural blueprint — plugin system, provider adapters, AI engine abstraction, SaaS connectors, state machine, rollback engine, CLI + SDK dual interface. Every happy path and sad path documented.

---

## 1. System Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                        rot-balance                              │
│                                                                 │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐       │
│  │   CLI    │  │   SDK    │  │  Config  │  │  Plugin  │       │
│  │ (yargs)  │  │ (API)    │  │  Loader  │  │  Registry│       │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘  └────┬─────┘       │
│       │              │              │              │             │
│       └──────────────┴──────┬───────┴──────────────┘             │
│                             │                                    │
│                    ┌────────▼────────┐                           │
│                    │  Orchestrator   │                           │
│                    │  (Core Engine)  │                           │
│                    └────────┬────────┘                           │
│                             │                                    │
│         ┌───────────────────┼───────────────────┐               │
│         │                   │                   │               │
│  ┌──────▼──────┐  ┌────────▼────────┐  ┌───────▼───────┐      │
│  │  AI Engine  │  │  Exec Engine    │  │  SaaS Plugin  │      │
│  │  Abstraction│  │  (State Machine)│  │  Connectors   │      │
│  └──────┬──────┘  └────────┬────────┘  └───────┬───────┘      │
│         │                  │                    │               │
│  ┌──────▼──────┐  ┌────────▼────────┐  ┌───────▼───────┐      │
│  │  Adapters   │  │  - Checkpoint   │  │  - GitHub     │      │
│  │  - Anthropic│  │  - Rollback     │  │  - Slack      │      │
│  │  - OpenAI   │  │  - Lock Manager │  │  - AWS        │      │
│  │  - Google   │  │  - Signal Trap  │  │  - Jira       │      │
│  │  - Ollama   │  │  - DryRun       │  │  - Linear     │      │
│  │  - Bedrock  │  └─────────────────┘  │  - Custom...  │      │
│  │  - Azure AI │                       └───────────────┘      │
│  └─────────────┘                                               │
│                                                                 │
│  ┌─────────────────────────────────────────────────────┐       │
│  │              Security Layer (Zero-Knowledge)         │       │
│  │  - Secret Vault (OS Keychain / env / encrypted file)│       │
│  │  - Metadata Sanitizer (redact before LLM)           │       │
│  │  - Audit Logger (append-only, no secrets)            │       │
│  └─────────────────────────────────────────────────────┘       │
└─────────────────────────────────────────────────────────────────┘
```

---

## 2. Package Architecture (npm Monorepo)

```
rot-balance/
├── packages/
│   ├── core/                    # @rot-balance/core
│   │   ├── src/
│   │   │   ├── orchestrator.ts      # Main orchestration engine
│   │   │   ├── state-machine.ts     # Transactional state machine
│   │   │   ├── rollback.ts          # LIFO rollback engine
│   │   │   ├── checkpoint.ts        # fsync-safe state persistence
│   │   │   ├── lock-manager.ts      # File-based concurrency lock
│   │   │   ├── signal-handler.ts    # SIGINT/SIGTERM interception
│   │   │   ├── schema-validator.ts  # JSON Schema plan validation
│   │   │   ├── plugin-registry.ts   # Plugin discovery & loading
│   │   │   ├── security/
│   │   │   │   ├── vault.ts             # OS keychain abstraction
│   │   │   │   ├── sanitizer.ts         # Metadata redaction engine
│   │   │   │   └── audit-logger.ts      # Append-only audit log
│   │   │   ├── types/
│   │   │   │   ├── plugin.ts            # Plugin interface contracts
│   │   │   │   ├── workflow.ts          # Workflow definition types
│   │   │   │   ├── step.ts              # Step execution types
│   │   │   │   └── ai-engine.ts         # AI engine adapter interface
│   │   │   └── index.ts
│   │   ├── package.json
│   │   └── tsconfig.json
│   │
│   ├── cli/                     # @rot-balance/cli (or just `rot-balance`)
│   │   ├── src/
│   │   │   ├── bin.ts               # Entry point (#!/usr/bin/env node)
│   │   │   ├── commands/
│   │   │   │   ├── init.ts
│   │   │   │   ├── discover.ts
│   │   │   │   ├── plan.ts
│   │   │   │   ├── apply.ts
│   │   │   │   ├── status.ts
│   │   │   │   └── rollback.ts
│   │   │   └── ui/
│   │   │       ├── prompts.ts       # Interactive prompts (inquirer)
│   │   │       ├── spinner.ts       # Progress indicators
│   │   │       └── table.ts         # Table output formatting
│   │   └── package.json
│   │
│   ├── ai-anthropic/            # @rot-balance/ai-anthropic
│   │   ├── src/adapter.ts
│   │   └── package.json
│   │
│   ├── ai-openai/               # @rot-balance/ai-openai
│   │   ├── src/adapter.ts
│   │   └── package.json
│   │
│   ├── ai-google/               # @rot-balance/ai-google
│   │   ├── src/adapter.ts
│   │   └── package.json
│   │
│   ├── ai-ollama/               # @rot-balance/ai-ollama
│   │   ├── src/adapter.ts
│   │   └── package.json
│   │
│   ├── ai-bedrock/              # @rot-balance/ai-bedrock
│   │   ├── src/adapter.ts
│   │   └── package.json
│   │
│   ├── plugin-github/           # @rot-balance/plugin-github
│   │   ├── src/
│   │   │   ├── connector.ts
│   │   │   ├── actions/
│   │   │   │   ├── create-issue.ts
│   │   │   │   ├── update-secret.ts
│   │   │   │   └── trigger-workflow.ts
│   │   │   └── discovery.ts
│   │   └── package.json
│   │
│   ├── plugin-slack/            # @rot-balance/plugin-slack
│   ├── plugin-aws/              # @rot-balance/plugin-aws
│   ├── plugin-jira/             # @rot-balance/plugin-jira
│   ├── plugin-linear/           # @rot-balance/plugin-linear
│   └── plugin-kubernetes/       # @rot-balance/plugin-kubernetes
│
├── examples/
│   ├── key-rotation/            # Original use case
│   ├── deploy-notifier/         # Multi-SaaS workflow
│   ├── incident-responder/      # AI agent with rollback
│   └── code-review-agent/       # BMAD-style agent persona
│
├── package.json                 # Workspace root
├── turbo.json                   # Turborepo config
├── tsconfig.base.json
└── .changeset/                  # Changesets for versioning
```

---

## 3. Core Interfaces (TypeScript Type System)

### 3.1 AI Engine Adapter Interface

```typescript
// @rot-balance/core/src/types/ai-engine.ts

export interface AIEngineAdapter {
  readonly name: string;
  readonly models: string[];

  /**
   * Generate a structured response from the AI engine.
   * CRITICAL: `context` must NEVER contain plaintext secrets.
   * The sanitizer runs before this method is called.
   */
  generate<T>(params: GenerateParams): Promise<GenerateResult<T>>;

  /**
   * Stream a response for real-time output.
   */
  stream(params: GenerateParams): AsyncIterable<StreamChunk>;

  /**
   * Validate that the engine is reachable and credentials are valid.
   */
  healthCheck(): Promise<HealthCheckResult>;
}

export interface GenerateParams {
  model: string;
  systemPrompt: string;
  messages: Message[];
  schema?: JSONSchema;         // Force structured output
  temperature?: number;
  maxTokens?: number;
  tools?: ToolDefinition[];
  timeout?: number;            // ms, default 30000
}

export interface GenerateResult<T = unknown> {
  content: T;
  usage: { inputTokens: number; outputTokens: number; cost?: number };
  model: string;
  latencyMs: number;
  cached: boolean;
}

export interface StreamChunk {
  type: 'text' | 'tool_call' | 'error' | 'done';
  content: string;
  metadata?: Record<string, unknown>;
}

export interface HealthCheckResult {
  ok: boolean;
  latencyMs: number;
  error?: string;
}
```

### 3.2 Plugin Interface

```typescript
// @rot-balance/core/src/types/plugin.ts

export interface Plugin {
  readonly name: string;           // e.g., "github", "slack", "aws"
  readonly version: string;
  readonly description: string;

  /** Actions this plugin can perform */
  readonly actions: Record<string, ActionDefinition>;

  /** Discovery: what resources does this plugin manage? */
  discover?(config: PluginConfig): Promise<DiscoveryResult>;

  /** Initialize plugin (validate credentials, setup clients) */
  initialize(config: PluginConfig): Promise<void>;

  /** Execute an action */
  execute(action: string, params: Record<string, unknown>): Promise<ActionResult>;

  /** Generate the UNDO function for rollback */
  rollback(action: string, params: Record<string, unknown>, result: ActionResult): Promise<UndoFunction>;

  /** Destroy/cleanup plugin resources */
  destroy?(): Promise<void>;
}

export interface ActionDefinition {
  name: string;
  description: string;
  inputSchema: JSONSchema;
  outputSchema: JSONSchema;
  idempotent: boolean;
  reversible: boolean;
  dryRunSupported: boolean;
}

export interface ActionResult {
  success: boolean;
  data: Record<string, unknown>;
  rollbackData?: Record<string, unknown>;  // Data needed for undo
  metadata?: Record<string, unknown>;
}

export type UndoFunction = () => Promise<void>;

export interface DiscoveryResult {
  provider: string;
  resources: SanitizedResource[];  // NEVER contains secrets
  scannedAt: Date;
}

export interface SanitizedResource {
  id: string;
  type: string;
  name: string;
  metadata: Record<string, string>;  // Only non-sensitive metadata
  // NO secret values, NO tokens, NO private keys
}
```

### 3.3 Workflow Definition

```typescript
// @rot-balance/core/src/types/workflow.ts

export interface WorkflowDefinition {
  id: string;
  name: string;
  description: string;
  version: string;

  /** Agent persona (BMAD-inspired) */
  agent?: AgentPersona;

  /** AI engine configuration */
  ai: AIConfig;

  /** Workflow steps */
  steps: StepDefinition[];

  /** Global error handling */
  onError: ErrorStrategy;

  /** Execution constraints */
  constraints?: WorkflowConstraints;
}

export interface AgentPersona {
  name: string;           // e.g., "SecurityRotator", "DeployNotifier"
  role: string;           // e.g., "You are a senior DevSecOps engineer..."
  expertise: string[];    // e.g., ["AWS IAM", "GitHub Actions", "key rotation"]
  guidelines: string[];   // Behavioral rules for the AI
}

export interface AIConfig {
  engine: string;          // "anthropic" | "openai" | "google" | "ollama" | "bedrock"
  model: string;           // "claude-sonnet-4-20250514" | "gpt-4o" | etc.
  fallback?: AIConfig;     // Fallback chain: Claude → GPT → Ollama
  temperature?: number;
  maxRetries?: number;
}

export interface StepDefinition {
  sequence: number;
  name: string;
  plugin: string;          // Which plugin handles this step
  action: string;          // Which action within the plugin
  parameters: Record<string, unknown> | ParameterResolver;
  dependsOn?: number[];    // Steps that must complete first
  timeout?: number;        // ms
  retries?: number;
  condition?: string;      // JSONPath expression for conditional execution
}

export type ParameterResolver =
  | { type: 'literal'; value: unknown }
  | { type: 'reference'; step: number; path: string }  // Output from prior step
  | { type: 'ai'; prompt: string }                      // AI-generated value
  | { type: 'secret'; key: string }                     // From secure vault
  | { type: 'env'; variable: string };                   // Environment variable

export type ErrorStrategy = 'rollback' | 'continue' | 'pause' | 'custom';

export interface WorkflowConstraints {
  maxDuration?: number;         // ms
  maxConcurrentSteps?: number;
  requireDryRun?: boolean;
  requireApproval?: boolean;
}
```

### 3.4 Execution State

```typescript
// @rot-balance/core/src/types/step.ts

export interface ExecutionState {
  workflowId: string;
  runId: string;
  status: ExecutionStatus;
  startedAt: Date;
  completedAt?: Date;
  steps: StepExecution[];
  rollbackLog?: RollbackEntry[];
  error?: ExecutionError;
}

export type ExecutionStatus =
  | 'pending'
  | 'running'
  | 'paused'           // Waiting for approval
  | 'completed'
  | 'failed'
  | 'rolling_back'
  | 'rolled_back'
  | 'partially_failed'; // Rollback itself failed

export interface StepExecution {
  sequence: number;
  name: string;
  status: StepStatus;
  startedAt?: Date;
  completedAt?: Date;
  result?: ActionResult;
  error?: string;
  rollbackRef?: string;
  retryCount: number;
  dryRunResult?: DryRunResult;
}

export type StepStatus =
  | 'pending'
  | 'dry_run'
  | 'running'
  | 'completed'
  | 'failed'
  | 'skipped'
  | 'rolled_back';

export interface DryRunResult {
  canExecute: boolean;
  permissions: PermissionCheck[];
  estimatedDuration?: number;
  warnings: string[];
}

export interface PermissionCheck {
  resource: string;
  action: string;
  allowed: boolean;
  reason?: string;
}

export interface RollbackEntry {
  sequence: number;
  stepName: string;
  status: 'pending' | 'success' | 'failed';
  timestamp: Date;
  error?: string;
}

export interface ExecutionError {
  step: number;
  code: string;
  message: string;
  recoverable: boolean;
  suggestion?: string;
}
```

---

## 4. Core Engine Designs

### 4.1 Orchestrator (Main Engine)

```typescript
// @rot-balance/core/src/orchestrator.ts — Pseudocode Architecture

export class Orchestrator {
  private pluginRegistry: PluginRegistry;
  private aiEngine: AIEngineAdapter;
  private stateMachine: StateMachine;
  private rollbackEngine: RollbackEngine;
  private lockManager: LockManager;
  private sanitizer: MetadataSanitizer;
  private auditLogger: AuditLogger;

  async execute(workflow: WorkflowDefinition): Promise<ExecutionState> {
    // 1. Acquire execution lock
    await this.lockManager.acquire(workflow.id);

    // 2. Register signal handlers for graceful shutdown
    this.registerSignalHandlers();

    try {
      // 3. Initialize all required plugins
      await this.initializePlugins(workflow);

      // 4. Pre-flight DryRun (if enabled)
      if (workflow.constraints?.requireDryRun) {
        const dryRunResult = await this.dryRun(workflow);
        if (!dryRunResult.allClear) {
          throw new PreFlightError(dryRunResult);
        }
      }

      // 5. Interactive approval gate (if enabled)
      if (workflow.constraints?.requireApproval) {
        await this.requestApproval(workflow);
      }

      // 6. Execute steps sequentially with checkpointing
      for (const step of workflow.steps) {
        await this.executeStep(step, workflow);
      }

      // 7. Mark complete
      this.stateMachine.complete();
      return this.stateMachine.getState();

    } catch (error) {
      // 8. Trigger rollback on ANY failure
      return this.handleFailure(error);

    } finally {
      // 9. Always release lock and cleanup
      await this.cleanup(workflow);
    }
  }

  private async executeStep(
    step: StepDefinition,
    workflow: WorkflowDefinition
  ): Promise<void> {
    const plugin = this.pluginRegistry.get(step.plugin);

    // Resolve parameters (may involve AI generation)
    const params = await this.resolveParameters(step.parameters, workflow);

    // Sanitize before any AI interaction
    const sanitizedParams = this.sanitizer.redact(params);

    // Checkpoint: "about to execute step N"
    this.stateMachine.beginStep(step.sequence);
    await this.checkpoint();

    // Execute the actual action
    const result = await plugin.execute(step.action, params);

    if (!result.success) {
      throw new StepExecutionError(step, result);
    }

    // Register rollback function (LIFO stack)
    const undo = await plugin.rollback(step.action, params, result);
    this.rollbackEngine.push(step.sequence, step.name, undo);

    // Checkpoint: "step N completed"
    this.stateMachine.completeStep(step.sequence, result);
    await this.checkpoint();

    // Audit log (sanitized)
    this.auditLogger.log({
      step: step.sequence,
      action: step.action,
      plugin: step.plugin,
      status: 'completed',
      // NO secrets in audit log
    });
  }
}
```

### 4.2 State Machine

```typescript
// @rot-balance/core/src/state-machine.ts — Pseudocode

/**
 * State transitions:
 *
 *   pending → running → completed
 *                ↓
 *              failed → rolling_back → rolled_back
 *                                  ↓
 *                          partially_failed
 *
 *   running → paused → running (approval gate)
 */
export class StateMachine {
  private state: ExecutionState;
  private checkpointer: Checkpointer;

  transition(to: ExecutionStatus): void {
    const validTransitions: Record<ExecutionStatus, ExecutionStatus[]> = {
      'pending':          ['running'],
      'running':          ['completed', 'failed', 'paused'],
      'paused':           ['running', 'failed'],
      'failed':           ['rolling_back'],
      'rolling_back':     ['rolled_back', 'partially_failed'],
      'completed':        [],  // terminal
      'rolled_back':      [],  // terminal
      'partially_failed': [],  // terminal
    };

    if (!validTransitions[this.state.status]?.includes(to)) {
      throw new InvalidTransitionError(this.state.status, to);
    }

    this.state.status = to;
  }
}
```

### 4.3 Rollback Engine

```typescript
// @rot-balance/core/src/rollback.ts — Pseudocode

export class RollbackEngine {
  private stack: RollbackEntry[] = [];

  push(sequence: number, name: string, undo: UndoFunction): void {
    this.stack.push({ sequence, name, undo, status: 'pending' });
  }

  /**
   * Execute rollback in strict LIFO order.
   * CRITICAL: Never stop on individual undo failures.
   * Collect all errors and report at the end.
   */
  async execute(): Promise<RollbackReport> {
    const errors: RollbackError[] = [];

    // Walk backwards — LIFO
    for (let i = this.stack.length - 1; i >= 0; i--) {
      const entry = this.stack[i];
      try {
        await entry.undo();
        entry.status = 'success';
      } catch (error) {
        entry.status = 'failed';
        errors.push({
          sequence: entry.sequence,
          name: entry.name,
          error: error instanceof Error ? error.message : String(error),
        });
        // DO NOT throw — continue rolling back remaining steps
      }
    }

    return {
      totalSteps: this.stack.length,
      succeeded: this.stack.filter(e => e.status === 'success').length,
      failed: errors.length,
      errors,
      clean: errors.length === 0,
    };
  }
}
```

### 4.4 AI Engine with Fallback Chain

```typescript
// Pseudocode — AI engine selection with automatic fallback

export class AIEngineManager {
  private adapters: Map<string, AIEngineAdapter> = new Map();

  async generate<T>(config: AIConfig, params: GenerateParams): Promise<GenerateResult<T>> {
    const chain = this.buildFallbackChain(config);

    for (const engine of chain) {
      try {
        const adapter = this.adapters.get(engine.engine);
        if (!adapter) continue;

        const result = await adapter.generate<T>({
          ...params,
          model: engine.model,
          timeout: params.timeout ?? 30000,
        });

        return result;
      } catch (error) {
        // Log the failure, try next in chain
        console.warn(`AI engine ${engine.engine}/${engine.model} failed, trying fallback...`);
        continue;
      }
    }

    throw new AllEnginesFailedError(chain);
  }

  private buildFallbackChain(config: AIConfig): AIConfig[] {
    const chain: AIConfig[] = [config];
    let current = config;
    while (current.fallback) {
      chain.push(current.fallback);
      current = current.fallback;
    }
    return chain;
  }
}
```

---

## 5. Happy Path Flow (Detailed)

### Example: AWS IAM Key Rotation with GitHub Secrets Update

```
User runs: npx rot-balance apply --workflow key-rotation.yml

Step 1: ACQUIRE LOCK
  ✓ Create .rot-balance.lock with PID
  ✓ Register SIGINT/SIGTERM handlers
  ✓ Initialize state.json

Step 2: INITIALIZE PLUGINS
  ✓ Load @rot-balance/plugin-aws → validate AWS credentials
  ✓ Load @rot-balance/plugin-github → validate GitHub token
  ✓ Load @rot-balance/ai-anthropic → health check Claude API

Step 3: DISCOVER (if workflow includes discovery)
  ✓ AWS plugin scans IAM users → finds AKIAXXXXXXXX (90 days old)
  ✓ Sanitizer strips secret values → only key_id, age, status remain
  ✓ GitHub plugin maps consumers → core-backend repo uses AWS_ACCESS_KEY_ID

Step 4: AI PLANNING
  ✓ Sanitized metadata sent to Claude (ZERO secrets)
  ✓ Claude returns structured JSON plan via tool_use
  ✓ Schema validator checks: valid JSON, correct action enums, logical sequence
  ✓ Sequence check: CREATE before UPDATE before DEACTIVATE before DELETE ✓

Step 5: PRE-FLIGHT DRY RUN
  ✓ AWS: iam:CreateAccessKey permission → OK
  ✓ AWS: iam:UpdateAccessKey permission → OK
  ✓ AWS: iam:DeleteAccessKey permission → OK
  ✓ GitHub: repo secrets write permission → OK
  ✓ All permissions validated. Proceed.

Step 6: INTERACTIVE APPROVAL
  ✓ Display plan to user in formatted table
  ✓ User confirms: "yes, apply this plan"

Step 7: EXECUTE STEP 1 — CREATE_KEY
  ✓ Checkpoint: state.json → step 1 = "running"
  ✓ AWS SDK: CreateAccessKey(user: deploy-bot) → new key AKIA_NEW
  ✓ Register rollback: DeleteAccessKey(AKIA_NEW)
  ✓ Checkpoint: state.json → step 1 = "completed"

Step 8: EXECUTE STEP 2 — UPDATE_CONSUMER
  ✓ Checkpoint: state.json → step 2 = "running"
  ✓ GitHub SDK: UpdateRepoSecret(core-backend, AWS_ACCESS_KEY_ID, AKIA_NEW)
  ✓ GitHub SDK: UpdateRepoSecret(core-backend, AWS_SECRET_ACCESS_KEY, <new_secret>)
  ✓ Register rollback: UpdateRepoSecret(core-backend, AWS_ACCESS_KEY_ID, AKIA_OLD)
  ✓ Checkpoint: state.json → step 2 = "completed"

Step 9: EXECUTE STEP 3 — VALIDATE
  ✓ Optional: Trigger GitHub Actions test workflow to verify new key works
  ✓ Wait for workflow completion (timeout: 5 min)

Step 10: EXECUTE STEP 4 — DEACTIVATE_KEY
  ✓ Checkpoint: state.json → step 4 = "running"
  ✓ AWS SDK: UpdateAccessKey(AKIA_OLD, status: Inactive)
  ✓ Register rollback: UpdateAccessKey(AKIA_OLD, status: Active)
  ✓ Checkpoint: state.json → step 4 = "completed"

Step 11: EXECUTE STEP 5 — DELETE_KEY
  ✓ Checkpoint: state.json → step 5 = "running"
  ✓ AWS SDK: DeleteAccessKey(AKIA_OLD)
  ✓ Note: DELETE is irreversible — no rollback registered
  ✓ Checkpoint: state.json → step 5 = "completed"

Step 12: FINALIZE
  ✓ State: "completed"
  ✓ Audit log written (no secrets)
  ✓ Lock released
  ✓ Success message displayed
```

---

## 6. Sad Path Resilience Protocols (Comprehensive)

### SAD PATH 1: LLM Hallucination / Invalid Plan

```
TRIGGER:   AI engine returns malformed JSON, conversational text,
           or logically impossible step sequence

DETECTION: Schema validator catches invalid payload
           OR logical sequence check fails
           (e.g., DELETE before DEACTIVATE)

RESPONSE:
  1. Plan is REJECTED — zero execution happens
  2. Error displayed to user with specific validation failure
  3. Automatic retry with stricter prompt (add "respond ONLY with JSON")
  4. If retry fails: fallback to hardcoded deterministic template
  5. If no template exists for this workflow: abort with clear message

IMPACT:    Zero. No cloud state modified. No secrets exposed.

RECOVERY:  User can:
  a) Retry with different AI engine (--engine openai)
  b) Use template mode (--template)
  c) Provide a manual plan file (--plan-file custom.json)
```

### SAD PATH 2: Mid-Flight API Outage (Split-Brain)

```
TRIGGER:   New key created on AWS (step 1 ✓),
           but GitHub API returns 503 during consumer update (step 2 ✗)

DETECTION: HTTP error from GitHub SDK, timeout, or network partition

RESPONSE:
  1. Step 2 marked as FAILED in state.json
  2. Execution HALTS immediately — no further steps attempted
  3. State transitions: running → failed → rolling_back
  4. Rollback engine activates in LIFO order:
     - Undo step 2: N/A (consumer update didn't succeed, nothing to undo)
     - Undo step 1: AWS DeleteAccessKey(AKIA_NEW) → orphaned key removed
  5. State transitions: rolling_back → rolled_back
  6. Original AKIA_OLD remains active and functional

IMPACT:    Zero downtime. Production continues with original credentials.

RECOVERY:  User sees:
  "Rotation failed: GitHub API unavailable (HTTP 503).
   Rollback completed: new AWS key deleted.
   Original credentials remain active.
   Retry when GitHub is available: rot-balance apply --workflow key-rotation.yml"
```

### SAD PATH 3: Sudden Process Crash (Power Loss / Kill -9)

```
TRIGGER:   Host loses power, OOM killer, kill -9
           while execution is between step 2 and step 3

DETECTION: On next CLI invocation, lockfile exists + state.json
           shows incomplete execution

RESPONSE:
  1. CLI detects stale lock: .rot-balance.lock exists but PID is dead
  2. CLI reads state.json: finds run_id=XYZ, status="running", step 2="completed"
  3. User prompted:
     "Previous run XYZ was interrupted after step 2 (UPDATE_CONSUMER).
      Options:
      [1] Resume from step 3 (recommended if step 2 succeeded)
      [2] Rollback all completed steps
      [3] Show detailed state for manual inspection
      [4] Force clear lock and start fresh"
  4. If user chooses rollback: LIFO rollback from step 2 → step 1

IMPACT:    Lock file prevents concurrent corruption.
           State file enables recovery. User makes informed decision.

RECOVERY:  Guided wizard with full context about what succeeded and what didn't.
```

### SAD PATH 4: Permission Mismatch (Asymmetric Authorization)

```
TRIGGER:   User has iam:CreateAccessKey but lacks iam:DeleteAccessKey
           (common in restricted corporate environments)

DETECTION: Pre-flight DryRun catches permission gap BEFORE any changes

RESPONSE:
  1. DryRun evaluates ALL steps in the plan
  2. DryRun result:
     ✓ Step 1 (CREATE_KEY): iam:CreateAccessKey — ALLOWED
     ✓ Step 2 (UPDATE_CONSUMER): repo secrets write — ALLOWED
     ✗ Step 3 (DEACTIVATE_KEY): iam:UpdateAccessKey — DENIED
     ✗ Step 4 (DELETE_KEY): iam:DeleteAccessKey — DENIED
  3. Execution is BLOCKED before any state changes
  4. User sees specific IAM policy needed:
     "Missing permissions: iam:UpdateAccessKey, iam:DeleteAccessKey on user deploy-bot.
      Add this policy to your IAM user/role:
      { Effect: Allow, Action: [iam:UpdateAccessKey, iam:DeleteAccessKey], Resource: arn:aws:iam::*:user/deploy-bot }"

IMPACT:    Zero. Nothing executed. Clear remediation path.

RECOVERY:  User fixes IAM permissions and re-runs.
```

### SAD PATH 5: Concurrent Execution Attempt

```
TRIGGER:   Second instance of rot-balance started while first is running
           (e.g., duplicate CI/CD trigger, user opens second terminal)

DETECTION: File lock (flock/lockfile-create with PID check)

RESPONSE:
  1. Second instance attempts to acquire .rot-balance.lock
  2. Lock acquisition FAILS immediately (non-blocking check)
  3. Second instance reads lock file → finds PID of running instance
  4. Checks if PID is alive:
     - If alive: "Another rot-balance instance (PID 12345) is running. Aborting."
     - If dead: "Stale lock detected (PID 12345 is dead). Run 'rot-balance status' to inspect."

IMPACT:    Zero. No race conditions possible.

RECOVERY:  Wait for first instance, or resolve stale lock with status command.
```

### SAD PATH 6: AI Engine Completely Unavailable

```
TRIGGER:   All AI engines in the fallback chain are down
           (Claude 503, OpenAI 429 rate-limited, Ollama not running)

DETECTION: AllEnginesFailedError after exhausting fallback chain

RESPONSE:
  1. Each engine tried in order with timeout:
     - Anthropic Claude: timeout after 30s → FAILED
     - OpenAI GPT-4o: rate limited (429) → FAILED
     - Ollama local: connection refused → FAILED
  2. If workflow has a deterministic template: use it
  3. If no template: abort with diagnostic message
     "All AI engines unavailable:
      - Anthropic: Connection timeout (30s)
      - OpenAI: Rate limited (429, retry-after: 60s)
      - Ollama: Connection refused (is Ollama running? Try: ollama serve)
      
      Options:
      [1] Retry in 60 seconds (OpenAI rate limit resets)
      [2] Use deterministic template (--template)
      [3] Provide a manual plan file (--plan-file)"

IMPACT:    Zero execution. Clear diagnostics per engine.

RECOVERY:  Wait for rate limit, start Ollama, or use template mode.
```

### SAD PATH 7: Rollback Itself Fails (Worst Case)

```
TRIGGER:   During rollback, the undo operation for step 1 fails
           (e.g., AWS rate limit while trying to delete the orphaned key)

DETECTION: RollbackEngine catches individual undo errors but continues

RESPONSE:
  1. Rollback continues through ALL remaining undo operations (never stops)
  2. State transitions: rolling_back → partially_failed
  3. Detailed report generated:
     "PARTIAL ROLLBACK — Manual intervention required:
      ✓ Step 3 rolled back: old key reactivated
      ✓ Step 2 rolled back: GitHub secret restored to original
      ✗ Step 1 rollback FAILED: Could not delete new key AKIA_NEW
        Error: Rate exceeded (AWS throttle)
        
      MANUAL ACTION REQUIRED:
      Run: aws iam delete-access-key --user-name deploy-bot --access-key-id AKIA_NEW
      
      Or retry automatic rollback: rot-balance rollback --run-id XYZ"
  4. State and all details persisted to state.json for retry

IMPACT:    Orphaned credential exists but is known and tracked.
           Production remains on original credentials.

RECOVERY:  Manual CLI command provided, or automatic retry.
```

### SAD PATH 8: Secret Accidentally Included in AI Payload

```
TRIGGER:   A bug in a plugin returns unsanitized data containing a secret value

DETECTION: Multi-layer defense:
  Layer 1: Plugin MUST return SanitizedResource (no secret fields in type)
  Layer 2: MetadataSanitizer scans for patterns before AI call:
    - AWS secret key pattern: [A-Za-z0-9/+=]{40}
    - GitHub token pattern: gh[ps]_[A-Za-z0-9]{36,}
    - Generic high-entropy string detection
  Layer 3: If pattern detected, ABORT immediately

RESPONSE:
  1. Sanitizer detects secret pattern in outgoing AI payload
  2. Execution HALTED — payload is NOT sent to AI engine
  3. Security alert:
     "SECURITY ALERT: Potential secret detected in AI payload.
      Field: resources[2].metadata.connection_string
      Pattern: High-entropy string (possible credential)
      
      The payload was NOT sent to any AI engine.
      Please report this as a security bug:
      https://github.com/arbade/rot-balance/security/advisories"
  4. Audit log records the incident (with field path, NOT the secret)

IMPACT:    Zero secret exposure. Caught before transmission.

RECOVERY:  Fix the plugin, report the bug.
```

### SAD PATH 9: SIGINT/SIGTERM During Execution (Ctrl+C)

```
TRIGGER:   User presses Ctrl+C while step 2 is mid-flight

DETECTION: Signal handler registered at startup

RESPONSE:
  1. SIGINT caught by signal handler
  2. Current in-flight HTTP request is ALLOWED TO COMPLETE (with 10s grace)
     - This prevents half-written state on the remote API
  3. After current request completes (or grace period expires):
     - If request succeeded: checkpoint the result, THEN rollback
     - If request failed/timed out: rollback without checkpointing step
  4. Rollback executes in LIFO order
  5. Lock released
  6. Exit with code 130 (standard SIGINT exit)

IMPACT:    Graceful — no orphaned state on remote APIs.

NOTE:      Second Ctrl+C within 3 seconds forces immediate exit with warning:
           "Force quit — state may be inconsistent. Run 'rot-balance status' to inspect."
```

### SAD PATH 10: Plugin Not Found / Version Mismatch

```
TRIGGER:   Workflow references @rot-balance/plugin-azure but it's not installed

DETECTION: Plugin registry lookup fails during initialization

RESPONSE:
  1. PluginRegistry.get("azure") → PluginNotFoundError
  2. Execution is BLOCKED before any state changes
  3. Helpful message:
     "Plugin 'azure' not found. Install it:
      npm install @rot-balance/plugin-azure
      
      Available plugins:
      ✓ @rot-balance/plugin-github (installed, v1.2.0)
      ✓ @rot-balance/plugin-aws (installed, v1.1.0)
      ✗ @rot-balance/plugin-azure (not installed)
      ✗ @rot-balance/plugin-slack (not installed)"

IMPACT:    Zero. Caught before execution.

RECOVERY:  npm install the missing plugin and re-run.
```

---

## 7. Security Architecture

### 7.1 Zero-Knowledge Principle

```
┌─────────────────────────────────────┐
│         LOCAL MACHINE ONLY          │
│                                     │
│  ┌───────────┐    ┌──────────────┐  │
│  │ OS Keychain│    │ Environment  │  │
│  │ (secrets)  │    │ Variables    │  │
│  └─────┬──────┘    └──────┬───────┘  │
│        │                  │          │
│        └────────┬─────────┘          │
│                 │                    │
│        ┌────────▼─────────┐          │
│        │  Secret Vault    │          │
│        │  (in-memory only)│          │
│        └────────┬─────────┘          │
│                 │                    │
│    ┌────────────▼────────────────┐   │
│    │     Metadata Sanitizer      │   │
│    │  ┌──────────────────────┐   │   │
│    │  │ INPUT:               │   │   │
│    │  │ key_id: AKIAXXXX     │   │   │
│    │  │ secret: wJalrX...    │   │   │
│    │  │ status: Active       │   │   │
│    │  │                      │   │   │
│    │  │ OUTPUT (to AI):      │   │   │
│    │  │ key_id: AKIAXXXX     │   │   │
│    │  │ secret: [REDACTED]   │ ──────── BLOCKED
│    │  │ status: Active       │   │   │
│    │  └──────────────────────┘   │   │
│    └────────────┬────────────────┘   │
│                 │                    │
│        Only sanitized metadata       │
│        leaves this boundary          │
└─────────────────┬───────────────────┘
                  │
                  ▼
         ┌────────────────┐
         │   AI Engine    │
         │ (Claude/GPT/   │
         │  Ollama)       │
         │                │
         │ Sees ONLY:     │
         │ - key_id       │
         │ - age_days     │
         │ - status       │
         │ - consumer map │
         │                │
         │ NEVER sees:    │
         │ - secret keys  │
         │ - tokens       │
         │ - passwords    │
         └────────────────┘
```

### 7.2 Secret Handling Rules

| Rule | Enforcement |
|------|------------|
| Secrets never serialized to disk in plaintext | Vault uses OS keychain (macOS Keychain, Linux libsecret, Windows Credential Manager) or AES-256-GCM encrypted file |
| Secrets never logged | Audit logger has no access to Vault; sanitizer runs before any I/O |
| Secrets never sent to AI engines | MetadataSanitizer is mandatory middleware; cannot be bypassed |
| Secrets zeroed from memory after use | Buffer.fill(0) on sensitive strings after cloud API calls complete |
| Secret patterns detected proactively | Regex + entropy analysis on all outgoing payloads |
| State file contains no secrets | state.json stores only action results, not credential values |

---

## 8. Usage Examples

### 8.1 SDK Usage (Programmatic)

```typescript
import { Orchestrator, WorkflowBuilder } from '@rot-balance/core';
import { AnthropicAdapter } from '@rot-balance/ai-anthropic';
import { AWSPlugin } from '@rot-balance/plugin-aws';
import { GitHubPlugin } from '@rot-balance/plugin-github';

const orchestrator = new Orchestrator();

// Register AI engines (with fallback chain)
orchestrator.useAI(new AnthropicAdapter({ apiKey: process.env.ANTHROPIC_API_KEY }));

// Register plugins
orchestrator.usePlugin(new AWSPlugin({ region: 'us-east-1' }));
orchestrator.usePlugin(new GitHubPlugin({ token: process.env.GITHUB_TOKEN }));

// Define workflow
const workflow = new WorkflowBuilder('key-rotation')
  .agent({
    name: 'SecurityRotator',
    role: 'Senior DevSecOps engineer specializing in credential rotation',
    expertise: ['AWS IAM', 'GitHub Actions'],
  })
  .ai({ engine: 'anthropic', model: 'claude-sonnet-4-20250514' })
  .step(1, 'aws', 'create-access-key', { user: 'deploy-bot' })
  .step(2, 'github', 'update-secret', {
    repo: 'core-backend',
    secret: 'AWS_ACCESS_KEY_ID',
    value: { type: 'reference', step: 1, path: 'data.accessKeyId' },
  })
  .step(3, 'aws', 'deactivate-access-key', {
    keyId: { type: 'reference', step: 1, path: 'data.oldKeyId' },
  })
  .onError('rollback')
  .requireDryRun()
  .build();

// Execute with full transactional safety
const result = await orchestrator.execute(workflow);
console.log(result.status); // 'completed' | 'rolled_back' | 'partially_failed'
```

### 8.2 CLI Usage

```bash
# Install globally
npm install -g rot-balance

# Initialize (interactive wizard)
rot-balance init

# Discover credentials
rot-balance discover --providers aws --output inventory.json

# Generate AI-driven plan
rot-balance plan --inventory inventory.json --engine anthropic

# Review the plan
rot-balance plan show

# Execute with dry-run first
rot-balance apply --dry-run
rot-balance apply --approve

# Check status of interrupted run
rot-balance status

# Manual rollback
rot-balance rollback --run-id abc123
```

### 8.3 Workflow YAML Definition

```yaml
# workflows/key-rotation.yml
id: key-rotation
name: AWS Key Rotation with GitHub Update
version: "1.0"

agent:
  name: SecurityRotator
  role: Senior DevSecOps engineer
  expertise:
    - AWS IAM key management
    - GitHub Secrets API
    - Zero-downtime credential rotation

ai:
  engine: anthropic
  model: claude-sonnet-4-20250514
  fallback:
    engine: openai
    model: gpt-4o
    fallback:
      engine: ollama
      model: llama3

steps:
  - sequence: 1
    name: Create new AWS access key
    plugin: aws
    action: create-access-key
    parameters:
      user: deploy-bot

  - sequence: 2
    name: Update GitHub repository secret
    plugin: github
    action: update-secret
    parameters:
      repo: core-backend
      secret: AWS_ACCESS_KEY_ID
      value:
        type: reference
        step: 1
        path: data.accessKeyId
    dependsOn: [1]

  - sequence: 3
    name: Deactivate old AWS key
    plugin: aws
    action: deactivate-access-key
    parameters:
      keyId:
        type: reference
        step: 1
        path: data.oldKeyId
    dependsOn: [2]

  - sequence: 4
    name: Delete old AWS key
    plugin: aws
    action: delete-access-key
    parameters:
      keyId:
        type: reference
        step: 1
        path: data.oldKeyId
    dependsOn: [3]

constraints:
  requireDryRun: true
  requireApproval: true
  maxDuration: 300000  # 5 minutes

onError: rollback
```

---

## 9. Technology Stack

| Layer | Technology | Rationale |
|-------|-----------|-----------|
| Language | TypeScript 5.x | Target audience, npm distribution, type safety |
| Runtime | Node.js 20+ LTS | Stable, long-term support, native ESM |
| Monorepo | Turborepo + pnpm workspaces | Fast builds, efficient disk usage, industry standard |
| CLI Framework | yargs | Mature, TypeScript support, subcommand patterns |
| Interactive UI | @inquirer/prompts | Modern, TypeScript-first, composable prompts |
| HTTP Client | undici (Node built-in) | Zero dependencies, fastest HTTP client for Node |
| Schema Validation | zod | TypeScript-native, runtime validation, JSON Schema export |
| Keychain | keytar | Cross-platform OS keychain (macOS/Linux/Windows) |
| File Lock | proper-lockfile | Cross-platform, stale lock detection, retry support |
| Testing | vitest | Fast, ESM-native, TypeScript support |
| Build | tsup | Fast bundling, ESM + CJS dual output |
| Versioning | changesets | Monorepo versioning, changelog generation |
| Linting | biome | Fast, replaces eslint+prettier, zero config |
| CI/CD | GitHub Actions | Free for open source, matrix builds |
