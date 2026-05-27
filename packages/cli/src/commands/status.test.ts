import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mockLoad = vi.fn();
vi.mock("@rot-balance/core", () => ({
  Checkpointer: vi.fn().mockImplementation(() => ({
    load: mockLoad,
  })),
}));

import { handleStatus } from "./status.js";

describe("handleStatus", () => {
  let consoleOutput: string[];
  const originalLog = console.log;

  beforeEach(() => {
    consoleOutput = [];
    console.log = (...args: unknown[]) => {
      consoleOutput.push(args.map(String).join(" "));
    };
    mockLoad.mockReset();
  });

  afterEach(() => {
    console.log = originalLog;
  });

  it("shows 'no execution found' when no state", async () => {
    mockLoad.mockReturnValue(null);
    await handleStatus();
    expect(consoleOutput.some((s) => s.includes("No active or previous execution"))).toBe(true);
  });

  it("renders execution summary when state exists", async () => {
    mockLoad.mockReturnValue({
      workflowId: "test-wf",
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
    });

    await handleStatus();
    const output = consoleOutput.join("\n");
    expect(output).toContain("Execution Summary");
    expect(output).toContain("test-wf");
    expect(output).toContain("run-001");
  });
});
