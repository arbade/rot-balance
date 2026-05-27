import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { existsSync, readFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const mockLoadConfig = vi.fn();
const mockBuildOrchestrator = vi.fn();

vi.mock("../config.js", () => ({
  loadConfig: (...args: unknown[]) => mockLoadConfig(...args),
  resolveAIConfig: (block: unknown) => block,
}));

vi.mock("../loader.js", () => ({
  buildOrchestrator: (...args: unknown[]) => mockBuildOrchestrator(...args),
}));

vi.mock("../ui/spinner.js", () => ({
  withSpinner: async (_text: string, fn: () => Promise<unknown>) => fn(),
}));

vi.mock("../ui/prompts.js", () => ({
  promptGoal: vi.fn().mockResolvedValue("rotate all AWS keys"),
  promptConfirmation: vi.fn().mockResolvedValue(true),
}));

import { handlePlan } from "./plan.js";

const TEST_DIR = join(tmpdir(), `rot-balance-plan-test-${Date.now()}`);

beforeEach(() => {
  mkdirSync(TEST_DIR, { recursive: true });
  mkdirSync(join(TEST_DIR, ".rot-balance"), { recursive: true });
});

afterEach(() => {
  rmSync(TEST_DIR, { recursive: true, force: true });
  mockLoadConfig.mockReset();
  mockBuildOrchestrator.mockReset();
});

describe("handlePlan — template mode", () => {
  let consoleOutput: string[];
  const originalLog = console.log;
  let originalCwd: typeof process.cwd;

  beforeEach(() => {
    consoleOutput = [];
    console.log = (...args: unknown[]) => {
      consoleOutput.push(args.map(String).join(" "));
    };
    originalCwd = process.cwd;
    process.cwd = () => TEST_DIR;
  });

  afterEach(() => {
    console.log = originalLog;
    process.cwd = originalCwd;
  });

  it("loads a template from local workflows directory", async () => {
    const workflowDir = join(TEST_DIR, "workflows");
    mkdirSync(workflowDir, { recursive: true });

    const template = {
      name: "test-workflow",
      description: "A test workflow",
      version: "1",
      onError: "rollback",
      steps: [
        {
          sequence: 1,
          name: "Test Step",
          plugin: "aws",
          action: "create-access-key",
          parameters: {},
          dependsOn: [],
        },
      ],
    };

    const { stringify } = await import("yaml");
    const templatePath = join(workflowDir, "test-wf.yaml");
    const { writeFileSync } = await import("node:fs");
    writeFileSync(templatePath, stringify(template), "utf-8");

    await handlePlan({ template: "test-wf" });

    const output = consoleOutput.join("\n");
    expect(output).toContain("test-workflow");
    expect(output).toContain("Plan saved");
  });

  it("throws when template not found", async () => {
    await expect(handlePlan({ template: "nonexistent-template" })).rejects.toThrow(
      "Template not found",
    );
  });
});

describe("handlePlan — AI mode", () => {
  let consoleOutput: string[];
  const originalLog = console.log;
  let originalCwd: typeof process.cwd;

  beforeEach(() => {
    consoleOutput = [];
    console.log = (...args: unknown[]) => {
      consoleOutput.push(args.map(String).join(" "));
    };
    originalCwd = process.cwd;
    process.cwd = () => TEST_DIR;
  });

  afterEach(() => {
    console.log = originalLog;
    process.cwd = originalCwd;
  });

  it("generates plan via AI engine", async () => {
    const plan = {
      name: "AI-generated plan",
      description: "Rotate AWS keys",
      version: "1",
      onError: "rollback",
      steps: [
        {
          sequence: 1,
          name: "Create key",
          plugin: "aws",
          action: "create-access-key",
          parameters: {},
          dependsOn: [],
        },
      ],
    };

    mockLoadConfig.mockReturnValue({
      ai: { engine: "anthropic", model: "claude-sonnet-4-20250514" },
      plugins: {
        aws: { credentials: {} },
      },
    });

    const mockPlugin = {
      actions: {
        "create-access-key": { name: "create-access-key", description: "Create new IAM access key" },
      },
      destroy: vi.fn(),
    };

    mockBuildOrchestrator.mockResolvedValue({
      orchestrator: {
        generatePlan: vi.fn().mockResolvedValue(plan),
      },
      plugins: new Map([["aws", mockPlugin]]),
    });

    await handlePlan({ goal: "rotate AWS keys" });
    const output = consoleOutput.join("\n");
    expect(output).toContain("AI-generated plan");
    expect(output).toContain("Plan saved");
  });
});
