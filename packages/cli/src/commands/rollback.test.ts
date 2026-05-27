import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mockCheckpointerLoad = vi.fn();
const mockRollbackPush = vi.fn();
const mockRollbackExecute = vi.fn();
const mockRollbackDepth = vi.fn();

vi.mock("@rot-balance/core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@rot-balance/core")>();
  return {
    ...actual,
    Checkpointer: vi.fn().mockImplementation(() => ({
      load: mockCheckpointerLoad,
    })),
    RollbackEngine: vi.fn().mockImplementation(() => ({
      push: mockRollbackPush,
      execute: mockRollbackExecute,
      depth: mockRollbackDepth,
    })),
  };
});

const mockLoadConfig = vi.fn();
const mockLoadPlugin = vi.fn();

vi.mock("../config.js", () => ({
  loadConfig: (...args: unknown[]) => mockLoadConfig(...args),
}));

vi.mock("../loader.js", () => ({
  loadPlugin: (...args: unknown[]) => mockLoadPlugin(...args),
}));

vi.mock("../ui/spinner.js", () => ({
  withSpinner: async (_text: string, fn: () => Promise<unknown>) => fn(),
}));

vi.mock("../ui/prompts.js", () => ({
  promptConfirmation: vi.fn().mockResolvedValue(true),
}));

vi.mock("../ui/table.js", () => ({
  renderStepTable: vi.fn().mockReturnValue("  [step table]"),
}));

vi.mock("../error-handler.js", () => ({
  handleError: (err: unknown) => {
    throw err instanceof Error ? err : new Error(String(err));
  },
}));

import { handleRollback } from "./rollback.js";

describe("handleRollback", () => {
  let consoleOutput: string[];
  const originalLog = console.log;

  beforeEach(() => {
    consoleOutput = [];
    console.log = (...args: unknown[]) => {
      consoleOutput.push(args.map(String).join(" "));
    };
    mockCheckpointerLoad.mockReset();
    mockRollbackPush.mockReset();
    mockRollbackExecute.mockReset();
    mockRollbackDepth.mockReset();
    mockLoadConfig.mockReset();
    mockLoadPlugin.mockReset();
  });

  afterEach(() => {
    console.log = originalLog;
  });

  it("shows message when no execution state found", async () => {
    mockCheckpointerLoad.mockReturnValue(null);
    await handleRollback({});
    expect(consoleOutput.some((s) => s.includes("No execution state found"))).toBe(true);
  });

  it("rejects rollback for non-eligible states", async () => {
    mockCheckpointerLoad.mockReturnValue({
      runId: "run-1",
      status: "completed",
      steps: [],
    });
    await handleRollback({});
    expect(consoleOutput.some((s) => s.includes("Cannot rollback"))).toBe(true);
  });

  it("rejects run ID mismatch", async () => {
    mockCheckpointerLoad.mockReturnValue({
      runId: "run-1",
      status: "failed",
      steps: [],
    });

    await expect(handleRollback({ runId: "run-999" })).rejects.toThrow("Run ID mismatch");
  });

  it("shows message when no completed steps to rollback", async () => {
    mockCheckpointerLoad.mockReturnValue({
      runId: "run-1",
      status: "failed",
      steps: [
        { sequence: 1, name: "Step 1", status: "failed" },
      ],
    });
    await handleRollback({});
    expect(consoleOutput.some((s) => s.includes("No completed steps"))).toBe(true);
  });

  it("shows message when no reversible steps found", async () => {
    mockCheckpointerLoad.mockReturnValue({
      runId: "run-1",
      status: "failed",
      steps: [
        { sequence: 1, name: "Step 1", status: "completed", result: {} },
      ],
    });
    mockLoadConfig.mockReturnValue({ plugins: {} });
    mockRollbackDepth.mockReturnValue(0);

    await handleRollback({ autoApprove: true });
    expect(consoleOutput.some((s) => s.includes("No reversible steps"))).toBe(true);
  });

  it("executes rollback and shows success report", async () => {
    mockCheckpointerLoad.mockReturnValue({
      runId: "run-1",
      status: "failed",
      steps: [
        {
          sequence: 1,
          name: "Step 1",
          status: "completed",
          result: { rollbackData: { keyId: "old-key" } },
        },
      ],
    });

    mockLoadConfig.mockReturnValue({
      plugins: { aws: {} },
    });

    mockLoadPlugin.mockResolvedValue({
      rollback: vi.fn().mockResolvedValue(async () => {}),
      destroy: vi.fn(),
    });

    mockRollbackDepth.mockReturnValue(1);
    mockRollbackExecute.mockResolvedValue({
      clean: true,
      succeeded: 1,
      failed: 0,
      totalSteps: 1,
      errors: [],
    });

    await handleRollback({ autoApprove: true });
    const output = consoleOutput.join("\n");
    expect(output).toContain("Rollback completed successfully");
  });

  it("shows partial failure report", async () => {
    mockCheckpointerLoad.mockReturnValue({
      runId: "run-1",
      status: "failed",
      steps: [
        {
          sequence: 1,
          name: "Step 1",
          status: "completed",
          result: { rollbackData: {} },
        },
      ],
    });

    mockLoadConfig.mockReturnValue({ plugins: { aws: {} } });
    mockLoadPlugin.mockResolvedValue({
      rollback: vi.fn().mockResolvedValue(async () => {}),
      destroy: vi.fn(),
    });

    mockRollbackDepth.mockReturnValue(1);
    mockRollbackExecute.mockResolvedValue({
      clean: false,
      succeeded: 0,
      failed: 1,
      totalSteps: 1,
      errors: [{ sequence: 1, name: "Step 1", error: "API timeout" }],
    });

    await handleRollback({ autoApprove: true });
    const output = consoleOutput.join("\n");
    expect(output).toContain("partially failed");
    expect(output).toContain("API timeout");
  });

  it("allows rollback for paused state", async () => {
    mockCheckpointerLoad.mockReturnValue({
      runId: "run-1",
      status: "paused",
      steps: [
        {
          sequence: 1,
          name: "Step 1",
          status: "completed",
          result: { rollbackData: {} },
        },
      ],
    });

    mockLoadConfig.mockReturnValue({ plugins: { aws: {} } });
    mockLoadPlugin.mockResolvedValue({
      rollback: vi.fn().mockResolvedValue(async () => {}),
      destroy: vi.fn(),
    });
    mockRollbackDepth.mockReturnValue(1);
    mockRollbackExecute.mockResolvedValue({
      clean: true,
      succeeded: 1,
      failed: 0,
      totalSteps: 1,
      errors: [],
    });

    await handleRollback({ autoApprove: true });
    const output = consoleOutput.join("\n");
    expect(output).toContain("Rollback completed successfully");
  });

  it("allows rollback for partially_failed state", async () => {
    mockCheckpointerLoad.mockReturnValue({
      runId: "run-1",
      status: "partially_failed",
      steps: [
        {
          sequence: 1,
          name: "Step 1",
          status: "completed",
          result: { rollbackData: {} },
        },
      ],
    });

    mockLoadConfig.mockReturnValue({ plugins: { aws: {} } });
    mockLoadPlugin.mockResolvedValue({
      rollback: vi.fn().mockResolvedValue(async () => {}),
      destroy: vi.fn(),
    });
    mockRollbackDepth.mockReturnValue(1);
    mockRollbackExecute.mockResolvedValue({
      clean: true,
      succeeded: 1,
      failed: 0,
      totalSteps: 1,
      errors: [],
    });

    await handleRollback({ autoApprove: true });
    const output = consoleOutput.join("\n");
    expect(output).toContain("Rollback completed successfully");
  });
});
