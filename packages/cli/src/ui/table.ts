import Table from "cli-table3";
import chalk from "chalk";
import type {
  SanitizedResource,
  StepExecution,
  StepDefinition,
  ExecutionState,
} from "@rot-balance/core";

const STATUS_COLORS: Record<string, (s: string) => string> = {
  completed: chalk.green,
  rolled_back: chalk.green,
  failed: chalk.red,
  partially_failed: chalk.red,
  running: chalk.yellow,
  rolling_back: chalk.yellow,
  pending: chalk.dim,
  paused: chalk.dim,
  skipped: chalk.dim,
  dry_run: chalk.cyan,
};

function colorStatus(status: string): string {
  const colorFn = STATUS_COLORS[status] ?? chalk.white;
  return colorFn(status);
}

export function renderResourceTable(resources: SanitizedResource[]): string {
  const table = new Table({
    head: [
      chalk.bold("Provider"),
      chalk.bold("Type"),
      chalk.bold("Name"),
      chalk.bold("ID"),
    ],
    style: { head: [] },
  });

  for (const r of resources) {
    table.push([
      r.metadata?.projectId ?? r.metadata?.appId ?? "",
      r.type,
      r.name,
      r.id,
    ]);
  }

  return table.toString();
}

export function renderPlanTable(steps: StepDefinition[]): string {
  const table = new Table({
    head: [
      chalk.bold("#"),
      chalk.bold("Name"),
      chalk.bold("Plugin"),
      chalk.bold("Action"),
    ],
    style: { head: [] },
  });

  for (const step of steps) {
    table.push([
      String(step.sequence),
      step.name,
      step.plugin,
      step.action,
    ]);
  }

  return table.toString();
}

export function renderStepTable(steps: StepExecution[]): string {
  const table = new Table({
    head: [
      chalk.bold("#"),
      chalk.bold("Name"),
      chalk.bold("Status"),
      chalk.bold("Duration"),
    ],
    style: { head: [] },
  });

  for (const step of steps) {
    const duration =
      step.startedAt && step.completedAt
        ? `${new Date(step.completedAt).getTime() - new Date(step.startedAt).getTime()}ms`
        : "-";

    table.push([
      String(step.sequence),
      step.name,
      colorStatus(step.status),
      duration,
    ]);
  }

  return table.toString();
}

export function renderExecutionSummary(state: ExecutionState): string {
  const lines: string[] = [];

  lines.push("");
  lines.push(chalk.bold("  Execution Summary"));
  lines.push(chalk.dim("  ─────────────────────────────────────"));
  lines.push(`  Workflow:   ${state.workflowId}`);
  lines.push(`  Run ID:     ${state.runId}`);
  lines.push(`  Status:     ${colorStatus(state.status)}`);
  lines.push(`  Started:    ${state.startedAt}`);

  if (state.completedAt) {
    lines.push(`  Completed:  ${state.completedAt}`);
    const durationMs =
      new Date(state.completedAt).getTime() - new Date(state.startedAt).getTime();
    lines.push(`  Duration:   ${durationMs}ms`);
  }

  lines.push("");
  lines.push(renderStepTable(state.steps));

  if (state.rollbackLog && state.rollbackLog.length > 0) {
    lines.push("");
    lines.push(chalk.bold("  Rollback Log"));
    for (const entry of state.rollbackLog) {
      const icon = entry.status === "success" ? chalk.green("  ✓") : chalk.red("  ✗");
      lines.push(`${icon} Step ${entry.sequence}: ${entry.stepName}`);
      if (entry.error) {
        lines.push(chalk.red(`    ${entry.error}`));
      }
    }
  }

  if (state.error) {
    lines.push("");
    lines.push(chalk.red.bold(`  Error: ${state.error.message}`));
  }

  lines.push("");

  return lines.join("\n");
}
