import { describe, it, expect, vi, beforeEach } from "vitest";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerTools } from "./tools.js";

let mockCheckpointerLoad = vi.fn().mockReturnValue(null);

vi.mock("@rot-balance/core", () => ({
  Checkpointer: vi.fn().mockImplementation(() => ({
    load: (...args: unknown[]) => mockCheckpointerLoad(...args),
    save: vi.fn(),
    exists: vi.fn().mockReturnValue(false),
    clear: vi.fn(),
  })),
  Orchestrator: vi.fn().mockImplementation(() => ({
    usePlugin: vi.fn().mockReturnThis(),
    useAI: vi.fn().mockReturnThis(),
    setPolicy: vi.fn().mockReturnThis(),
    execute: vi.fn().mockResolvedValue({
      workflowId: "test-wf",
      runId: "test-run",
      status: "completed",
      startedAt: "2026-05-25T00:00:00Z",
      completedAt: "2026-05-25T00:01:00Z",
      steps: [],
    }),
    generatePlan: vi.fn().mockResolvedValue({
      id: "gen-wf",
      name: "Generated Plan",
      description: "AI-generated",
      version: "1.0.0",
      steps: [],
      onError: "rollback",
      ai: { engine: "anthropic", model: "claude-sonnet-4-20250514" },
    }),
    getPlugin: vi.fn(),
  })),
  RollbackEngine: vi.fn().mockImplementation(() => ({
    push: vi.fn(),
    execute: vi.fn().mockResolvedValue({
      clean: true,
      succeeded: 1,
      failed: 0,
      totalSteps: 1,
      errors: [],
      entries: [],
    }),
    depth: vi.fn().mockReturnValue(0),
  })),
}));

describe("registerTools", () => {
  let server: McpServer;
  let registeredTools: Map<string, { description: string; schema: unknown; handler: Function }>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockCheckpointerLoad = vi.fn().mockReturnValue(null);
    server = new McpServer({ name: "test", version: "0.1.0" });
    registeredTools = new Map();

    const originalTool = server.tool.bind(server);
    vi.spyOn(server, "tool").mockImplementation((...args: unknown[]) => {
      const name = args[0] as string;
      if (args.length === 2) {
        registeredTools.set(name, { description: "", schema: {}, handler: args[1] as Function });
      } else if (args.length === 3 && typeof args[1] === "string") {
        registeredTools.set(name, { description: args[1] as string, schema: {}, handler: args[2] as Function });
      } else if (args.length === 4) {
        registeredTools.set(name, { description: args[1] as string, schema: args[2], handler: args[3] as Function });
      }
      return {} as any;
    });

    registerTools(server);
  });

  it("registers all 7 tools", () => {
    expect(registeredTools.size).toBe(7);
    expect(registeredTools.has("status")).toBe(true);
    expect(registeredTools.has("discover")).toBe(true);
    expect(registeredTools.has("plan")).toBe(true);
    expect(registeredTools.has("apply")).toBe(true);
    expect(registeredTools.has("rollback")).toBe(true);
    expect(registeredTools.has("agent-run")).toBe(true);
    expect(registeredTools.has("agent-workflow")).toBe(true);
  });

  describe("status tool", () => {
    it("returns no-execution message when no state exists", async () => {
      const handler = registeredTools.get("status")!.handler;
      const result = await handler({});
      expect(result.content[0].text).toContain("No active or previous execution found");
    });

    it("returns formatted state when execution exists", async () => {
      mockCheckpointerLoad.mockReturnValue({
        workflowId: "wf-1",
        runId: "run-1",
        status: "completed",
        startedAt: "2026-05-25T00:00:00Z",
        completedAt: "2026-05-25T00:01:00Z",
        steps: [
          { sequence: 1, name: "step-1", status: "completed", retryCount: 0 },
        ],
      });

      const handler = registeredTools.get("status")!.handler;
      const result = await handler({});
      expect(result.content[0].text).toContain("wf-1");
      expect(result.content[0].text).toContain("completed");
      expect(result.content[0].text).toContain("step-1");
    });
  });

  describe("discover tool", () => {
    it("returns message when no plugins specified", async () => {
      const handler = registeredTools.get("discover")!.handler;
      const result = await handler({ plugins: [] });
      expect(result.content[0].text).toContain("No plugins specified");
      expect(result.content[0].text).toContain("Available");
    });

    it("handles unknown plugin gracefully", async () => {
      const handler = registeredTools.get("discover")!.handler;
      const result = await handler({ plugins: ["nonexistent"] });
      expect(result.content[0].text).toContain("error");
    });
  });

  describe("plan tool", () => {
    it("returns error for unknown AI engine", async () => {
      const handler = registeredTools.get("plan")!.handler;
      const result = await handler({
        goal: "Rotate keys",
        engine: "nonexistent",
        model: "test",
        plugins: [],
      });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("Failed to load AI engine");
    });

    it("returns error for unknown plugin", async () => {
      const handler = registeredTools.get("plan")!.handler;
      const result = await handler({
        goal: "Rotate keys",
        engine: "anthropic",
        model: "test",
        plugins: ["nonexistent"],
      });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("Failed to load plugin");
    });
  });

  describe("apply tool", () => {
    it("returns error for invalid JSON", async () => {
      const handler = registeredTools.get("apply")!.handler;
      const result = await handler({ workflow: "not-json", dryRun: false });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("Invalid workflow JSON");
    });

    it("returns dry-run validation when dryRun is true", async () => {
      const handler = registeredTools.get("apply")!.handler;
      const workflow = JSON.stringify({
        id: "test",
        name: "Test",
        description: "Test workflow",
        version: "1.0",
        steps: [],
        onError: "rollback",
        ai: { engine: "anthropic", model: "claude-sonnet-4-20250514" },
      });
      const result = await handler({ workflow, dryRun: true });
      expect(result.content[0].text).toContain("Dry-run validation passed");
    });

    it("handles workflow with unknown plugin", async () => {
      const handler = registeredTools.get("apply")!.handler;
      const workflow = JSON.stringify({
        id: "test",
        name: "Test",
        description: "Test",
        version: "1.0",
        steps: [{ sequence: 1, name: "s1", plugin: "nonexistent", action: "do", parameters: {} }],
        onError: "rollback",
        ai: { engine: "anthropic", model: "test" },
      });
      const result = await handler({ workflow, dryRun: false });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("Failed to load plugin");
    });
  });

  describe("rollback tool", () => {
    it("returns no-state message when no checkpoint exists", async () => {
      const handler = registeredTools.get("rollback")!.handler;
      const result = await handler({});
      expect(result.content[0].text).toContain("No execution state found");
    });

    it("returns run ID mismatch error", async () => {
      mockCheckpointerLoad.mockReturnValue({
        workflowId: "wf-1",
        runId: "run-1",
        status: "failed",
        startedAt: "2026-05-25T00:00:00Z",
        steps: [],
      });

      const handler = registeredTools.get("rollback")!.handler;
      const result = await handler({ runId: "wrong-run" });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("Run ID mismatch");
    });

    it("rejects rollback for completed executions", async () => {
      mockCheckpointerLoad.mockReturnValue({
        workflowId: "wf-1",
        runId: "run-1",
        status: "completed",
        startedAt: "2026-05-25T00:00:00Z",
        steps: [],
      });

      const handler = registeredTools.get("rollback")!.handler;
      const result = await handler({});
      expect(result.content[0].text).toContain("Cannot rollback");
      expect(result.content[0].text).toContain("completed");
    });

    it("returns no-steps message when no completed steps", async () => {
      mockCheckpointerLoad.mockReturnValue({
        workflowId: "wf-1",
        runId: "run-1",
        status: "failed",
        startedAt: "2026-05-25T00:00:00Z",
        steps: [{ sequence: 1, name: "s1", status: "failed", retryCount: 0 }],
      });

      const handler = registeredTools.get("rollback")!.handler;
      const result = await handler({});
      expect(result.content[0].text).toContain("No completed steps");
    });
  });

  describe("tool descriptions", () => {
    it("status has appropriate description", () => {
      expect(registeredTools.get("status")!.description).toContain("execution state");
    });

    it("discover has appropriate description", () => {
      expect(registeredTools.get("discover")!.description).toContain("Discover");
    });

    it("plan has appropriate description", () => {
      expect(registeredTools.get("plan")!.description).toContain("workflow plan");
    });

    it("apply has appropriate description", () => {
      expect(registeredTools.get("apply")!.description).toContain("Execute");
    });

    it("rollback has appropriate description", () => {
      expect(registeredTools.get("rollback")!.description).toContain("Rollback");
    });
  });
});
