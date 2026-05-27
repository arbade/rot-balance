import type { WorkflowDefinition, StepDefinition } from "../types/workflow.js";
import type { Plugin } from "../types/plugin.js";

export interface ExecutionPolicy {
  maxSteps: number;
  maxDurationMs: number;
  allowedPlugins: string[];
  allowedActions: Record<string, string[]>; // plugin -> allowed actions
  allowedEnvVars: string[];
  allowAIParameterGeneration: boolean;
  requireApproval: boolean;
  requireDryRun: boolean;
}

export const DEFAULT_POLICY: ExecutionPolicy = {
  maxSteps: 20,
  maxDurationMs: 300_000, // 5 minutes
  allowedPlugins: [],
  allowedActions: {},
  allowedEnvVars: [],
  allowAIParameterGeneration: false,
  requireApproval: true,
  requireDryRun: true,
};

export class PolicyViolationError extends Error {
  constructor(
    public readonly violation: string,
    public readonly details: string,
  ) {
    super(`Policy violation: ${violation} — ${details}`);
    this.name = "PolicyViolationError";
  }
}

export function validateWorkflowAgainstPolicy(
  workflow: WorkflowDefinition,
  policy: ExecutionPolicy,
  registeredPlugins: Map<string, Plugin>,
): void {
  // 1. Max steps enforcement
  if (workflow.steps.length > policy.maxSteps) {
    throw new PolicyViolationError(
      "MAX_STEPS_EXCEEDED",
      `Workflow has ${workflow.steps.length} steps, policy allows maximum ${policy.maxSteps}`,
    );
  }

  // 2. Max duration enforcement
  if (workflow.constraints?.maxDuration && workflow.constraints.maxDuration > policy.maxDurationMs) {
    throw new PolicyViolationError(
      "MAX_DURATION_EXCEEDED",
      `Workflow duration ${workflow.constraints.maxDuration}ms exceeds policy limit ${policy.maxDurationMs}ms`,
    );
  }

  for (const step of workflow.steps) {
    // 3. Plugin allowlist
    if (policy.allowedPlugins.length > 0 && !policy.allowedPlugins.includes(step.plugin)) {
      throw new PolicyViolationError(
        "PLUGIN_NOT_ALLOWED",
        `Plugin '${step.plugin}' is not in the allowed list: [${policy.allowedPlugins.join(", ")}]`,
      );
    }

    // 4. Action allowlist — action MUST be declared in plugin.actions
    const plugin = registeredPlugins.get(step.plugin);
    if (plugin) {
      validateActionExists(step, plugin);
    }

    // 5. Per-plugin action allowlist from policy
    if (policy.allowedActions[step.plugin]) {
      const allowed = policy.allowedActions[step.plugin];
      if (!allowed.includes(step.action)) {
        throw new PolicyViolationError(
          "ACTION_NOT_ALLOWED",
          `Action '${step.action}' on plugin '${step.plugin}' is not in allowed list: [${allowed.join(", ")}]`,
        );
      }
    }

    // 6. Env variable allowlist
    validateParameterEnvAccess(step, policy.allowedEnvVars);

    // 7. AI parameter generation check
    if (!policy.allowAIParameterGeneration) {
      validateNoAIParameters(step);
    }

    // 8. Prototype pollution prevention in parameter references
    validateParameterPaths(step);
  }

  // 9. Sequence integrity — steps must be 1..N with no gaps
  validateSequenceIntegrity(workflow.steps);

  // 10. Dependency graph — no circular dependencies
  validateDependencyGraph(workflow.steps);
}

function validateActionExists(step: StepDefinition, plugin: Plugin): void {
  const declaredActions = Object.keys(plugin.actions);
  if (!declaredActions.includes(step.action)) {
    throw new PolicyViolationError(
      "UNDECLARED_ACTION",
      `Action '${step.action}' is not declared by plugin '${plugin.name}'. Declared actions: [${declaredActions.join(", ")}]`,
    );
  }
}

function validateParameterEnvAccess(step: StepDefinition, allowedVars: string[]): void {
  for (const [key, value] of Object.entries(step.parameters)) {
    if (isParameterRef(value) && value.type === "env") {
      const varName = value.variable as string;
      if (allowedVars.length > 0 && !allowedVars.includes(varName)) {
        throw new PolicyViolationError(
          "ENV_VAR_NOT_ALLOWED",
          `Step ${step.sequence} parameter '${key}' reads env var '${varName}' which is not in the allowed list: [${allowedVars.join(", ")}]`,
        );
      }
    }
  }
}

function validateNoAIParameters(step: StepDefinition): void {
  for (const [key, value] of Object.entries(step.parameters)) {
    if (isParameterRef(value) && value.type === "ai") {
      throw new PolicyViolationError(
        "AI_PARAMETER_NOT_ALLOWED",
        `Step ${step.sequence} parameter '${key}' uses AI-generated value, but policy forbids AI parameter generation`,
      );
    }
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

function validateParameterPaths(step: StepDefinition): void {
  for (const [key, value] of Object.entries(step.parameters)) {
    if (isParameterRef(value) && value.type === "reference") {
      const path = value.path as string;
      const segments = path.split(".");
      for (const segment of segments) {
        if (FORBIDDEN_PATH_SEGMENTS.has(segment)) {
          throw new PolicyViolationError(
            "PATH_TRAVERSAL_BLOCKED",
            `Step ${step.sequence} parameter '${key}' contains forbidden path segment '${segment}' in reference path '${path}'`,
          );
        }
      }
    }
  }
}

function validateSequenceIntegrity(steps: StepDefinition[]): void {
  const sequences = steps.map((s) => s.sequence).sort((a, b) => a - b);
  for (let i = 0; i < sequences.length; i++) {
    if (sequences[i] !== i + 1) {
      throw new PolicyViolationError(
        "SEQUENCE_INTEGRITY",
        `Step sequences must be contiguous 1..N. Found gap or duplicate at position ${i + 1} (got ${sequences[i]})`,
      );
    }
  }
}

function validateDependencyGraph(steps: StepDefinition[]): void {
  const sequences = new Set(steps.map((s) => s.sequence));

  for (const step of steps) {
    if (!step.dependsOn) continue;

    for (const dep of step.dependsOn) {
      // Dependency must reference an existing step
      if (!sequences.has(dep)) {
        throw new PolicyViolationError(
          "INVALID_DEPENDENCY",
          `Step ${step.sequence} depends on step ${dep} which does not exist`,
        );
      }
      // No self-dependency
      if (dep === step.sequence) {
        throw new PolicyViolationError(
          "CIRCULAR_DEPENDENCY",
          `Step ${step.sequence} depends on itself`,
        );
      }
      // No forward dependency (dependency must be earlier step)
      if (dep >= step.sequence) {
        throw new PolicyViolationError(
          "FORWARD_DEPENDENCY",
          `Step ${step.sequence} depends on later step ${dep}. Dependencies must reference earlier steps only.`,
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
