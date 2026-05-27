import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  Orchestrator,
  Checkpointer,
  RollbackEngine,
  AgentRuntime,
  WorkflowRunner,
  sanitizeString,
  type WorkflowDefinition,
  type ExecutionState,
  type Plugin,
  type PluginConfig,
  type AIEngineAdapter,
  type AgentDefinition,
  type AgentWorkflowTemplate,
} from "@rot-balance/core";

const PLUGIN_REGISTRY: Record<string, { package: string; className: string }> = {
  aws:        { package: "@rot-balance/plugin-aws",        className: "AWSPlugin" },
  github:     { package: "@rot-balance/plugin-github",     className: "GitHubPlugin" },
  slack:      { package: "@rot-balance/plugin-slack",      className: "SlackPlugin" },
  kubernetes: { package: "@rot-balance/plugin-kubernetes",  className: "KubernetesPlugin" },
  gcp:        { package: "@rot-balance/plugin-gcp",        className: "GCPPlugin" },
  azure:      { package: "@rot-balance/plugin-azure",      className: "AzurePlugin" },
  jira:       { package: "@rot-balance/plugin-jira",       className: "JiraPlugin" },
  linear:     { package: "@rot-balance/plugin-linear",     className: "LinearPlugin" },
};

const AI_REGISTRY: Record<string, { package: string; className: string }> = {
  anthropic:  { package: "@rot-balance/ai-anthropic",  className: "AnthropicAdapter" },
  openai:     { package: "@rot-balance/ai-openai",     className: "OpenAIAdapter" },
  ollama:     { package: "@rot-balance/ai-ollama",     className: "OllamaAdapter" },
  google:     { package: "@rot-balance/ai-google",     className: "GoogleAdapter" },
  bedrock:    { package: "@rot-balance/ai-bedrock",    className: "BedrockAdapter" },
  mistral:    { package: "@rot-balance/ai-mistral",    className: "MistralAdapter" },
  cohere:     { package: "@rot-balance/ai-cohere",     className: "CohereAdapter" },
  deepseek:   { package: "@rot-balance/ai-deepseek",   className: "DeepSeekAdapter" },
  groq:       { package: "@rot-balance/ai-groq",       className: "GroqAdapter" },
  xai:        { package: "@rot-balance/ai-xai",        className: "XAIAdapter" },
  openrouter: { package: "@rot-balance/ai-openrouter", className: "OpenRouterAdapter" },
  "cli-bridge": { package: "@rot-balance/ai-cli-bridge", className: "CLIBridgeAdapter" },
};

async function loadPlugin(name: string, credentials?: Record<string, string>): Promise<Plugin> {
  const entry = PLUGIN_REGISTRY[name];
  if (!entry) {
    throw new Error(`Unknown plugin: "${name}". Available: ${Object.keys(PLUGIN_REGISTRY).join(", ")}`);
  }
  const mod = await import(entry.package);
  const PluginClass = mod[entry.className] ?? mod.default;
  const plugin: Plugin = new PluginClass();
  const config: PluginConfig = { credentials: credentials ?? {} };
  await plugin.initialize(config);
  return plugin;
}

async function loadAIAdapter(engineName: string): Promise<AIEngineAdapter> {
  const entry = AI_REGISTRY[engineName];
  if (!entry) {
    throw new Error(`Unknown AI engine: "${engineName}". Available: ${Object.keys(AI_REGISTRY).join(", ")}`);
  }
  const mod = await import(entry.package);
  const AdapterClass = mod[entry.className] ?? mod.default;
  return new AdapterClass();
}

function formatState(state: ExecutionState): string {
  const lines = [
    `Workflow: ${state.workflowId}`,
    `Run: ${state.runId}`,
    `Status: ${state.status}`,
    `Started: ${state.startedAt}`,
  ];
  if (state.completedAt) lines.push(`Completed: ${state.completedAt}`);
  lines.push("", "Steps:");
  for (const step of state.steps) {
    const icon = step.status === "completed" ? "✓" : step.status === "failed" ? "✗" : "○";
    lines.push(`  ${icon} [${step.sequence}] ${step.name} — ${step.status}`);
    if (step.error) lines.push(`    Error: ${step.error}`);
  }
  if (state.error) {
    lines.push("", `Error at step ${state.error.step}: ${state.error.message}`);
  }
  return lines.join("\n");
}

export function registerTools(server: McpServer): void {
  // ── status ───────────────────────────────────────────────────────
  server.tool(
    "status",
    "Get the current execution state of the last rot-balance workflow run",
    {},
    async () => {
      const checkpointer = new Checkpointer();
      const state = checkpointer.load();

      if (!state) {
        return {
          content: [{ type: "text" as const, text: "No active or previous execution found." }],
        };
      }

      return {
        content: [{ type: "text" as const, text: formatState(state) }],
      };
    },
  );

  // ── discover ─────────────────────────────────────────────────────
  server.tool(
    "discover",
    "Discover resources managed by configured plugins (AWS keys, GitHub secrets, etc.)",
    {
      plugins: z.array(z.string()).describe("Plugin names to discover (e.g. ['aws', 'github']). Uses all configured if empty."),
      credentials: z.record(z.record(z.string())).optional().describe("Per-plugin credentials: { aws: { accessKeyId: '...', secretAccessKey: '...' } }"),
    },
    async ({ plugins: pluginNames, credentials }) => {
      if (pluginNames.length === 0) {
        return {
          content: [{ type: "text" as const, text: "No plugins specified. Available: " + Object.keys(PLUGIN_REGISTRY).join(", ") }],
        };
      }

      const results: string[] = [];

      for (const name of pluginNames) {
        try {
          const creds = credentials?.[name];
          const plugin = await loadPlugin(name, creds);

          if (!plugin.discover) {
            results.push(`${name}: no discover() capability`);
            if (plugin.destroy) await plugin.destroy();
            continue;
          }

          const discovery = await plugin.discover({ credentials: creds ?? {} });
          results.push(`${name}: ${discovery.resources.length} resources found`);
          for (const r of discovery.resources) {
            results.push(`  - [${r.type}] ${r.name} (${r.id})`);
          }
          if (plugin.destroy) await plugin.destroy();
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          results.push(`${name}: error — ${msg}`);
        }
      }

      return {
        content: [{ type: "text" as const, text: results.join("\n") }],
      };
    },
  );

  // ── plan ──────────────────────────────────────────────────────────
  server.tool(
    "plan",
    "Generate an AI-powered workflow plan for a given goal using configured plugins",
    {
      goal: z.string().describe("What the workflow should accomplish (e.g. 'Rotate all AWS IAM access keys older than 90 days')"),
      engine: z.string().default("anthropic").describe("AI engine to use (anthropic, openai, ollama, etc.)"),
      model: z.string().default("claude-sonnet-4-20250514").describe("Model name"),
      plugins: z.array(z.string()).default([]).describe("Plugins to make available for the plan"),
      credentials: z.record(z.record(z.string())).optional().describe("Per-plugin credentials"),
    },
    async ({ goal, engine, model, plugins: pluginNames, credentials }) => {
      const orchestrator = new Orchestrator();

      const loadedPlugins: Plugin[] = [];
      const availableActions: string[] = [];

      for (const name of pluginNames) {
        try {
          const creds = credentials?.[name];
          const plugin = await loadPlugin(name, creds);
          orchestrator.usePlugin(plugin);
          loadedPlugins.push(plugin);
          for (const action of Object.values(plugin.actions)) {
            availableActions.push(`${name}.${action.name}: ${action.description}`);
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          return {
            content: [{ type: "text" as const, text: `Failed to load plugin '${name}': ${msg}` }],
            isError: true,
          };
        }
      }

      try {
        const adapter = await loadAIAdapter(engine);
        orchestrator.useAI(adapter);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return {
          content: [{ type: "text" as const, text: `Failed to load AI engine '${engine}': ${msg}` }],
          isError: true,
        };
      }

      const systemPrompt = [
        "You are a workflow planner for rot-balance, an AI-driven SaaS orchestration framework.",
        "Generate a WorkflowDefinition JSON object that accomplishes the user's goal.",
        "",
        "Available plugin actions:",
        ...availableActions.map((a) => `  - ${a}`),
        "",
        "Rules:",
        "- Each step must reference a real plugin name and action name from the list above.",
        "- Set onError to 'rollback' for safety.",
        "- Use parameter type 'env' for secrets (never embed raw values).",
        "- Use parameter type 'reference' to chain step outputs.",
      ].join("\n");

      try {
        const plan = await orchestrator.generatePlan<WorkflowDefinition>(
          { engine, model },
          { model, systemPrompt, messages: [{ role: "user", content: goal }] },
        );

        for (const p of loadedPlugins) {
          if (p.destroy) await p.destroy();
        }

        const planJson = JSON.stringify(plan, null, 2);
        return {
          content: [{ type: "text" as const, text: `Plan generated:\n\n${planJson}` }],
        };
      } catch (err) {
        for (const p of loadedPlugins) {
          if (p.destroy) await p.destroy();
        }
        const msg = err instanceof Error ? err.message : String(err);
        return {
          content: [{ type: "text" as const, text: `Plan generation failed: ${msg}` }],
          isError: true,
        };
      }
    },
  );

  // ── apply ─────────────────────────────────────────────────────────
  server.tool(
    "apply",
    "Execute a rot-balance workflow plan with real-time step tracking",
    {
      workflow: z.string().describe("Workflow definition as JSON string"),
      credentials: z.record(z.record(z.string())).optional().describe("Per-plugin credentials"),
      dryRun: z.boolean().default(false).describe("Validate without executing"),
    },
    async ({ workflow: workflowJson, credentials, dryRun }) => {
      let workflow: WorkflowDefinition;
      try {
        workflow = JSON.parse(workflowJson) as WorkflowDefinition;
      } catch {
        return {
          content: [{ type: "text" as const, text: "Invalid workflow JSON" }],
          isError: true,
        };
      }

      const orchestrator = new Orchestrator();
      const loadedPlugins: Plugin[] = [];

      const pluginNames = new Set(workflow.steps.map((s) => s.plugin));
      for (const name of pluginNames) {
        try {
          const creds = credentials?.[name];
          const plugin = await loadPlugin(name, creds);
          orchestrator.usePlugin(plugin);
          loadedPlugins.push(plugin);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          return {
            content: [{ type: "text" as const, text: `Failed to load plugin '${name}': ${msg}` }],
            isError: true,
          };
        }
      }

      if (workflow.ai) {
        try {
          const adapter = await loadAIAdapter(workflow.ai.engine);
          orchestrator.useAI(adapter);
        } catch {
          // AI engine is optional for execution
        }
      }

      if (dryRun) {
        for (const p of loadedPlugins) {
          if (p.destroy) await p.destroy();
        }
        return {
          content: [{
            type: "text" as const,
            text: `Dry-run validation passed.\nPlugins loaded: ${[...pluginNames].join(", ")}\nSteps: ${workflow.steps.length}\nError strategy: ${workflow.onError}`,
          }],
        };
      }

      const progressLog: string[] = [];

      try {
        const state = await orchestrator.execute(workflow, {
          onStepStart: (step, index, total) => {
            progressLog.push(`[${index + 1}/${total}] Starting: ${step.name}`);
          },
          onStepComplete: (step) => {
            progressLog.push(`  ✓ ${step.name} completed`);
          },
          onStepFailed: (step, error) => {
            progressLog.push(`  ✗ ${step.name} failed: ${error.message}`);
          },
          onRollbackStart: () => {
            progressLog.push("\nRolling back...");
          },
          onRollbackComplete: (clean) => {
            progressLog.push(clean ? "Rollback completed successfully." : "Rollback partially failed.");
          },
        });

        for (const p of loadedPlugins) {
          if (p.destroy) await p.destroy();
        }

        return {
          content: [
            { type: "text" as const, text: progressLog.join("\n") + "\n\n" + formatState(state) },
          ],
        };
      } catch (err) {
        for (const p of loadedPlugins) {
          if (p.destroy) await p.destroy();
        }
        const msg = err instanceof Error ? err.message : String(err);
        return {
          content: [{ type: "text" as const, text: `Execution error: ${msg}\n\n${progressLog.join("\n")}` }],
          isError: true,
        };
      }
    },
  );

  // ── rollback ──────────────────────────────────────────────────────
  server.tool(
    "rollback",
    "Rollback a previously failed or paused workflow execution",
    {
      runId: z.string().optional().describe("Specific run ID to rollback (validates against checkpoint)"),
      credentials: z.record(z.record(z.string())).optional().describe("Per-plugin credentials for rollback operations"),
    },
    async ({ runId, credentials }) => {
      const checkpointer = new Checkpointer();
      const state = checkpointer.load();

      if (!state) {
        return {
          content: [{ type: "text" as const, text: "No execution state found. Nothing to rollback." }],
        };
      }

      if (runId && state.runId !== runId) {
        return {
          content: [{ type: "text" as const, text: `Run ID mismatch. Checkpoint has ${state.runId}, requested ${runId}` }],
          isError: true,
        };
      }

      const eligible = new Set(["failed", "paused", "partially_failed"]);
      if (!eligible.has(state.status)) {
        return {
          content: [{
            type: "text" as const,
            text: `Cannot rollback — execution is in "${state.status}" state.\nRollback is only available for: failed, paused, partially_failed`,
          }],
        };
      }

      const completedSteps = state.steps.filter((s) => s.status === "completed");
      if (completedSteps.length === 0) {
        return {
          content: [{ type: "text" as const, text: "No completed steps to rollback." }],
        };
      }

      const rollbackEngine = new RollbackEngine();
      const errors: string[] = [];

      for (const step of completedSteps) {
        if (!step.result?.rollbackData) continue;

        const pluginName = step.name.split(".")[0];
        if (!pluginName || !PLUGIN_REGISTRY[pluginName]) continue;

        try {
          const creds = credentials?.[pluginName];
          const plugin = await loadPlugin(pluginName, creds);

          const undoFn = await plugin.rollback(
            step.name,
            step.result.rollbackData,
            step.result,
          );
          rollbackEngine.push(step.sequence, step.name, undoFn);

          if (plugin.destroy) await plugin.destroy();
        } catch (err) {
          errors.push(`Step ${step.sequence} (${step.name}): could not create undo — ${err instanceof Error ? err.message : String(err)}`);
        }
      }

      if (rollbackEngine.depth() === 0) {
        const msg = errors.length > 0
          ? `No reversible steps found.\nErrors:\n${errors.join("\n")}`
          : "No reversible steps found to rollback.";
        return {
          content: [{ type: "text" as const, text: msg }],
        };
      }

      const report = await rollbackEngine.execute();

      const lines = [
        report.clean
          ? `Rollback completed successfully. ${report.succeeded}/${report.totalSteps} steps rolled back.`
          : `Rollback partially failed. ${report.succeeded}/${report.totalSteps} succeeded, ${report.failed} failed.`,
      ];

      if (report.errors.length > 0) {
        lines.push("", "Errors:");
        for (const e of report.errors) {
          lines.push(`  Step ${e.sequence} (${e.name}): ${e.error}`);
        }
      }

      if (errors.length > 0) {
        lines.push("", "Skipped (could not create undo):");
        for (const e of errors) lines.push(`  ${e}`);
      }

      return {
        content: [{ type: "text" as const, text: lines.join("\n") }],
      };
    },
  );

  // ── agent-run ────────────────────────────────────────────────────
  server.tool(
    "agent-run",
    "Run a named AI agent (pm, architect, security, devops, qa) against a goal with tool-calling capabilities",
    {
      agent: z.object({
        id: z.string().describe("Agent ID"),
        name: z.string().describe("Agent display name"),
        role: z.string().describe("Agent role description"),
        icon: z.string().default("[AGENT]").describe("Agent icon prefix"),
        expertise: z.array(z.string()).default([]).describe("Domain expertise areas"),
        systemPrompt: z.string().describe("Full system prompt for the agent"),
        guidelines: z.array(z.string()).default([]).describe("Behavioral guidelines"),
        allowedPlugins: z.array(z.string()).optional().describe("Plugin allowlist"),
        temperature: z.number().optional().describe("AI temperature override"),
      }).describe("Agent definition"),
      goal: z.string().describe("What the agent should accomplish"),
      engine: z.string().default("anthropic").describe("AI engine"),
      model: z.string().default("claude-sonnet-4-20250514").describe("Model name"),
      plugins: z.array(z.string()).default([]).describe("Plugins to load"),
      credentials: z.record(z.record(z.string())).optional().describe("Per-plugin credentials"),
    },
    async ({ agent: agentDef, goal, engine, model, plugins: pluginNames, credentials }) => {
      const loadedPlugins = new Map<string, Plugin>();

      for (const name of pluginNames) {
        try {
          const creds = credentials?.[name];
          const plugin = await loadPlugin(name, creds);
          loadedPlugins.set(name, plugin);
        } catch (err) {
          return {
            content: [{ type: "text" as const, text: `Failed to load plugin '${name}': ${err instanceof Error ? err.message : String(err)}` }],
            isError: true,
          };
        }
      }

      let adapter: AIEngineAdapter;
      try {
        adapter = await loadAIAdapter(engine);
      } catch (err) {
        return {
          content: [{ type: "text" as const, text: `Failed to load AI engine: ${err instanceof Error ? err.message : String(err)}` }],
          isError: true,
        };
      }

      const runtime = new AgentRuntime(loadedPlugins, adapter, { engine, model });
      const session = runtime.createSession();
      const log: string[] = [];

      try {
        const turns = await runtime.runAgent(agentDef as AgentDefinition, session, goal, {
          onToolCall: (tc) => { log.push(`  → ${tc.plugin}.${tc.action}`); },
          onToolResult: (tc) => {
            const status = tc.result?.success ? "✓" : "✗";
            log.push(`  ${status} ${tc.plugin}.${tc.action}`);
          },
        });

        const output = turns
          .filter((t) => t.role === "agent" && t.content)
          .map((t) => t.content)
          .join("\n\n");

        const toolLog = log.length > 0 ? `\n\nTool calls:\n${log.join("\n")}` : "";

        for (const p of loadedPlugins.values()) {
          if (p.destroy) await p.destroy();
        }

        return {
          content: [{ type: "text" as const, text: `${agentDef.icon} ${agentDef.name}:\n\n${output}${toolLog}` }],
        };
      } catch (err) {
        for (const p of loadedPlugins.values()) {
          if (p.destroy) await p.destroy();
        }
        return {
          content: [{ type: "text" as const, text: `Agent error: ${err instanceof Error ? err.message : String(err)}` }],
          isError: true,
        };
      }
    },
  );

  // ── agent-workflow ───────────────────────────────────────────────
  server.tool(
    "agent-workflow",
    "Run a multi-agent workflow with phases, gates, and tool-calling agents",
    {
      workflow: z.object({
        id: z.string(),
        name: z.string(),
        description: z.string(),
        version: z.string().default("1"),
        phases: z.array(z.object({
          id: z.string(),
          name: z.string(),
          description: z.string(),
          agents: z.array(z.string()),
          gate: z.object({
            type: z.enum(["auto", "approval", "condition"]),
            condition: z.string().optional(),
          }).optional(),
        })),
        agents: z.record(z.object({
          id: z.string(),
          name: z.string(),
          role: z.string(),
          icon: z.string().default("[AGENT]"),
          expertise: z.array(z.string()).default([]),
          systemPrompt: z.string(),
          guidelines: z.array(z.string()).default([]),
          allowedPlugins: z.array(z.string()).optional(),
          temperature: z.number().optional(),
        })),
        onError: z.enum(["rollback", "continue", "pause"]).default("rollback"),
      }).describe("Workflow template definition"),
      goal: z.string().describe("What the workflow should accomplish"),
      engine: z.string().default("anthropic"),
      model: z.string().default("claude-sonnet-4-20250514"),
      plugins: z.array(z.string()).default([]),
      credentials: z.record(z.record(z.string())).optional(),
      autoApproveGates: z.boolean().default(true).describe("Auto-approve all phase gates"),
    },
    async ({ workflow: template, goal, engine, model, plugins: pluginNames, credentials, autoApproveGates }) => {
      const loadedPlugins = new Map<string, Plugin>();

      for (const name of pluginNames) {
        try {
          const creds = credentials?.[name];
          const plugin = await loadPlugin(name, creds);
          loadedPlugins.set(name, plugin);
        } catch (err) {
          return {
            content: [{ type: "text" as const, text: `Failed to load plugin '${name}': ${err instanceof Error ? err.message : String(err)}` }],
            isError: true,
          };
        }
      }

      let adapter: AIEngineAdapter;
      try {
        adapter = await loadAIAdapter(engine);
      } catch (err) {
        return {
          content: [{ type: "text" as const, text: `Failed to load AI engine: ${err instanceof Error ? err.message : String(err)}` }],
          isError: true,
        };
      }

      const runtime = new AgentRuntime(loadedPlugins, adapter, { engine, model });
      const runner = new WorkflowRunner(runtime);
      const log: string[] = [];

      try {
        const fullTemplate: AgentWorkflowTemplate = {
          ...template,
          agents: template.agents as Record<string, AgentDefinition>,
          ai: { engine, model },
          onError: template.onError as "rollback" | "continue" | "pause",
        };

        const session = await runner.run(fullTemplate, goal, {
          onPhaseStart: (phase) => { log.push(`\n━━━ ${phase.name} ━━━`); },
          onPhaseComplete: (phase, summary) => {
            log.push(`✓ ${phase.name}: ${summary.slice(0, 300)}`);
          },
          onToolCall: (tc) => { log.push(`  → ${tc.plugin}.${tc.action}`); },
          onToolResult: (tc) => {
            log.push(`  ${tc.result?.success ? "✓" : "✗"} ${tc.plugin}.${tc.action}`);
          },
          onGateApproval: async () => autoApproveGates,
        });

        for (const p of loadedPlugins.values()) {
          if (p.destroy) await p.destroy();
        }

        const phaseResults = Object.entries(session.phaseResults)
          .map(([id, result]) => `## ${id}\n${result}`)
          .join("\n\n");

        return {
          content: [{
            type: "text" as const,
            text: `Workflow '${template.name}' complete.\n\n${log.join("\n")}\n\n--- Phase Results ---\n${phaseResults}`,
          }],
        };
      } catch (err) {
        for (const p of loadedPlugins.values()) {
          if (p.destroy) await p.destroy();
        }
        return {
          content: [{
            type: "text" as const,
            text: `Workflow error: ${err instanceof Error ? err.message : String(err)}\n\nProgress:\n${log.join("\n")}`,
          }],
          isError: true,
        };
      }
    },
  );
}
