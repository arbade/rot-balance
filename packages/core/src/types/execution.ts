import type { ActionResult } from "./plugin.js";

export type ExecutionStatus =
  | "pending"
  | "running"
  | "paused"
  | "completed"
  | "failed"
  | "rolling_back"
  | "rolled_back"
  | "partially_failed";

export type StepStatus =
  | "pending"
  | "dry_run"
  | "running"
  | "completed"
  | "failed"
  | "skipped"
  | "rolled_back";

export interface ExecutionState {
  workflowId: string;
  runId: string;
  status: ExecutionStatus;
  startedAt: string;
  completedAt?: string;
  steps: StepExecution[];
  rollbackLog?: RollbackLogEntry[];
  error?: ExecutionError;
}

export interface StepExecution {
  sequence: number;
  name: string;
  status: StepStatus;
  startedAt?: string;
  completedAt?: string;
  result?: ActionResult;
  error?: string;
  retryCount: number;
  dryRunResult?: DryRunResult;
}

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

export interface RollbackLogEntry {
  sequence: number;
  stepName: string;
  status: "pending" | "success" | "failed";
  timestamp: string;
  error?: string;
}

export interface ExecutionError {
  step: number;
  code: string;
  message: string;
  recoverable: boolean;
  suggestion?: string;
}
