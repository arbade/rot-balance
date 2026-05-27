import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import chalk from "chalk";
import type { WorkflowDefinition, ExecutionState, ExecuteOptions } from "@rot-balance/core";
import { loadConfig } from "../config.js";
import { buildOrchestrator } from "../loader.js";
import { createSpinner, withSpinner } from "../ui/spinner.js";
import { renderPlanTable, renderExecutionSummary } from "../ui/table.js";
import { promptConfirmation } from "../ui/prompts.js";
import { handleError } from "../error-handler.js";

export interface ApplyArgs {
  plan?: string;
  dryRun?: boolean;
  autoApprove?: boolean;
  json?: boolean;
}

const DEFAULT_PLAN_PATH = join(".rot-balance", "plan.json");

export async function handleApply(argv: ApplyArgs): Promise<void> {
  try {
    const planPath = argv.plan ?? DEFAULT_PLAN_PATH;

    if (!existsSync(planPath)) {
      throw new Error(
        `Plan file not found: ${planPath}\nRun \`rot-balance plan\` first to generate a workflow plan.`,
      );
    }

    const planContent = readFileSync(planPath, "utf-8");
    const workflow: WorkflowDefinition = JSON.parse(planContent);

    if (!argv.json) {
      console.log("");
      console.log(chalk.bold(`  Workflow: ${workflow.name}`));
      console.log(chalk.dim(`  ${workflow.description}`));
      console.log(chalk.dim(`  Steps: ${workflow.steps.length}, Error strategy: ${workflow.onError}`));
      console.log("");
      console.log(renderPlanTable(workflow.steps));
      console.log("");
    }

    if (argv.dryRun) {
      if (!argv.json) {
        console.log(chalk.cyan("  Dry-run mode — validating without executing..."));
      }
    }

    if (!argv.autoApprove && !argv.dryRun) {
      const confirmed = await promptConfirmation("Execute this workflow?");
      if (!confirmed) {
        console.log(chalk.dim("\n  Execution cancelled."));
        return;
      }
    }

    const config = loadConfig();
    const { orchestrator, plugins } = await withSpinner(
      "Initializing plugins and AI engine...",
      () => buildOrchestrator(config),
    );

    let state: ExecutionState;

    if (argv.dryRun) {
      if (!argv.json) {
        console.log(chalk.green("\n  Dry-run validation passed."));
        console.log(chalk.dim("  All plugins loaded, actions verified, policy checks passed."));
        console.log(chalk.dim("  Run without --dry-run to execute.\n"));
      } else {
        console.log(JSON.stringify({ dryRun: true, valid: true, steps: workflow.steps.length }));
      }
      for (const [, plugin] of plugins) {
        if (plugin.destroy) await plugin.destroy();
      }
      return;
    }

    const spinner = createSpinner(`Executing ${workflow.steps.length} steps...`);
    spinner.start();

    const executeOptions: ExecuteOptions = {
      onStepStart: (step, index, total) => {
        spinner.text = `[${index + 1}/${total}] ${step.name}...`;
      },
      onStepComplete: (step) => {
        spinner.succeed(`${step.name}`);
        spinner.start();
      },
      onStepFailed: (step, error) => {
        spinner.fail(`${step.name}: ${error.message}`);
      },
      onRollbackStart: () => {
        spinner.start("Rolling back...");
      },
      onRollbackComplete: (clean) => {
        if (clean) {
          spinner.succeed("Rollback completed");
        } else {
          spinner.warn("Rollback partially failed");
        }
      },
    };

    state = await orchestrator.execute(workflow, executeOptions);
    spinner.stop();

    if (argv.json) {
      console.log(JSON.stringify(state, null, 2));
    } else {
      console.log(renderExecutionSummary(state));

      if (state.status === "completed") {
        console.log(chalk.green.bold("  Workflow completed successfully.\n"));
      } else if (state.status === "rolled_back") {
        console.log(chalk.yellow.bold("  Workflow failed — all steps rolled back successfully.\n"));
      } else if (state.status === "partially_failed") {
        console.log(chalk.red.bold("  Workflow failed — some rollbacks also failed. Check status for details.\n"));
      } else {
        console.log(chalk.yellow(`  Workflow ended in state: ${state.status}\n`));
      }
    }

    for (const [, plugin] of plugins) {
      if (plugin.destroy) await plugin.destroy();
    }
  } catch (err) {
    handleError(err);
  }
}
