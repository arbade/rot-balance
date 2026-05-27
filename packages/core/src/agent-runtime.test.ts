import { describe, it, expect, vi, beforeEach } from "vitest";
import { AgentRuntime, AgentPermissionError, AgentToolCallError, AgentMaxTurnsError } from "./agent-runtime.js";
import type { AIEngineAdapter, GenerateResult, GenerateParams, ToolDefinition } from "./types/ai-engine.js";
import type { Plugin, ActionResult } from "./types/plugin.js";
import type { AgentDefinition, AgentSessionState } from "./types/workflow.js";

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
    execute: vi.fn(async (_action: string, _params: Record<string, unknown>) => ({
      success: true,
      data: { result: "ok" },
    })),
    rollback: vi.fn(async () => async () => {}),
  };
}

function makeAgent(overrides?: Partial<AgentDefinition>): AgentDefinition {
  return {
    id: "test-agent",
    name: "Test Agent",
    role: "Testing",
    icon: "[TEST]",
    expertise: ["testing"],
    systemPrompt: "You are a test agent.",
    guidelines: ["Be concise"],
    ...overrides,
  };
}

function makeSession(): AgentSessionState {
  return {
    sessionId: "test-session",
    activeAgent: "",
    turns: [],
    phaseResults: {},
    startedAt: new Date().toISOString(),
  };
}

function makeAdapter(responses: Array<Partial<GenerateResult>>): AIEngineAdapter {
  let callIndex = 0;
  const generateFn = async (_params: GenerateParams): Promise<GenerateResult> => {
    const resp = responses[callIndex] ?? responses[responses.length - 1];
    callIndex++;
    return {
      content: resp.content ?? "",
      usage: resp.usage ?? { inputTokens: 10, outputTokens: 20 },
      model: resp.model ?? "mock-model",
      latencyMs: resp.latencyMs ?? 100,
      cached: resp.cached ?? false,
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

describe("AgentRuntime", () => {
  let awsPlugin: Plugin;
  let githubPlugin: Plugin;
  let plugins: Map<string, Plugin>;

  beforeEach(() => {
    awsPlugin = makePlugin("aws", ["list-keys", "create-key", "delete-key"]);
    githubPlugin = makePlugin("github", ["update-secret", "list-repos"]);
    plugins = new Map([["aws", awsPlugin], ["github", githubPlugin]]);
  });

  describe("buildToolsForAgent", () => {
    it("builds tools from all plugins when no restrictions", () => {
      const adapter = makeAdapter([]);
      const runtime = new AgentRuntime(plugins, adapter, aiConfig);
      const agent = makeAgent();
      const tools = runtime.buildToolsForAgent(agent);
      expect(tools).toHaveLength(5);
      expect(tools.map((t) => t.name)).toContain("aws.list-keys");
      expect(tools.map((t) => t.name)).toContain("github.update-secret");
    });

    it("filters by allowedPlugins", () => {
      const adapter = makeAdapter([]);
      const runtime = new AgentRuntime(plugins, adapter, aiConfig);
      const agent = makeAgent({ allowedPlugins: ["aws"] });
      const tools = runtime.buildToolsForAgent(agent);
      expect(tools.every((t) => t.name.startsWith("aws."))).toBe(true);
      expect(tools).toHaveLength(3);
    });

    it("filters by allowedActions", () => {
      const adapter = makeAdapter([]);
      const runtime = new AgentRuntime(plugins, adapter, aiConfig);
      const agent = makeAgent({
        allowedActions: { aws: ["list-keys"], github: ["list-repos"] },
      });
      const tools = runtime.buildToolsForAgent(agent);
      expect(tools).toHaveLength(2);
      expect(tools.map((t) => t.name)).toEqual(["aws.list-keys", "github.list-repos"]);
    });
  });

  describe("runTurn", () => {
    it("returns text response when no tool calls", async () => {
      const adapter = makeAdapter([{
        content: "Here is my analysis.",
        stopReason: "end_turn",
      }]);
      const runtime = new AgentRuntime(plugins, adapter, aiConfig);
      const session = makeSession();
      const turn = await runtime.runTurn(makeAgent(), session, "Analyze this");

      expect(turn.role).toBe("agent");
      expect(turn.content).toBe("Here is my analysis.");
      expect(turn.toolCalls).toBeUndefined();
      expect(session.turns).toHaveLength(2);
    });

    it("executes tool calls and feeds results back", async () => {
      const adapter = makeAdapter([
        {
          content: "Let me check AWS keys.",
          stopReason: "tool_use",
          toolCalls: [{
            id: "tc1",
            name: "aws.list-keys",
            input: { userId: "admin" },
          }],
        },
        {
          content: "Found 3 keys for admin.",
          stopReason: "end_turn",
        },
      ]);
      const runtime = new AgentRuntime(plugins, adapter, aiConfig);
      const session = makeSession();
      const turn = await runtime.runTurn(makeAgent(), session, "List AWS keys");

      expect(awsPlugin.execute).toHaveBeenCalledWith("list-keys", { userId: "admin" });
      expect(session.turns.length).toBeGreaterThanOrEqual(2);
      const lastTurn = session.turns[session.turns.length - 1];
      expect(lastTurn.content).toBe("Found 3 keys for admin.");
    });

    it("handles tool call failures gracefully", async () => {
      const failPlugin = makePlugin("aws", ["list-keys"]);
      (failPlugin.execute as any).mockRejectedValueOnce(new Error("AWS timeout"));
      const failPlugins = new Map([["aws", failPlugin]]);

      const adapter = makeAdapter([
        {
          content: "",
          stopReason: "tool_use",
          toolCalls: [{ id: "tc1", name: "aws.list-keys", input: {} }],
        },
        {
          content: "The tool call failed.",
          stopReason: "end_turn",
        },
      ]);
      const runtime = new AgentRuntime(failPlugins, adapter, aiConfig);
      const session = makeSession();
      const turn = await runtime.runTurn(makeAgent(), session, "Check keys");

      const agentTurns = session.turns.filter((t) => t.role === "agent");
      const toolCallTurn = agentTurns.find((t) => t.toolCalls && t.toolCalls.length > 0);
      expect(toolCallTurn?.toolCalls?.[0].result?.success).toBe(false);
    });

    it("calls onToolCall and onToolResult callbacks", async () => {
      const onToolCall = vi.fn();
      const onToolResult = vi.fn();

      const adapter = makeAdapter([
        {
          content: "",
          stopReason: "tool_use",
          toolCalls: [{ id: "tc1", name: "aws.list-keys", input: {} }],
        },
        { content: "Done.", stopReason: "end_turn" },
      ]);
      const runtime = new AgentRuntime(plugins, adapter, aiConfig);
      const session = makeSession();

      await runtime.runTurn(makeAgent(), session, "Go", { onToolCall, onToolResult });

      expect(onToolCall).toHaveBeenCalledTimes(1);
      expect(onToolResult).toHaveBeenCalledTimes(1);
      expect(onToolResult.mock.calls[0][0].result?.success).toBe(true);
    });

    it("respects maxToolCalls limit", async () => {
      const adapter = makeAdapter([
        {
          content: "",
          stopReason: "tool_use",
          toolCalls: [
            { id: "tc1", name: "aws.list-keys", input: {} },
            { id: "tc2", name: "aws.create-key", input: {} },
            { id: "tc3", name: "aws.delete-key", input: {} },
          ],
        },
      ]);
      const runtime = new AgentRuntime(plugins, adapter, aiConfig);
      const session = makeSession();

      const turn = await runtime.runTurn(makeAgent(), session, "Do everything", { maxToolCalls: 2 });

      expect(awsPlugin.execute).toHaveBeenCalledTimes(2);
    });
  });

  describe("runAgent", () => {
    it("runs a single-turn agent", async () => {
      const adapter = makeAdapter([{
        content: "Task complete.",
        stopReason: "end_turn",
      }]);
      const runtime = new AgentRuntime(plugins, adapter, aiConfig);
      const session = makeSession();
      const turns = await runtime.runAgent(makeAgent(), session, "Do something");

      expect(turns).toHaveLength(1);
      expect(turns[0].content).toBe("Task complete.");
      expect(session.activeAgent).toBe("test-agent");
    });

    it("runs multi-turn agent with tool calls", async () => {
      const adapter = makeAdapter([
        {
          content: "Checking...",
          stopReason: "tool_use",
          toolCalls: [{ id: "tc1", name: "aws.list-keys", input: {} }],
        },
        {
          content: "All done.",
          stopReason: "end_turn",
        },
      ]);
      const runtime = new AgentRuntime(plugins, adapter, aiConfig);
      const session = makeSession();
      const turns = await runtime.runAgent(makeAgent(), session, "Check AWS");

      expect(turns.length).toBeGreaterThanOrEqual(1);
    });

    it("throws AgentMaxTurnsError when limit reached", async () => {
      const adapter = makeAdapter([
        {
          content: "Still working...",
          stopReason: "tool_use",
          toolCalls: [{ id: "tc1", name: "aws.list-keys", input: {} }],
        },
      ]);
      const runtime = new AgentRuntime(plugins, adapter, aiConfig);
      const session = makeSession();

      await expect(
        runtime.runAgent(makeAgent(), session, "Infinite loop", { maxTurns: 2 }),
      ).rejects.toThrow(AgentMaxTurnsError);
    });
  });

  describe("handoff", () => {
    it("transfers context between agents", async () => {
      const adapter = makeAdapter([{
        content: "I've taken over. Here's my analysis.",
        stopReason: "end_turn",
      }]);
      const runtime = new AgentRuntime(plugins, adapter, aiConfig);
      const session = makeSession();

      const agents: Record<string, AgentDefinition> = {
        pm: makeAgent({ id: "pm", name: "PM" }),
        architect: makeAgent({ id: "architect", name: "Architect" }),
      };

      const turns = await runtime.handoff(
        session,
        { from: "pm", to: "architect", reason: "Need technical review", context: "Requirements are defined" },
        agents,
      );

      expect(turns).toHaveLength(1);
      const systemTurn = session.turns.find((t) => t.role === "system");
      expect(systemTurn?.content).toContain("Handoff from pm to architect");
    });

    it("throws when target agent not found", async () => {
      const adapter = makeAdapter([]);
      const runtime = new AgentRuntime(plugins, adapter, aiConfig);
      const session = makeSession();

      await expect(
        runtime.handoff(
          session,
          { from: "pm", to: "nonexistent", reason: "test", context: "test" },
          {},
        ),
      ).rejects.toThrow("Handoff target agent 'nonexistent' not found");
    });
  });

  describe("permission enforcement", () => {
    it("rejects tool calls to disallowed plugins", async () => {
      const adapter = makeAdapter([
        {
          content: "",
          stopReason: "tool_use",
          toolCalls: [{ id: "tc1", name: "github.update-secret", input: {} }],
        },
        { content: "Failed.", stopReason: "end_turn" },
      ]);
      const runtime = new AgentRuntime(plugins, adapter, aiConfig);
      const session = makeSession();
      const agent = makeAgent({ allowedPlugins: ["aws"] });

      const turn = await runtime.runTurn(agent, session, "Update GitHub secret");

      const agentTurns = session.turns.filter((t) => t.toolCalls?.length);
      const tc = agentTurns[0]?.toolCalls?.[0];
      expect(tc?.result?.success).toBe(false);
      expect(JSON.stringify(tc?.result?.data)).toContain("not allowed");
    });

    it("rejects tool calls to disallowed actions", async () => {
      const adapter = makeAdapter([
        {
          content: "",
          stopReason: "tool_use",
          toolCalls: [{ id: "tc1", name: "aws.delete-key", input: {} }],
        },
        { content: "Failed.", stopReason: "end_turn" },
      ]);
      const runtime = new AgentRuntime(plugins, adapter, aiConfig);
      const session = makeSession();
      const agent = makeAgent({ allowedActions: { aws: ["list-keys"] } });

      const turn = await runtime.runTurn(agent, session, "Delete key");

      const agentTurns = session.turns.filter((t) => t.toolCalls?.length);
      const tc = agentTurns[0]?.toolCalls?.[0];
      expect(tc?.result?.success).toBe(false);
    });
  });

  describe("createSession", () => {
    it("creates a new session with unique ID", () => {
      const adapter = makeAdapter([]);
      const runtime = new AgentRuntime(plugins, adapter, aiConfig);
      const session = runtime.createSession("test-workflow");

      expect(session.sessionId).toMatch(/^session-/);
      expect(session.workflowTemplateId).toBe("test-workflow");
      expect(session.turns).toEqual([]);
      expect(session.phaseResults).toEqual({});
    });
  });
});
