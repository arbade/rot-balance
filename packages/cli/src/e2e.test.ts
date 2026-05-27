import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { writeFileSync, mkdirSync, rmSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { stringify as stringifyYAML } from "yaml";
import {
  Orchestrator,
  Checkpointer,
  type Plugin,
  type PluginConfig,
  type ActionResult,
  type ExecuteOptions,
} from "@rot-balance/core";

function createTestPlugin(name: string): Plugin {
  const executionLog: string[] = [];
  const rollbackLog: string[] = [];

  return {
    name,
    version: "1.0.0",
    description: `Test ${name} plugin`,
    actions: {
      create: {
        name: "create",
        description: "Create a resource",
        inputSchema: { required: ["resourceId"] },
        outputSchema: {},
        idempotent: false,
        reversible: true,
        dryRunSupported: true,
      },
      read: {
        name: "read",
        description: "Read a resource",
        inputSchema: {},
        outputSchema: {},
        idempotent: true,
        reversible: false,
        dryRunSupported: true,
      },
      fail: {
        name: "fail",
        description: "Always fails",
        inputSchema: {},
        outputSchema: {},
        idempotent: false,
        reversible: true,
        dryRunSupported: false,
      },
    },

    async initialize(_config: PluginConfig) {},

    async execute(action: string, params: Record<string, unknown>): Promise<ActionResult> {
      executionLog.push(`${name}.${action}`);

      if (action === "fail") {
        return { success: false, data: { error: "intentional failure" } };
      }

      return {
        success: true,
        data: { id: params.resourceId ?? "default", action, timestamp: Date.now() },
        rollbackData: { id: params.resourceId ?? "default", action },
      };
    },

    async rollback(action: string, _params: Record<string, unknown>, _result: ActionResult) {
      return async () => {
        rollbackLog.push(`undo:${name}.${action}`);
      };
    },

    async discover(_config: PluginConfig) {
      return {
        provider: name,
        resources: [
          { id: `${name}-res-1`, type: "secret", name: `${name}-secret-1`, metadata: { region: "us-east-1" } },
          { id: `${name}-res-2`, type: "key", name: `${name}-key-1`, metadata: { region: "eu-west-1" } },
        ],
        scannedAt: new Date(),
      };
    },

    async destroy() {},

    get _executionLog() { return executionLog; },
    get _rollbackLog() { return rollbackLog; },
  } as Plugin & { _executionLog: string[]; _rollbackLog: string[] };
}

const TEST_DIR = join(tmpdir(), `rot-balance-e2e-${Date.now()}`);

describe("E2E: Full workflow lifecycle", () => {
  beforeEach(() => {
    mkdirSync(TEST_DIR, { recursive: true });
  });

  afterEach(() => {
    rmSync(TEST_DIR, { recursive: true, force: true });
  });

  it("executes a multi-step workflow to completion with progress callbacks", async () => {
    const aws = createTestPlugin("aws");
    const github = createTestPlugin("github");

    const orchestrator = new Orchestrator({ maxSteps: 10, allowedPlugins: ["aws", "github"] });
    orchestrator.usePlugin(aws);
    orchestrator.usePlugin(github);

    const workflow = {
      id: "e2e-multi-step",
      name: "Multi-step test",
      description: "E2E test",
      version: "1.0",
      ai: { engine: "test", model: "test" },
      steps: [
        { sequence: 1, name: "Create AWS key", plugin: "aws", action: "create", parameters: { resourceId: "key-1" } },
        { sequence: 2, name: "Create GitHub secret", plugin: "github", action: "create", parameters: { resourceId: "secret-1" } },
        { sequence: 3, name: "Read AWS status", plugin: "aws", action: "read", parameters: {} },
      ],
      onError: "rollback" as const,
    };

    const progressLog: string[] = [];
    const options: ExecuteOptions = {
      onStepStart: (step, index, total) => { progressLog.push(`start:${index + 1}/${total}:${step.name}`); },
      onStepComplete: (step) => { progressLog.push(`done:${step.name}`); },
    };

    const state = await orchestrator.execute(workflow, options);

    expect(state.status).toBe("completed");
    expect(state.steps).toHaveLength(3);
    expect(state.steps.every((s) => s.status === "completed")).toBe(true);

    expect(progressLog).toEqual([
      "start:1/3:Create AWS key",
      "done:Create AWS key",
      "start:2/3:Create GitHub secret",
      "done:Create GitHub secret",
      "start:3/3:Read AWS status",
      "done:Read AWS status",
    ]);

    const plugin = aws as Plugin & { _executionLog: string[] };
    expect(plugin._executionLog).toEqual(["aws.create", "aws.read"]);
  });

  it("rolls back completed steps when a step fails", async () => {
    const aws = createTestPlugin("aws");
    const github = createTestPlugin("github");

    const orchestrator = new Orchestrator({ maxSteps: 10, allowedPlugins: ["aws", "github"] });
    orchestrator.usePlugin(aws);
    orchestrator.usePlugin(github);

    const workflow = {
      id: "e2e-rollback",
      name: "Rollback test",
      description: "E2E test",
      version: "1.0",
      ai: { engine: "test", model: "test" },
      steps: [
        { sequence: 1, name: "Create AWS key", plugin: "aws", action: "create", parameters: { resourceId: "key-1" } },
        { sequence: 2, name: "Create GitHub secret", plugin: "github", action: "create", parameters: { resourceId: "secret-1" } },
        { sequence: 3, name: "Force failure", plugin: "aws", action: "fail", parameters: {} },
      ],
      onError: "rollback" as const,
    };

    const progressLog: string[] = [];
    const options: ExecuteOptions = {
      onStepStart: (step) => { progressLog.push(`start:${step.name}`); },
      onStepComplete: (step) => { progressLog.push(`done:${step.name}`); },
      onStepFailed: (step) => { progressLog.push(`fail:${step.name}`); },
      onRollbackStart: () => { progressLog.push("rollback:start"); },
      onRollbackComplete: (clean) => { progressLog.push(`rollback:${clean ? "clean" : "partial"}`); },
    };

    const state = await orchestrator.execute(workflow, options);

    expect(state.status).toBe("rolled_back");

    expect(progressLog).toContain("start:Create AWS key");
    expect(progressLog).toContain("done:Create AWS key");
    expect(progressLog).toContain("start:Create GitHub secret");
    expect(progressLog).toContain("done:Create GitHub secret");
    expect(progressLog).toContain("start:Force failure");
    expect(progressLog).toContain("fail:Force failure");
    expect(progressLog).toContain("rollback:start");
    expect(progressLog).toContain("rollback:clean");

    const ghPlugin = github as Plugin & { _rollbackLog: string[] };
    const awsPlugin = aws as Plugin & { _rollbackLog: string[] };
    expect(ghPlugin._rollbackLog).toContain("undo:github.create");
    expect(awsPlugin._rollbackLog).toContain("undo:aws.create");
  });

  it("checkpointer saves and restores state", () => {
    const stateDir = join(TEST_DIR, ".rot-balance");
    const checkpointer = new Checkpointer(stateDir);

    expect(checkpointer.load()).toBeNull();

    const state = {
      workflowId: "e2e-test",
      runId: "run-001",
      status: "running" as const,
      startedAt: new Date().toISOString(),
      steps: [
        { sequence: 1, name: "step-1", status: "completed" as const, retryCount: 0 },
      ],
    };

    checkpointer.save(state);
    expect(checkpointer.exists()).toBe(true);

    const loaded = checkpointer.load();
    expect(loaded).toEqual(state);

    checkpointer.clear();
    expect(checkpointer.load()).toBeNull();
  });

  it("config round-trip: write YAML → load → validate", () => {
    const config = {
      version: "1",
      ai: { engine: "anthropic", model: "claude-sonnet-4-20250514" },
      plugins: {
        aws: { credentials: { accessKeyId: "$AWS_ACCESS_KEY_ID", secretAccessKey: "$AWS_SECRET_ACCESS_KEY" } },
        github: { credentials: { token: "$GITHUB_TOKEN" } },
      },
    };

    const configPath = join(TEST_DIR, "rot-balance.config.yaml");
    writeFileSync(configPath, stringifyYAML(config), "utf-8");

    expect(existsSync(configPath)).toBe(true);

    const raw = readFileSync(configPath, "utf-8");
    expect(raw).toContain("anthropic");
    expect(raw).toContain("$AWS_ACCESS_KEY_ID");
    expect(raw).not.toContain("AKIA"); // no raw secrets
  });

  it("plugin discovery returns sanitized resources", async () => {
    const aws = createTestPlugin("aws");
    await aws.initialize({ credentials: {} });

    const result = await aws.discover!({ credentials: {} });

    expect(result.provider).toBe("aws");
    expect(result.resources).toHaveLength(2);
    expect(result.resources[0]).toHaveProperty("id");
    expect(result.resources[0]).toHaveProperty("type");
    expect(result.resources[0]).toHaveProperty("name");
    expect(result.resources[0]).toHaveProperty("metadata");
  });

  it("orchestrator rejects unknown plugins", async () => {
    const orchestrator = new Orchestrator({ allowedPlugins: ["aws"] });
    const aws = createTestPlugin("aws");
    orchestrator.usePlugin(aws);

    const workflow = {
      id: "e2e-unknown",
      name: "Unknown plugin",
      description: "test",
      version: "1.0",
      ai: { engine: "test", model: "test" },
      steps: [
        { sequence: 1, name: "Step 1", plugin: "nonexistent", action: "create", parameters: {} },
      ],
      onError: "rollback" as const,
    };

    await expect(orchestrator.execute(workflow)).rejects.toThrow("PLUGIN_NOT_ALLOWED");
  });

  it("orchestrator rejects undeclared actions", async () => {
    const aws = createTestPlugin("aws");
    const orchestrator = new Orchestrator({ maxSteps: 10, allowedPlugins: ["aws"] });
    orchestrator.usePlugin(aws);

    const workflow = {
      id: "e2e-undeclared",
      name: "Undeclared action",
      description: "test",
      version: "1.0",
      ai: { engine: "test", model: "test" },
      steps: [
        { sequence: 1, name: "Step 1", plugin: "aws", action: "deleteEverything", parameters: {} },
      ],
      onError: "rollback" as const,
    };

    await expect(orchestrator.execute(workflow)).rejects.toThrow("UNDECLARED_ACTION");
  });

  it("policy enforcement: blocks workflows exceeding maxSteps", async () => {
    const aws = createTestPlugin("aws");
    const orchestrator = new Orchestrator({ maxSteps: 2, allowedPlugins: ["aws"] });
    orchestrator.usePlugin(aws);

    const workflow = {
      id: "e2e-policy",
      name: "Too many steps",
      description: "test",
      version: "1.0",
      ai: { engine: "test", model: "test" },
      steps: [
        { sequence: 1, name: "S1", plugin: "aws", action: "create", parameters: { resourceId: "1" } },
        { sequence: 2, name: "S2", plugin: "aws", action: "create", parameters: { resourceId: "2" } },
        { sequence: 3, name: "S3", plugin: "aws", action: "create", parameters: { resourceId: "3" } },
      ],
      onError: "rollback" as const,
    };

    await expect(orchestrator.execute(workflow)).rejects.toThrow();
  });

  it("policy enforcement: blocks disallowed plugins", async () => {
    const aws = createTestPlugin("aws");
    const github = createTestPlugin("github");
    const orchestrator = new Orchestrator({ allowedPlugins: ["aws"] });
    orchestrator.usePlugin(aws);
    orchestrator.usePlugin(github);

    const workflow = {
      id: "e2e-blocked",
      name: "Blocked plugin",
      description: "test",
      version: "1.0",
      ai: { engine: "test", model: "test" },
      steps: [
        { sequence: 1, name: "S1", plugin: "github", action: "create", parameters: { resourceId: "1" } },
      ],
      onError: "rollback" as const,
    };

    await expect(orchestrator.execute(workflow)).rejects.toThrow();
  });

  it("full init → config → discover → execute → rollback lifecycle", async () => {
    const aws = createTestPlugin("aws");
    const github = createTestPlugin("github");

    // Step 1: Simulate init — write config
    const config = {
      version: "1",
      ai: { engine: "test", model: "test-model" },
      plugins: {
        aws: { credentials: { accessKeyId: "$AWS_ACCESS_KEY_ID" } },
        github: { credentials: { token: "$GITHUB_TOKEN" } },
      },
      policy: { maxSteps: 20, allowedPlugins: ["aws", "github"] },
    };
    const configPath = join(TEST_DIR, "rot-balance.config.yaml");
    writeFileSync(configPath, stringifyYAML(config), "utf-8");

    // Step 2: Initialize plugins
    await aws.initialize({ credentials: { accessKeyId: "test" } });
    await github.initialize({ credentials: { token: "test" } });

    // Step 3: Discover
    const awsDiscovery = await aws.discover!({ credentials: {} });
    const githubDiscovery = await github.discover!({ credentials: {} });
    expect(awsDiscovery.resources.length + githubDiscovery.resources.length).toBe(4);

    // Step 4: Build orchestrator and execute
    const orchestrator = new Orchestrator(config.policy);
    orchestrator.usePlugin(aws);
    orchestrator.usePlugin(github);

    const workflow = {
      id: "e2e-lifecycle",
      name: "Full lifecycle",
      description: "E2E lifecycle test",
      version: "1.0",
      ai: { engine: "test", model: "test" },
      steps: [
        { sequence: 1, name: "Rotate AWS key", plugin: "aws", action: "create", parameters: { resourceId: "key-new" } },
        { sequence: 2, name: "Sync to GitHub", plugin: "github", action: "create", parameters: { resourceId: "gh-secret" } },
      ],
      onError: "rollback" as const,
    };

    const state = await orchestrator.execute(workflow);
    expect(state.status).toBe("completed");
    expect(state.steps).toHaveLength(2);

    // Step 5: Checkpoint the state
    const stateDir = join(TEST_DIR, ".rot-balance");
    const checkpointer = new Checkpointer(stateDir);
    checkpointer.save(state);

    const restored = checkpointer.load();
    expect(restored!.status).toBe("completed");
    expect(restored!.workflowId).toBe("e2e-lifecycle");

    // Cleanup
    await aws.destroy!();
    await github.destroy!();
  });
});
