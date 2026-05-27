import chalk from "chalk";
import * as p from "@clack/prompts";
import { AgentRuntime, WorkflowRunner } from "@rot-balance/core";
import type { AgentDefinition, AgentWorkflowTemplate, WorkflowPhase, AgentToolCall } from "@rot-balance/core";
import { loadConfig, resolveAIConfig } from "../config.js";
import { buildOrchestrator, loadAIAdapter } from "../loader.js";
import { withSpinner } from "../ui/spinner.js";
import { handleError } from "../error-handler.js";
import { loadAgentDefinitions, loadWorkflowTemplates } from "../agents/loader.js";

export interface AgentArgs {
  workflow?: string;
  agent?: string;
  goal?: string;
  listAgents?: boolean;
  listWorkflows?: boolean;
}

export async function handleAgent(argv?: AgentArgs): Promise<void> {
  try {
    // ── LIST MODES ─────────────────────────────────────────────────────
    if (argv?.listAgents) {
      const agents = loadAgentDefinitions();
      console.log(chalk.bold("\nAvailable Agents:\n"));
      for (const agent of Object.values(agents)) {
        console.log(`  ${chalk.cyan(agent.icon)} ${chalk.bold(agent.name)} (${agent.id})`);
        console.log(`     ${chalk.dim(agent.role)}`);
        console.log(`     Expertise: ${agent.expertise.join(", ")}`);
        console.log();
      }
      return;
    }

    if (argv?.listWorkflows) {
      const templates = loadWorkflowTemplates();
      console.log(chalk.bold("\nAvailable Workflow Templates:\n"));
      for (const tmpl of Object.values(templates)) {
        console.log(`  ${chalk.bold(tmpl.name)} (${tmpl.id})`);
        console.log(`  ${chalk.dim(tmpl.description)}`);
        console.log(`  Phases: ${tmpl.phases.map((ph) => `${ph.name}(${ph.agents.join("+")})`).join(" → ")}`);
        console.log();
      }
      return;
    }

    // ── LOAD CONFIG & BUILD ORCHESTRATOR ───────────────────────────────
    p.intro(chalk.bold.magenta("rot-balance Agent System"));

    let config;
    try {
      config = loadConfig();
    } catch {
      p.cancel("Config not found. Run `rot-balance init` first.");
      return;
    }

    const { orchestrator, plugins } = await withSpinner(
      "Loading orchestrator and plugins...",
      () => buildOrchestrator(config),
    );

    const aiAdapter = await withSpinner(
      "Connecting AI engine...",
      () => loadAIAdapter(config.ai.engine),
    );

    const aiConfig = resolveAIConfig(config.ai);
    const agents = loadAgentDefinitions(config);
    const templates = loadWorkflowTemplates(config, agents);

    // ── DETERMINE MODE ─────────────────────────────────────────────────
    let selectedTemplate: AgentWorkflowTemplate | undefined;
    let selectedAgent: AgentDefinition | undefined;
    let goal: string;

    if (argv?.workflow) {
      selectedTemplate = templates[argv.workflow];
      if (!selectedTemplate) {
        p.cancel(`Workflow '${argv.workflow}' not found. Available: ${Object.keys(templates).join(", ")}`);
        return;
      }
    } else if (argv?.agent) {
      selectedAgent = agents[argv.agent];
      if (!selectedAgent) {
        p.cancel(`Agent '${argv.agent}' not found. Available: ${Object.keys(agents).join(", ")}`);
        return;
      }
    } else {
      const mode = await p.select({
        message: "Choose mode:",
        options: [
          { value: "workflow", label: "Run a workflow (multi-agent, multi-phase)" },
          { value: "agent", label: "Talk to a single agent" },
        ],
      });

      if (p.isCancel(mode)) return;

      if (mode === "workflow") {
        const workflowChoice = await p.select({
          message: "Select workflow template:",
          options: Object.values(templates).map((t) => ({
            value: t.id,
            label: `${t.name} — ${t.description}`,
          })),
        });
        if (p.isCancel(workflowChoice)) return;
        selectedTemplate = templates[workflowChoice as string];
      } else {
        const agentChoice = await p.select({
          message: "Select agent:",
          options: Object.values(agents).map((a) => ({
            value: a.id,
            label: `${a.icon} ${a.name} — ${a.role}`,
          })),
        });
        if (p.isCancel(agentChoice)) return;
        selectedAgent = agents[agentChoice as string];
      }
    }

    // ── GET GOAL ───────────────────────────────────────────────────────
    if (argv?.goal) {
      goal = argv.goal;
    } else {
      const goalInput = await p.text({
        message: "Describe your goal:",
        placeholder: "e.g., Rotate all AWS IAM keys older than 90 days",
      });
      if (p.isCancel(goalInput) || !goalInput) return;
      goal = goalInput as string;
    }

    // ── CREATE RUNTIME ─────────────────────────────────────────────────
    const runtime = new AgentRuntime(plugins, aiAdapter, aiConfig);

    // ── RUN WORKFLOW ───────────────────────────────────────────────────
    if (selectedTemplate) {
      const runner = new WorkflowRunner(runtime);

      p.log.info(chalk.bold(`Workflow: ${selectedTemplate.name}`));
      p.log.info(chalk.dim(
        `Phases: ${selectedTemplate.phases.map((ph) => ph.name).join(" → ")}`,
      ));

      const session = await runner.run(selectedTemplate, goal, {
        onPhaseStart: (phase: WorkflowPhase) => {
          console.log(chalk.bold.blue(`\n━━━ Phase: ${phase.name} ━━━`));
          console.log(chalk.dim(`  ${phase.description}`));
          console.log(chalk.dim(`  Agents: ${phase.agents.join(", ")}`));
        },
        onPhaseComplete: (phase: WorkflowPhase, summary: string) => {
          console.log(chalk.green(`\n  ✓ ${phase.name} complete`));
          console.log(chalk.dim(`  ${summary.slice(0, 200)}${summary.length > 200 ? "..." : ""}`));
        },
        onTurn: (turn) => {
          if (turn.role === "agent") {
            const agent = agents[turn.agentId];
            const icon = agent?.icon ?? `[${turn.agentId}]`;
            console.log(chalk.cyan(`\n${icon} ${agent?.name ?? turn.agentId}:`));
            console.log(turn.content);
          }
        },
        onToolCall: (tc: AgentToolCall) => {
          console.log(chalk.yellow(`  → ${tc.plugin}.${tc.action}(${JSON.stringify(tc.parameters).slice(0, 80)})`));
        },
        onToolResult: (tc: AgentToolCall) => {
          const icon = tc.result?.success ? chalk.green("✓") : chalk.red("✗");
          console.log(`  ${icon} ${tc.plugin}.${tc.action}: ${tc.result?.success ? "success" : "failed"}`);
        },
        onGateApproval: async (phase: WorkflowPhase, summary: string) => {
          console.log(chalk.bold.yellow(`\n⊘ Gate: ${phase.name}`));
          console.log(chalk.dim(summary.slice(0, 500)));
          const approved = await p.confirm({
            message: `Approve and proceed to next phase?`,
            initialValue: true,
          });
          return !p.isCancel(approved) && !!approved;
        },
      });

      p.outro(chalk.bold.green(
        `Workflow complete. ${Object.keys(session.phaseResults).length} phases executed.`,
      ));
      return;
    }

    // ── RUN SINGLE AGENT ───────────────────────────────────────────────
    if (selectedAgent) {
      p.log.info(chalk.bold(`${selectedAgent.icon} ${selectedAgent.name}`));
      p.log.info(chalk.dim(selectedAgent.role));

      const session = runtime.createSession();
      const turns = await runtime.runAgent(selectedAgent, session, goal, {
        onTurn: (turn) => {
          if (turn.role === "agent") {
            console.log(chalk.cyan(`\n${selectedAgent!.icon} ${selectedAgent!.name}:`));
            console.log(turn.content);
          }
        },
        onToolCall: (tc: AgentToolCall) => {
          console.log(chalk.yellow(`  → ${tc.plugin}.${tc.action}(${JSON.stringify(tc.parameters).slice(0, 80)})`));
        },
        onToolResult: (tc: AgentToolCall) => {
          const icon = tc.result?.success ? chalk.green("✓") : chalk.red("✗");
          console.log(`  ${icon} ${tc.plugin}.${tc.action}: ${tc.result?.success ? "success" : "failed"}`);
        },
      });

      // ── INTERACTIVE LOOP ─────────────────────────────────────────────
      while (true) {
        const followUp = await p.text({
          message: "Follow-up (or press Enter to exit):",
          placeholder: "Ask a follow-up question or type 'exit'",
        });

        if (p.isCancel(followUp) || !followUp || followUp === "exit") break;

        await runtime.runAgent(selectedAgent, session, followUp as string, {
          onTurn: (turn) => {
            if (turn.role === "agent") {
              console.log(chalk.cyan(`\n${selectedAgent!.icon} ${selectedAgent!.name}:`));
              console.log(turn.content);
            }
          },
          onToolCall: (tc: AgentToolCall) => {
            console.log(chalk.yellow(`  → ${tc.plugin}.${tc.action}`));
          },
          onToolResult: (tc: AgentToolCall) => {
            const icon = tc.result?.success ? chalk.green("✓") : chalk.red("✗");
            console.log(`  ${icon} ${tc.plugin}.${tc.action}`);
          },
        });
      }

      p.outro(chalk.bold.magenta("Agent session ended."));
    }
  } catch (err) {
    handleError(err);
  }
}
