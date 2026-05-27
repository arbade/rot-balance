import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import chalk from "chalk";
import {
  Checkpointer,
  RollbackEngine,
  type ExecutionState,
  type WorkflowDefinition,
} from "@rot-balance/core";
import { loadConfig } from "../config.js";
import { loadPlugin } from "../loader.js";
import { withSpinner } from "../ui/spinner.js";
import { renderStepTable } from "../ui/table.js";
import { promptConfirmation } from "../ui/prompts.js";
import { handleError } from "../error-handler.js";

export interface RollbackArgs {
  runId?: string;
  autoApprove?: boolean;
}

const ROLLBACK_ELIGIBLE: Set<string> = new Set([
  "failed",
  "paused",
  "partially_failed",
]);

const PLAN_PATH = join(".rot-balance", "plan.json");

export async function handleRollback(argv: RollbackArgs): Promise<void> {
  try {
    const checkpointer = new Checkpointer();
    const state = checkpointer.load();

    if (!state) {
      console.log(chalk.dim("\n  No execution state found. Nothing to rollback.\n"));
      return;
    }

    if (argv.runId && state.runId !== argv.runId) {
      throw new Error(
        `Run ID mismatch. Checkpoint has ${state.runId}, requested ${argv.runId}`,
      );
    }

    if (!ROLLBACK_ELIGIBLE.has(state.status)) {
      console.log(
        chalk.yellow(
          `\n  Cannot rollback — execution is in "${state.status}" state.`,
        ),
      );
      console.log(
        chalk.dim("  Rollback is only available for: failed, paused, partially_failed\n"),
      );
      return;
    }

    const completedSteps = state.steps.filter((s) => s.status === "completed");

    if (completedSteps.length === 0) {
      console.log(chalk.dim("\n  No completed steps to rollback.\n"));
      return;
    }

    console.log("");
    console.log(chalk.bold("  Steps to rollback (reverse order):"));
    console.log("");
    console.log(renderStepTable([...completedSteps].reverse()));

    if (!argv.autoApprove) {
      const confirmed = await promptConfirmation(
        `Rollback ${completedSteps.length} completed steps?`,
      );
      if (!confirmed) {
        console.log(chalk.dim("\n  Rollback cancelled.\n"));
        return;
      }
    }

    const config = loadConfig();

    let workflow: WorkflowDefinition | null = null;
    if (existsSync(PLAN_PATH)) {
      const planContent = readFileSync(PLAN_PATH, "utf-8");
      workflow = JSON.parse(planContent) as WorkflowDefinition;
    }

    const rollbackEngine = new RollbackEngine();

    for (const step of completedSteps) {
      if (!step.result?.rollbackData) continue;

      const workflowStep = workflow?.steps.find((s) => s.sequence === step.sequence);
      if (!workflowStep) continue;

      const pluginConfig = config.plugins[workflowStep.plugin];
      if (!pluginConfig) continue;

      try {
        const plugin = await loadPlugin(workflowStep.plugin, pluginConfig);

        const undoFn = await plugin.rollback(
          workflowStep.action,
          workflowStep.parameters,
          step.result,
        );

        rollbackEngine.push(step.sequence, step.name, undoFn);

        if (plugin.destroy) await plugin.destroy();
      } catch {
        // Skip steps where we can't create undo functions
      }
    }

    if (rollbackEngine.depth() === 0) {
      console.log(chalk.dim("\n  No reversible steps found to rollback.\n"));
      return;
    }

    const report = await withSpinner(
      `Rolling back ${rollbackEngine.depth()} steps...`,
      () => rollbackEngine.execute(),
    );

    console.log("");
    if (report.clean) {
      console.log(chalk.green.bold("  Rollback completed successfully."));
      console.log(chalk.dim(`  ${report.succeeded}/${report.totalSteps} steps rolled back.\n`));
    } else {
      console.log(chalk.red.bold("  Rollback partially failed."));
      console.log(
        chalk.dim(
          `  ${report.succeeded}/${report.totalSteps} succeeded, ${report.failed} failed.\n`,
        ),
      );

      for (const err of report.errors) {
        console.log(chalk.red(`  Step ${err.sequence} (${err.name}): ${err.error}`));
      }
      console.log("");
    }
  } catch (err) {
    handleError(err);
  }
}
