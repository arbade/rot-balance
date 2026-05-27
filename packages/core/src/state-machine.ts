import type { ExecutionState, ExecutionStatus, StepExecution } from "./types/execution.js";
import type { ActionResult } from "./types/plugin.js";
import { randomUUID } from "node:crypto";
import { scrubSecrets } from "./security/secret-box.js";
import { sanitizeString } from "./security/sanitizer.js";

const VALID_TRANSITIONS: Record<ExecutionStatus, ExecutionStatus[]> = {
  pending: ["running"],
  running: ["completed", "failed", "paused"],
  paused: ["running", "failed"],
  failed: ["rolling_back"],
  rolling_back: ["rolled_back", "partially_failed"],
  completed: [],
  rolled_back: [],
  partially_failed: [],
};

export class InvalidTransitionError extends Error {
  constructor(from: ExecutionStatus, to: ExecutionStatus) {
    super(`Invalid state transition: ${from} → ${to}`);
    this.name = "InvalidTransitionError";
  }
}

export class StateMachine {
  private state: ExecutionState;

  constructor(workflowId: string) {
    this.state = {
      workflowId,
      runId: randomUUID(),
      status: "pending",
      startedAt: new Date().toISOString(),
      steps: [],
    };
  }

  transition(to: ExecutionStatus): void {
    const allowed = VALID_TRANSITIONS[this.state.status];
    if (!allowed?.includes(to)) {
      throw new InvalidTransitionError(this.state.status, to);
    }
    this.state.status = to;
    if (to === "completed" || to === "rolled_back" || to === "partially_failed") {
      this.state.completedAt = new Date().toISOString();
    }
  }

  beginStep(sequence: number, name: string): void {
    const step: StepExecution = {
      sequence,
      name,
      status: "running",
      startedAt: new Date().toISOString(),
      retryCount: 0,
    };
    this.state.steps.push(step);
  }

  completeStep(sequence: number, result: ActionResult): void {
    const step = this.findStep(sequence);
    step.status = "completed";
    step.completedAt = new Date().toISOString();
    step.result = {
      success: result.success,
      data: scrubSecrets(result.data) as Record<string, unknown>,
    };
  }

  failStep(sequence: number, error: string): void {
    const step = this.findStep(sequence);
    step.status = "failed";
    step.completedAt = new Date().toISOString();
    step.error = sanitizeString(scrubSecrets(error) as string);
  }

  getState(): ExecutionState {
    return structuredClone(this.state);
  }

  getStatus(): ExecutionStatus {
    return this.state.status;
  }

  private findStep(sequence: number): StepExecution {
    const step = this.state.steps.find((s) => s.sequence === sequence);
    if (!step) {
      throw new Error(`Step ${sequence} not found in execution state`);
    }
    return step;
  }
}
