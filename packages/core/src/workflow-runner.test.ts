import { describe, it, expect, vi, beforeEach } from "vitest";
import { WorkflowRunner, PhaseGateRejectedError } from "./workflow-runner.js";
import { AgentRuntime } from "./agent-runtime.js";
import type { AIEngineAdapter, GenerateParams, GenerateResult } from "./types/ai-engine.js";
import type { Plugin } from "./types/plugin.js";
import type { AgentDefinition, AgentWorkflowTemplate, WorkflowPhase } from "./types/workflow.js";

function makePlugin(name: string, actions: string[]): Plugin {
  const actionDefs: Record<string, any> = {};
  for (const a of actions) {
    actionDefs[a] = {
      name: a,
      description: `${name} ${a}`,
      inputSchema: {},
      outputSchema: {},
      idempotent: false,
      reversible: true,
      dryRunSupported: false,
    };
  }
  return {
    name,
    version: "1.0.0",
    description: `Plugin ${name}`,
    actions: actionDefs,
    initialize: vi.fn(async () => {}),
    execute: vi.fn(async () => ({ success: true, data: { result: "ok" } })),
    rollback: vi.fn(async () => async () => {}),
  };
}

function makeAgent(id: string, name: string): AgentDefinition {
  return {
    id,
    name,
    role: `${name} role`,
    icon: `[${id.toUpperCase()}]`,
    expertise: [id],
    systemPrompt: `You are the ${name}.`,
    guidelines: ["Be concise"],
  };
}

let responseIndex = 0;
let responses: Array<Partial<GenerateResult>> = [];

function makeAdapter(resps: Array<Partial<GenerateResult>>): AIEngineAdapter {
  responseIndex = 0;
  responses = resps;
  const generateFn = async (_params: GenerateParams): Promise<GenerateResult> => {
    const resp = responses[responseIndex] ?? responses[responses.length - 1];
    responseIndex++;
    return {
      content: resp.content ?? "",
      usage: { inputTokens: 10, outputTokens: 20 },
      model: "mock-model",
      latencyMs: 100,
      cached: false,
      toolCalls: resp.toolCalls,
      stopReason: resp.stopReason ?? "end_turn",
    };
  };
  return {
    name: "mock",
    models: ["mock-model"],
    generate: vi.fn(generateFn) as AIEngineAdapter["generate"],
    stream: vi.fn(async function* () {
      yield { type: "done" as const, content: "" };
    }),
    healthCheck: vi.fn(async () => ({ ok: true, latencyMs: 10 })),
  };
}

const aiConfig = { engine: "mock", model: "mock-model" };
const agents: Record<string, AgentDefinition> = {
  pm: makeAgent("pm", "Product Manager"),
  architect: makeAgent("architect", "Cloud Architect"),
  security: makeAgent("security", "Security Engineer"),
  qa: makeAgent("qa", "QA Engineer"),
};

function makeTemplate(phases: WorkflowPhase[]): AgentWorkflowTemplate {
  return {
    id: "test-workflow",
    name: "Test Workflow",
    description: "Test workflow template",
    version: "1",
    phases,
    agents,
    ai: aiConfig,
    onError: "rollback",
  };
}

describe("WorkflowRunner", () => {
  let plugins: Map<string, Plugin>;

  beforeEach(() => {
    plugins = new Map([
      ["aws", makePlugin("aws", ["list-keys", "create-key"])],
      ["github", makePlugin("github", ["update-secret"])],
    ]);
    responseIndex = 0;
  });

  describe("single-phase workflow", () => {
    it("runs a single agent in one phase", async () => {
      const adapter = makeAdapter([
        { content: "Requirements defined: rotate all AWS keys.", stopReason: "end_turn" },
      ]);
      const runtime = new AgentRuntime(plugins, adapter, aiConfig);
      const runner = new WorkflowRunner(runtime);

      const template = makeTemplate([{
        id: "analysis",
        name: "Analysis",
        description: "Define requirements",
        agents: ["pm"],
      }]);

      const session = await runner.run(template, "Rotate AWS keys");

      expect(session.completedAt).toBeDefined();
      expect(session.phaseResults.analysis).toContain("Requirements defined");
    });
  });

  describe("multi-phase workflow", () => {
    it("runs phases sequentially, passing context forward", async () => {
      const adapter = makeAdapter([
        { content: "PM: Requirements are clear.", stopReason: "end_turn" },
        { content: "Architect: Technical plan ready.", stopReason: "end_turn" },
        { content: "QA: Plan validated.", stopReason: "end_turn" },
      ]);
      const runtime = new AgentRuntime(plugins, adapter, aiConfig);
      const runner = new WorkflowRunner(runtime);

      const template = makeTemplate([
        { id: "analysis", name: "Analysis", description: "Requirements", agents: ["pm"], gate: { type: "auto" } },
        { id: "planning", name: "Planning", description: "Technical design", agents: ["architect"], gate: { type: "auto" } },
        { id: "review", name: "Review", description: "Validation", agents: ["qa"] },
      ]);

      const session = await runner.run(template, "Rotate keys");

      expect(Object.keys(session.phaseResults)).toEqual(["analysis", "planning", "review"]);
      expect(session.phaseResults.analysis).toContain("PM");
      expect(session.phaseResults.planning).toContain("Architect");
      expect(session.phaseResults.review).toContain("QA");
    });
  });

  describe("multi-agent phase", () => {
    it("runs multiple agents in a single phase", async () => {
      const adapter = makeAdapter([
        { content: "Architect: Use AWS Secrets Manager.", stopReason: "end_turn" },
        { content: "Security: Ensure encryption at rest.", stopReason: "end_turn" },
      ]);
      const runtime = new AgentRuntime(plugins, adapter, aiConfig);
      const runner = new WorkflowRunner(runtime);

      const template = makeTemplate([{
        id: "planning",
        name: "Planning",
        description: "Design",
        agents: ["architect", "security"],
      }]);

      const session = await runner.run(template, "Plan key rotation");

      expect(session.phaseResults.planning).toContain("[architect]");
      expect(session.phaseResults.planning).toContain("[security]");
    });
  });

  describe("phase gates", () => {
    it("auto gate passes through", async () => {
      const adapter = makeAdapter([
        { content: "Phase 1 done.", stopReason: "end_turn" },
        { content: "Phase 2 done.", stopReason: "end_turn" },
      ]);
      const runtime = new AgentRuntime(plugins, adapter, aiConfig);
      const runner = new WorkflowRunner(runtime);

      const template = makeTemplate([
        { id: "p1", name: "Phase 1", description: "First", agents: ["pm"], gate: { type: "auto" } },
        { id: "p2", name: "Phase 2", description: "Second", agents: ["architect"] },
      ]);

      const session = await runner.run(template, "Go");
      expect(session.phaseResults.p1).toBeDefined();
      expect(session.phaseResults.p2).toBeDefined();
    });

    it("approval gate calls onGateApproval", async () => {
      const onGateApproval = vi.fn(async () => true);
      const adapter = makeAdapter([
        { content: "Ready for review.", stopReason: "end_turn" },
        { content: "Executing.", stopReason: "end_turn" },
      ]);
      const runtime = new AgentRuntime(plugins, adapter, aiConfig);
      const runner = new WorkflowRunner(runtime);

      const template = makeTemplate([
        { id: "p1", name: "Phase 1", description: "First", agents: ["pm"], gate: { type: "approval", approver: "user" } },
        { id: "p2", name: "Phase 2", description: "Second", agents: ["architect"] },
      ]);

      const session = await runner.run(template, "Go", { onGateApproval });

      expect(onGateApproval).toHaveBeenCalledTimes(1);
      expect(session.phaseResults.p2).toBeDefined();
    });

    it("approval gate rejection halts workflow", async () => {
      const onGateApproval = vi.fn(async () => false);
      const adapter = makeAdapter([
        { content: "Done with phase 1.", stopReason: "end_turn" },
      ]);
      const runtime = new AgentRuntime(plugins, adapter, aiConfig);
      const runner = new WorkflowRunner(runtime);

      const template = makeTemplate([
        { id: "p1", name: "Phase 1", description: "First", agents: ["pm"], gate: { type: "approval" } },
        { id: "p2", name: "Phase 2", description: "Second", agents: ["architect"] },
      ]);

      await expect(
        runner.run(template, "Go", { onGateApproval }),
      ).rejects.toThrow(PhaseGateRejectedError);
    });

    it("condition gate passes when condition met", async () => {
      const adapter = makeAdapter([
        { content: "All checks passed successfully.", stopReason: "end_turn" },
        { content: "Executing.", stopReason: "end_turn" },
      ]);
      const runtime = new AgentRuntime(plugins, adapter, aiConfig);
      const runner = new WorkflowRunner(runtime);

      const template = makeTemplate([
        { id: "p1", name: "Phase 1", description: "Check", agents: ["qa"], gate: { type: "condition", condition: "passed" } },
        { id: "p2", name: "Phase 2", description: "Execute", agents: ["architect"] },
      ]);

      const session = await runner.run(template, "Validate");
      expect(session.phaseResults.p2).toBeDefined();
    });

    it("condition gate rejects when condition not met", async () => {
      const adapter = makeAdapter([
        { content: "Critical failures found.", stopReason: "end_turn" },
      ]);
      const runtime = new AgentRuntime(plugins, adapter, aiConfig);
      const runner = new WorkflowRunner(runtime);

      const template = makeTemplate([
        { id: "p1", name: "Phase 1", description: "Check", agents: ["qa"], gate: { type: "condition", condition: "passed" } },
        { id: "p2", name: "Phase 2", description: "Execute", agents: ["architect"] },
      ]);

      await expect(
        runner.run(template, "Validate"),
      ).rejects.toThrow(PhaseGateRejectedError);
    });
  });

  describe("callbacks", () => {
    it("calls onPhaseStart and onPhaseComplete", async () => {
      const onPhaseStart = vi.fn();
      const onPhaseComplete = vi.fn();
      const adapter = makeAdapter([
        { content: "Done.", stopReason: "end_turn" },
      ]);
      const runtime = new AgentRuntime(plugins, adapter, aiConfig);
      const runner = new WorkflowRunner(runtime);

      const template = makeTemplate([
        { id: "p1", name: "Phase 1", description: "Only phase", agents: ["pm"] },
      ]);

      await runner.run(template, "Go", { onPhaseStart, onPhaseComplete });

      expect(onPhaseStart).toHaveBeenCalledTimes(1);
      expect(onPhaseStart.mock.calls[0][0].id).toBe("p1");
      expect(onPhaseComplete).toHaveBeenCalledTimes(1);
      expect(onPhaseComplete.mock.calls[0][1]).toContain("Done.");
    });
  });

  describe("error handling", () => {
    it("throws when agent not found in template", async () => {
      const adapter = makeAdapter([]);
      const runtime = new AgentRuntime(plugins, adapter, aiConfig);
      const runner = new WorkflowRunner(runtime);

      const template = makeTemplate([
        { id: "p1", name: "Phase 1", description: "Ghost agent", agents: ["nonexistent"] },
      ]);

      await expect(
        runner.run(template, "Go"),
      ).rejects.toThrow("Agent 'nonexistent' not found");
    });
  });
});
