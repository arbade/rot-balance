import type { AIEngineAdapter, GenerateParams } from "./types/ai-engine.js";
import type { Plugin, ActionResult, UndoFunction, SanitizedResource } from "./types/plugin.js";
import type { WorkflowDefinition, StepDefinition, AIConfig } from "./types/workflow.js";
import type { ExecutionState } from "./types/execution.js";
import type { ExecutionPolicy } from "./security/policy.js";
import { StateMachine } from "./state-machine.js";
import { RollbackEngine } from "./rollback.js";
import { LockManager } from "./lock-manager.js";
import { Checkpointer } from "./checkpoint.js";
import { assertNoSecrets } from "./security/sanitizer.js";
import { scrubSecrets } from "./security/secret-box.js";
import { validateWorkflowAgainstPolicy, DEFAULT_POLICY, PolicyViolationError } from "./security/policy.js";
import { validateAIOutput } from "./security/ai-output-guard.js";
import { onShutdown, setup as setupSignals } from "./signal-handler.js";

export class PluginNotFoundError extends Error {
  constructor(name: string, available: string[]) {
    const list = available.length
      ? `Available: ${available.join(", ")}`
      : "No plugins registered";
    super(`Plugin '${name}' not found. ${list}`);
    this.name = "PluginNotFoundError";
  }
}

export class StepExecutionError extends Error {
  constructor(
    public readonly step: StepDefinition,
    public readonly result: ActionResult,
  ) {
    super(`Step ${step.sequence} (${step.name}) failed: ${JSON.stringify(scrubSecrets(result.data))}`);
    this.name = "StepExecutionError";
  }
}

export class ActionNotDeclaredError extends Error {
  constructor(pluginName: string, action: string, declared: string[]) {
    super(
      `Action '${action}' is not declared by plugin '${pluginName}'. ` +
      `Declared actions: [${declared.join(", ")}]. ` +
      `Agents can ONLY execute declared actions.`,
    );
    this.name = "ActionNotDeclaredError";
  }
}

const FORBIDDEN_PATH_SEGMENTS = new Set([
  "__proto__",
  "constructor",
  "prototype",
  "__defineGetter__",
  "__defineSetter__",
  "__lookupGetter__",
  "__lookupSetter__",
]);

const MAX_FALLBACK_CHAIN_DEPTH = 10;

export type FailureDirective = "rollback" | "ignore" | "abort";

export interface ExecuteOptions {
  onStepStart?: (step: StepDefinition, index: number, total: number) => void;
  onStepComplete?: (step: StepDefinition, result: ActionResult) => void;
  onStepFailed?: (step: StepDefinition, error: Error) => Promise<FailureDirective | void> | FailureDirective | void;
  onRollbackStart?: () => void;
  onRollbackComplete?: (clean: boolean) => void;
}

export class Orchestrator {
  private plugins = new Map<string, Plugin>();
  private aiEngines = new Map<string, AIEngineAdapter>();
  private lockManager = new LockManager();
  private checkpointer = new Checkpointer();
  private policy: ExecutionPolicy;

  constructor(policy?: Partial<ExecutionPolicy>) {
    this.policy = { ...DEFAULT_POLICY, ...policy };
  }

  usePlugin(plugin: Plugin): this {
    validatePluginInterface(plugin);
    this.plugins.set(plugin.name, plugin);
    return this;
  }

  useAI(adapter: AIEngineAdapter): this {
    this.aiEngines.set(adapter.name, adapter);
    return this;
  }

  setPolicy(policy: Partial<ExecutionPolicy>): this {
    this.policy = { ...this.policy, ...policy };
    return this;
  }

  async execute(
    workflow: WorkflowDefinition,
    options?: ExecuteOptions,
  ): Promise<ExecutionState> {
    // GATE 1: Validate workflow against execution policy BEFORE anything runs
    validateWorkflowAgainstPolicy(workflow, this.policy, this.plugins);

    setupSignals();
    const sm = new StateMachine(workflow.id);
    const rollback = new RollbackEngine();

    this.lockManager.acquire();

    onShutdown(async () => {
      await rollback.execute();
      this.lockManager.release();
    });

    try {
      sm.transition("running");

      // GATE 2: Verify all referenced plugins exist
      for (const step of workflow.steps) {
        if (!this.plugins.has(step.plugin)) {
          throw new PluginNotFoundError(
            step.plugin,
            Array.from(this.plugins.keys()),
          );
        }
      }

      const stepResults = new Map<number, ActionResult>();

      const totalSteps = workflow.steps.length;

      for (let i = 0; i < totalSteps; i++) {
        const step = workflow.steps[i];
        const plugin = this.plugins.get(step.plugin)!;

        // GATE 3: Action MUST be declared in plugin.actions
        const declaredActions = Object.keys(plugin.actions);
        if (!declaredActions.includes(step.action)) {
          throw new ActionNotDeclaredError(plugin.name, step.action, declaredActions);
        }

        options?.onStepStart?.(step, i, totalSteps);

        sm.beginStep(step.sequence, step.name);
        this.checkpointer.save(sm.getState());

        const resolvedParams = this.resolveParams(step.parameters, stepResults);

        // GATE 4: Validate resolved params against plugin's input schema
        const actionDef = plugin.actions[step.action];
        if (actionDef.inputSchema && Object.keys(actionDef.inputSchema).length > 0) {
          validateParamsAgainstSchema(step, resolvedParams, actionDef.inputSchema);
        }

        try {
          const result = await plugin.execute(step.action, resolvedParams);

          if (!result.success) {
            throw new StepExecutionError(step, result);
          }

          if (actionDef.reversible !== false) {
            const undo = await plugin.rollback(step.action, resolvedParams, result);
            rollback.push(step.sequence, step.name, undo);
          }

          stepResults.set(step.sequence, result);
          sm.completeStep(step.sequence, result);
          this.checkpointer.save(sm.getState());

          options?.onStepComplete?.(step, result);
        } catch (err) {
          const error = err instanceof Error ? err : new Error(String(err));
          const message = error.message;
          sm.failStep(step.sequence, message);
          this.checkpointer.save(sm.getState());

          let directive: FailureDirective = "rollback";
          if (options?.onStepFailed) {
            const res = await options.onStepFailed(step, error);
            if (res === "ignore" || res === "abort") {
              directive = res;
            }
          }

          if (directive === "ignore") {
             // Swallow error and continue
             stepResults.set(step.sequence, { success: false, data: { error: message } });
             continue;
          } else if (directive === "abort") {
             // Halt execution, do not rollback
             sm.transition("failed");
             this.checkpointer.save(sm.getState());
             return sm.getState();
          }

          throw err; // Trigger rollback
        }
      }

      sm.transition("completed");
      this.checkpointer.save(sm.getState());
      return sm.getState();
    } catch (err) {
      try {
        sm.transition("failed");
        sm.transition("rolling_back");
        this.checkpointer.save(sm.getState());

        options?.onRollbackStart?.();

        const report = await rollback.execute();

        if (report.clean) {
          sm.transition("rolled_back");
        } else {
          sm.transition("partially_failed");
        }

        options?.onRollbackComplete?.(report.clean);

        this.checkpointer.save(sm.getState());
      } catch {
        // State machine may already be in a terminal state
      }

      return sm.getState();
    } finally {
      this.lockManager.release();
    }
  }

  async generatePlan<T>(
    config: AIConfig,
    params: GenerateParams<T>,
  ): Promise<T> {
    // GATE: No secrets in AI payload
    assertNoSecrets(
      params as unknown as Record<string, unknown>,
      "AI plan generation payload",
    );

    const chain = this.buildFallbackChain(config);
    const errors: Error[] = [];

    for (const engineConfig of chain) {
      const adapter = this.aiEngines.get(engineConfig.engine);
      if (!adapter) {
        errors.push(new Error(`Adapter for engine '${engineConfig.engine}' not found.`));
        continue;
      }

      try {
        const result = await adapter.generate<T>({
          ...params,
          model: engineConfig.model,
        });

        // GATE: Validate AI output against policy and get the parsed object
        const validated = validateAIOutput(result.content, this.policy);

        // We can safely cast validated back to T because we know it represents the parsed AI plan structure.
        return validated as unknown as T;
      } catch (err) {
        if (err instanceof PolicyViolationError) {
          throw err; // Policy violations are not retryable
        }
        errors.push(err instanceof Error ? err : new Error(String(err)));
        continue;
      }
    }

    const errorMessages = errors.map((e, i) => `[Attempt ${i + 1}]: ${e.message}`).join("\n  ");
    throw new Error(
      `All AI engines failed.\nTried: ${chain.map((c) => c.engine).join(" → ")}\nErrors:\n  ${errorMessages}`
    );
  }

  async chat(
    config: AIConfig,
    params: Omit<GenerateParams, "schema">,
  ): Promise<string> {
    const chain = this.buildFallbackChain(config);
    const errors: Error[] = [];

    for (const engineConfig of chain) {
      const adapter = this.aiEngines.get(engineConfig.engine);
      if (!adapter) continue;

      try {
        const result = await adapter.generate({
          ...params,
          model: engineConfig.model,
        });
        return result.content as string;
      } catch (err) {
        errors.push(err instanceof Error ? err : new Error(String(err)));
        continue;
      }
    }

    throw new Error(`Chat generation failed: ${errors.map(e => e.message).join(", ")}`);
  }

  getPlugin(name: string): Plugin {
    const plugin = this.plugins.get(name);
    if (!plugin) {
      throw new PluginNotFoundError(name, Array.from(this.plugins.keys()));
    }
    return plugin;
  }

  async getInventory(): Promise<SanitizedResource[]> {
    const allResources: SanitizedResource[] = [];
    for (const [, plugin] of this.plugins) {
      if (plugin.discover) {
        try {
          const result = await plugin.discover({});
          allResources.push(...result.resources);
        } catch {
          // Ignore failures in discovery context gathering
        }
      }
    }
    return allResources;
  }

  private resolveParams(
    params: Record<string, unknown>,
    stepResults: Map<number, ActionResult>,
  ): Record<string, unknown> {
    const resolved: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(params)) {
      if (isParameterRef(value)) {
        switch (value.type) {
          case "reference": {
            const refStep = value.step as number;
            const refPath = value.path as string;

            // GUARD: Block prototype pollution via path traversal
            validatePathSafety(refPath, key);

            const result = stepResults.get(refStep);
            if (!result) {
              throw new Error(
                `Step ${refStep} result not found for parameter '${key}'`,
              );
            }
            resolved[key] = getNestedValue(result, refPath);
            break;
          }
          case "env": {
            const varName = value.variable as string;

            // GUARD: Env var allowlist
            if (
              this.policy.allowedEnvVars.length > 0 &&
              !this.policy.allowedEnvVars.includes(varName)
            ) {
              throw new PolicyViolationError(
                "ENV_VAR_NOT_ALLOWED",
                `Environment variable '${varName}' is not in the allowed list`,
              );
            }

            resolved[key] = process.env[varName];
            break;
          }
          case "literal":
            resolved[key] = (value as { type: string; value: unknown }).value;
            break;
          case "ai":
            // AI parameter generation is blocked unless explicitly allowed by policy
            if (!this.policy.allowAIParameterGeneration) {
              throw new PolicyViolationError(
                "AI_PARAMETER_NOT_ALLOWED",
                `Parameter '${key}' uses AI-generated value, but policy forbids this`,
              );
            }
            resolved[key] = value;
            break;
          default:
            resolved[key] = value;
        }
      } else {
        resolved[key] = value;
      }
    }

    return resolved;
  }

  private buildFallbackChain(config: AIConfig): AIConfig[] {
    const chain: AIConfig[] = [config];
    let current = config;
    const seen = new Set<string>();
    seen.add(current.engine);

    while (current.fallback) {
      // GUARD: Circular fallback detection
      if (seen.has(current.fallback.engine)) {
        break;
      }
      // GUARD: Max chain depth
      if (chain.length >= MAX_FALLBACK_CHAIN_DEPTH) {
        break;
      }
      seen.add(current.fallback.engine);
      chain.push(current.fallback);
      current = current.fallback;
    }

    return chain;
  }
}

function validatePluginInterface(plugin: Plugin): void {
  if (!plugin.name || typeof plugin.name !== "string") {
    throw new Error("Plugin must have a non-empty 'name' string");
  }
  if (!plugin.version || typeof plugin.version !== "string") {
    throw new Error(`Plugin '${plugin.name}' must have a non-empty 'version' string`);
  }
  if (!plugin.actions || typeof plugin.actions !== "object") {
    throw new Error(`Plugin '${plugin.name}' must have an 'actions' object`);
  }
  if (typeof plugin.execute !== "function") {
    throw new Error(`Plugin '${plugin.name}' must implement 'execute()' method`);
  }
  if (typeof plugin.rollback !== "function") {
    throw new Error(`Plugin '${plugin.name}' must implement 'rollback()' method`);
  }
}

function validatePathSafety(path: string, paramName: string): void {
  const segments = path.split(".");
  for (const segment of segments) {
    if (FORBIDDEN_PATH_SEGMENTS.has(segment)) {
      throw new PolicyViolationError(
        "PATH_TRAVERSAL_BLOCKED",
        `Parameter '${paramName}' contains forbidden path segment '${segment}' in reference path '${path}'`,
      );
    }
  }
}

function validateParamsAgainstSchema(
  step: StepDefinition,
  params: Record<string, unknown>,
  schema: Record<string, unknown>,
): void {
  if (schema.required && Array.isArray(schema.required)) {
    for (const field of schema.required as string[]) {
      if (!(field in params) || params[field] === undefined) {
        throw new PolicyViolationError(
          "MISSING_REQUIRED_PARAMETER",
          `Step ${step.sequence} (${step.name}): missing required parameter '${field}'`,
        );
      }
    }
  }
}

function isParameterRef(
  value: unknown,
): value is { type: string; [key: string]: unknown } {
  return (
    typeof value === "object" &&
    value !== null &&
    "type" in value &&
    typeof (value as Record<string, unknown>).type === "string"
  );
}

function getNestedValue(obj: unknown, path: string): unknown {
  const parts = path.split(".");
  let current = obj;
  for (const part of parts) {
    if (current === null || current === undefined) return undefined;
    // Double-check even at runtime
    if (FORBIDDEN_PATH_SEGMENTS.has(part)) return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}
