import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { parse as parseYAML } from "yaml";
import chalk from "chalk";
import type { WorkflowDefinition } from "@rot-balance/core";
import { loadConfig, resolveAIConfig } from "../config.js";
import { buildOrchestrator } from "../loader.js";
import { withSpinner } from "../ui/spinner.js";
import { renderPlanTable } from "../ui/table.js";
import { promptGoal, promptConfirmation } from "../ui/prompts.js";
import { handleError } from "../error-handler.js";

import { handleAgent } from "./agent.js";

export interface PlanArgs {
  goal?: string;
  engine?: string;
  model?: string;
  template?: string;
  inventory?: string;
  json?: boolean;
}

const PLAN_PATH = join(".rot-balance", "plan.json");

export async function handlePlan(argv: PlanArgs): Promise<void> {
  try {
    if (!argv.goal && !argv.template) {
      console.log(chalk.yellow("Note: Interactive mode is now handled by the Agent."));
      console.log(chalk.dim("Redirecting to Party Mode...\n"));
      return handleAgent();
    }

    if (argv.template) {
      return handleTemplate(argv);
    }

    return handleAIPlan(argv);
  } catch (err) {
    handleError(err);
  }
}

async function handleTemplate(argv: PlanArgs): Promise<void> {
  const templateName = argv.template!;
  const templatePaths = [
    join(dirname(new URL(import.meta.url).pathname), "..", "templates", `${templateName}.yaml`),
    join(process.cwd(), "workflows", `${templateName}.yaml`),
    join(process.cwd(), `${templateName}.yaml`),
  ];

  let templateContent: string | null = null;
  for (const p of templatePaths) {
    if (existsSync(p)) {
      templateContent = readFileSync(p, "utf-8");
      break;
    }
  }

  if (!templateContent) {
    throw new Error(
      `Template not found: "${templateName}"\nSearched: ${templatePaths.join(", ")}`,
    );
  }

  const workflow = parseYAML(templateContent) as WorkflowDefinition;

  console.log("");
  console.log(chalk.bold(`  Plan: ${workflow.name}`));
  console.log(chalk.dim(`  ${workflow.description}`));
  console.log("");
  console.log(renderPlanTable(workflow.steps));

  savePlan(workflow);
  console.log(chalk.dim(`\n  Plan saved to ${PLAN_PATH}`));
  console.log(chalk.dim("  Run `rot-balance apply` to execute."));
}

async function handleAIPlan(argv: PlanArgs): Promise<void> {
  const config = loadConfig();

  const goal = argv.goal ?? await promptGoal();

  const { orchestrator, plugins } = await withSpinner(
    "Loading plugins and AI engine...",
    () => buildOrchestrator(config),
  );

  const availableActions: string[] = [];
  for (const [name, plugin] of plugins) {
    for (const action of Object.values(plugin.actions)) {
      availableActions.push(`${name}.${action.name}: ${action.description}`);
    }
  }

  let discoveryContext = "";
  if (argv.inventory && existsSync(argv.inventory)) {
    discoveryContext = readFileSync(argv.inventory, "utf-8");
  }

  const aiConfig = resolveAIConfig(
    argv.engine
      ? { engine: argv.engine, model: argv.model ?? config.ai.model }
      : config.ai,
  );

  const systemPrompt = [
    "You are a workflow planner for rot-balance, an AI-driven SaaS orchestration framework.",
    "Generate a WorkflowDefinition JSON object that accomplishes the user's goal.",
    "",
    "Available plugin actions:",
    ...availableActions.map((a) => `  - ${a}`),
    "",
    discoveryContext ? `Discovery context:\n${discoveryContext}\n` : "",
    "Rules:",
    "- Each step must reference a real plugin name and action name from the list above.",
    "- Set onError to 'rollback' for safety.",
    "- Use parameter type 'env' for secrets (never embed raw values).",
    "- Use parameter type 'reference' to chain step outputs.",
    "- Generate a unique id and descriptive name.",
  ].join("\n");

  const plan = await withSpinner(
    `Generating plan via ${aiConfig.engine}...`,
    () =>
      orchestrator.generatePlan(aiConfig, {
        model: aiConfig.model,
        systemPrompt,
        messages: [{ role: "user", content: goal }],
      }) as Promise<WorkflowDefinition>,
  );

  console.log("");
  console.log(chalk.bold(`  Plan: ${plan.name}`));
  console.log(chalk.dim(`  ${plan.description}`));
  console.log("");
  console.log(renderPlanTable(plan.steps));

  if (argv.json) {
    console.log(JSON.stringify(plan, null, 2));
  }

  savePlan(plan);
  console.log(chalk.dim(`\n  Plan saved to ${PLAN_PATH}`));
  console.log(chalk.dim("  Run `rot-balance apply` to execute."));

  for (const [, plugin] of plugins) {
    if (plugin.destroy) await plugin.destroy();
  }
}

function savePlan(workflow: WorkflowDefinition): void {
  const dir = dirname(PLAN_PATH);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  writeFileSync(PLAN_PATH, JSON.stringify(workflow, null, 2), { mode: 0o600 });
}
