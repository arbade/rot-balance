#!/usr/bin/env node
import "dotenv/config";
import yargs from "yargs";
import { hideBin } from "yargs/helpers";
import { handleInit } from "./commands/init.js";
import { handleDiscover } from "./commands/discover.js";
import { handlePlan } from "./commands/plan.js";
import { handleApply } from "./commands/apply.js";
import { handleStatus } from "./commands/status.js";
import { handleRollback } from "./commands/rollback.js";
import { handleAgent } from "./commands/agent.js";

const VERSION = "0.1.0";

yargs(hideBin(process.argv))
  .scriptName("rot-balance")
  .version(VERSION)
  .usage("$0 [command] [options]")
  .command(
    "$0",
    "Launch the interactive AI Agent system",
    (y) =>
      y
        .option("workflow", {
          alias: "w",
          type: "string",
          describe: "Workflow template: standard, party, security-audit",
        })
        .option("agent", {
          alias: "a",
          type: "string",
          describe: "Run a single agent: pm, architect, security, devops, qa",
        })
        .option("goal", {
          alias: "g",
          type: "string",
          describe: "Goal (non-interactive mode)",
        })
        .option("list-agents", {
          type: "boolean",
          default: false,
          describe: "List available agents",
        })
        .option("list-workflows", {
          type: "boolean",
          default: false,
          describe: "List available workflow templates",
        }),
    async (argv) => {
      await handleAgent({
        workflow: argv.workflow,
        agent: argv.agent,
        goal: argv.goal,
        listAgents: argv.listAgents,
        listWorkflows: argv.listWorkflows,
      });
    },
  )
  .command(
    "init",
    "Initialize rot-balance configuration",
    (y) =>
      y
        .option("yes", {
          alias: "y",
          type: "boolean",
          default: false,
          describe: "Non-interactive mode with defaults",
        })
        .option("plugins", {
          type: "string",
          describe: "Comma-separated list of plugins (non-interactive)",
        })
        .option("engine", {
          alias: "e",
          type: "string",
          describe: "AI engine (non-interactive)",
        })
        .option("ide", {
          type: "string",
          describe: "Target IDE for skill files: claude-code, cursor, gemini, copilot, windsurf, opencode, codex, all",
        })
        .option("modules", {
          type: "string",
          describe: "Comma-separated modules: core,security,compliance (non-interactive)",
        }),
    async (argv) => {
      await handleInit({
        yes: argv.yes,
        plugins: argv.plugins,
        engine: argv.engine,
        ide: argv.ide,
        modules: argv.modules,
      });
    },
  )
  .command(
    "discover",
    "Discover and inventory credentials across configured providers",
    (y) =>
      y
        .option("providers", {
          alias: "p",
          type: "array",
          string: true,
          describe: "Cloud providers to scan",
        })
        .option("output", {
          alias: "o",
          type: "string",
          describe: "Output file for inventory JSON",
        })
        .option("json", {
          type: "boolean",
          default: false,
          describe: "Output results as JSON",
        }),
    async (argv) => {
      await handleDiscover({
        providers: argv.providers,
        output: argv.output,
        json: argv.json,
      });
    },
  )
  .command(
    "plan",
    "Generate an AI-driven execution plan",
    (y) =>
      y
        .option("goal", {
          alias: "g",
          type: "string",
          describe: "Workflow goal (or will prompt interactively)",
        })
        .option("engine", {
          alias: "e",
          type: "string",
          describe: "AI engine override",
        })
        .option("model", {
          alias: "m",
          type: "string",
          describe: "Model override",
        })
        .option("template", {
          alias: "t",
          type: "string",
          describe: "Use a predefined workflow template instead of AI",
        })
        .option("inventory", {
          alias: "i",
          type: "string",
          describe: "Path to discovery inventory for context",
        })
        .option("json", {
          type: "boolean",
          default: false,
          describe: "Output plan as JSON",
        }),
    async (argv) => {
      await handlePlan({
        goal: argv.goal,
        engine: argv.engine,
        model: argv.model,
        template: argv.template,
        inventory: argv.inventory,
        json: argv.json,
      });
    },
  )
  .command(
    "apply",
    "Execute a plan with transactional safety and rollback",
    (y) =>
      y
        .option("plan", {
          type: "string",
          describe: "Path to plan JSON",
        })
        .option("dry-run", {
          type: "boolean",
          default: false,
          describe: "Validate without executing",
        })
        .option("auto-approve", {
          type: "boolean",
          default: false,
          describe: "Skip interactive approval (for CI/CD)",
        })
        .option("json", {
          type: "boolean",
          default: false,
          describe: "Output results as JSON",
        }),
    async (argv) => {
      await handleApply({
        plan: argv.plan,
        dryRun: argv.dryRun,
        autoApprove: argv.autoApprove,
        json: argv.json,
      });
    },
  )
  .command(
    "status",
    "Show status of the last execution run",
    (y) => y,
    async () => {
      await handleStatus();
    },
  )
  .command(
    "rollback",
    "Manually rollback a failed or interrupted run",
    (y) =>
      y
        .option("run-id", {
          type: "string",
          describe: "Run ID to rollback",
        })
        .option("auto-approve", {
          type: "boolean",
          default: false,
          describe: "Skip confirmation prompt",
        }),
    async (argv) => {
      await handleRollback({
        runId: argv.runId,
        autoApprove: argv.autoApprove,
      });
    },
  )
  .strict()
  .help()
  .alias("h", "help")
  .epilogue(
    "rot-balance — AI-driven workflow orchestration with transactional safety\nhttps://github.com/arbade/rot-balance",
  )
  .parse();
