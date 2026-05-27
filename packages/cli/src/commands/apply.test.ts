import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const mockLoadConfig = vi.fn();
const mockBuildOrchestrator = vi.fn();

vi.mock("../config.js", () => ({
  loadConfig: (...args: unknown[]) => mockLoadConfig(...args),
}));

vi.mock("../loader.js", () => ({
  buildOrchestrator: (...args: unknown[]) => mockBuildOrchestrator(...args),
}));

vi.mock("../ui/spinner.js", () => ({
  withSpinner: async (_text: string, fn: () => Promise<unknown>) => fn(),
  createSpinner: () => ({
    start: vi.fn().mockReturnThis(),
    stop: vi.fn().mockReturnThis(),
    succeed: vi.fn().mockReturnThis(),
    fail: vi.fn().mockReturnThis(),
    warn: vi.fn().mockReturnThis(),
    text: "",
  }),
}));

vi.mock("../ui/prompts.js", () => ({
  promptConfirmation: vi.fn().mockResolvedValue(true),
}));

vi.mock("../error-handler.js", () => ({
  handleError: (err: unknown) => {
    throw err instanceof Error ? err : new Error(String(err));
  },
}));

import { handleApply } from "./apply.js";

const TEST_DIR = join(tmpdir(), `rot-balance-apply-test-${Date.now()}`);

const SAMPLE_PLAN = {
  name: "test-workflow",
  description: "Test workflow",
  version: "1",
  onError: "rollback",
  steps: [
    {
      sequence: 1,
      name: "Step 1",
      plugin: "aws",
      action: "create-access-key",
      parameters: {},
      dependsOn: [],
    },
  ],
};

function writePlan(plan = SAMPLE_PLAN): string {
  const planPath = join(TEST_DIR, "plan.json");
  writeFileSync(planPath, JSON.stringify(plan), "utf-8");
  return planPath;
}

describe("handleApply", () => {
  let consoleOutput: string[];
  const originalLog = console.log;

  beforeEach(() => {
    mkdirSync(TEST_DIR, { recursive: true });
    consoleOutput = [];
    console.log = (...args: unknown[]) => {
      consoleOutput.push(args.map(String).join(" "));
    };
    mockLoadConfig.mockReset();
    mockBuildOrchestrator.mockReset();
  });

  afterEach(() => {
    console.log = originalLog;
    rmSync(TEST_DIR, { recursive: true, force: true });
  });

  it("throws when plan file does not exist", async () => {
    await expect(
      handleApply({ plan: join(TEST_DIR, "nonexistent.json") }),
    ).rejects.toThrow("Plan file not found");
  });

  it("executes workflow and shows success", async () => {
    const planPath = writePlan();

    const mockState = {
      workflowId: "test-workflow",
      runId: "run-001",
      status: "completed",
      startedAt: "2025-01-01T00:00:00.000Z",
      completedAt: "2025-01-01T00:00:05.000Z",
      steps: [
        {
          sequence: 1,
          name: "Step 1",
          status: "completed",
          startedAt: "2025-01-01T00:00:00.000Z",
          completedAt: "2025-01-01T00:00:02.000Z",
        },
      ],
    };

    mockLoadConfig.mockReturnValue({
      ai: { engine: "anthropic", model: "claude-sonnet-4-20250514" },
      plugins: { aws: {} },
    });

    const destroyFn = vi.fn();
    mockBuildOrchestrator.mockResolvedValue({
      orchestrator: {
        execute: vi.fn().mockResolvedValue(mockState),
      },
      plugins: new Map([["aws", { destroy: destroyFn }]]),
    });

    await handleApply({ plan: planPath, autoApprove: true });
    const output = consoleOutput.join("\n");
    expect(output).toContain("completed successfully");
    expect(destroyFn).toHaveBeenCalled();
  });

  it("shows dry-run validation message", async () => {
    const planPath = writePlan();

    mockLoadConfig.mockReturnValue({
      ai: { engine: "anthropic", model: "claude-sonnet-4-20250514" },
      plugins: { aws: {} },
    });

    const destroyFn = vi.fn();
    mockBuildOrchestrator.mockResolvedValue({
      orchestrator: {},
      plugins: new Map([["aws", { destroy: destroyFn }]]),
    });

    await handleApply({ plan: planPath, dryRun: true });
    const output = consoleOutput.join("\n");
    expect(output).toContain("Dry-run validation passed");
    expect(destroyFn).toHaveBeenCalled();
  });

  it("outputs JSON in dry-run mode with --json", async () => {
    const planPath = writePlan();

    mockLoadConfig.mockReturnValue({
      ai: { engine: "anthropic", model: "claude-sonnet-4-20250514" },
      plugins: { aws: {} },
    });

    mockBuildOrchestrator.mockResolvedValue({
      orchestrator: {},
      plugins: new Map([["aws", { destroy: vi.fn() }]]),
    });

    await handleApply({ plan: planPath, dryRun: true, json: true });
    const jsonLine = consoleOutput.find((s) => s.includes("dryRun"));
    expect(jsonLine).toBeTruthy();
    const parsed = JSON.parse(jsonLine!);
    expect(parsed.dryRun).toBe(true);
    expect(parsed.valid).toBe(true);
  });

  it("shows rolled_back message on rollback state", async () => {
    const planPath = writePlan();

    mockLoadConfig.mockReturnValue({
      ai: { engine: "anthropic", model: "claude-sonnet-4-20250514" },
      plugins: { aws: {} },
    });

    mockBuildOrchestrator.mockResolvedValue({
      orchestrator: {
        execute: vi.fn().mockResolvedValue({
          workflowId: "wf",
          runId: "r",
          status: "rolled_back",
          startedAt: "2025-01-01T00:00:00.000Z",
          completedAt: "2025-01-01T00:00:05.000Z",
          steps: [],
        }),
      },
      plugins: new Map([["aws", { destroy: vi.fn() }]]),
    });

    await handleApply({ plan: planPath, autoApprove: true });
    const output = consoleOutput.join("\n");
    expect(output).toContain("rolled back successfully");
  });

  it("shows partially_failed message", async () => {
    const planPath = writePlan();

    mockLoadConfig.mockReturnValue({
      ai: { engine: "anthropic", model: "claude-sonnet-4-20250514" },
      plugins: { aws: {} },
    });

    mockBuildOrchestrator.mockResolvedValue({
      orchestrator: {
        execute: vi.fn().mockResolvedValue({
          workflowId: "wf",
          runId: "r",
          status: "partially_failed",
          startedAt: "2025-01-01T00:00:00.000Z",
          steps: [],
        }),
      },
      plugins: new Map([["aws", { destroy: vi.fn() }]]),
    });

    await handleApply({ plan: planPath, autoApprove: true });
    const output = consoleOutput.join("\n");
    expect(output).toContain("some rollbacks also failed");
  });
});
