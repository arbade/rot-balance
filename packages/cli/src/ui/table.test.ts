import { describe, it, expect } from "vitest";
import type { SanitizedResource, StepExecution, StepDefinition, ExecutionState } from "@rot-balance/core";
import {
  renderResourceTable,
  renderPlanTable,
  renderStepTable,
  renderExecutionSummary,
} from "./table.js";

describe("renderResourceTable", () => {
  it("renders resources into a table string", () => {
    const resources: SanitizedResource[] = [
      {
        id: "key-1",
        type: "access-key",
        name: "prod-key",
        metadata: { projectId: "aws" },
      },
      {
        id: "secret-1",
        type: "secret",
        name: "db-password",
        metadata: { projectId: "gcp" },
      },
    ];

    const output = renderResourceTable(resources);
    expect(output).toContain("key-1");
    expect(output).toContain("prod-key");
    expect(output).toContain("access-key");
    expect(output).toContain("secret-1");
  });

  it("handles empty resources", () => {
    const output = renderResourceTable([]);
    expect(typeof output).toBe("string");
  });
});

describe("renderPlanTable", () => {
  it("renders step definitions into a table string", () => {
    const steps: StepDefinition[] = [
      {
        sequence: 1,
        name: "Create AWS key",
        plugin: "aws",
        action: "create-access-key",
        parameters: {},
        dependsOn: [],
      },
      {
        sequence: 2,
        name: "Store secret",
        plugin: "aws",
        action: "store-secret",
        parameters: {},
        dependsOn: [1],
      },
    ];

    const output = renderPlanTable(steps);
    expect(output).toContain("Create AWS key");
    expect(output).toContain("Store secret");
    expect(output).toContain("aws");
    expect(output).toContain("create-access-key");
  });
});

describe("renderStepTable", () => {
  it("renders step executions with status and duration", () => {
    const steps: StepExecution[] = [
      {
        sequence: 1,
        name: "Step A",
        status: "completed",
        startedAt: "2025-01-01T00:00:00.000Z",
        completedAt: "2025-01-01T00:00:01.500Z",
      },
      {
        sequence: 2,
        name: "Step B",
        status: "failed",
        startedAt: "2025-01-01T00:00:02.000Z",
        completedAt: "2025-01-01T00:00:02.200Z",
      },
    ];

    const output = renderStepTable(steps);
    expect(output).toContain("Step A");
    expect(output).toContain("Step B");
    expect(output).toContain("1500ms");
    expect(output).toContain("200ms");
  });

  it("shows dash for steps without timing", () => {
    const steps: StepExecution[] = [
      { sequence: 1, name: "Pending Step", status: "pending" },
    ];

    const output = renderStepTable(steps);
    expect(output).toContain("-");
  });
});

describe("renderExecutionSummary", () => {
  it("renders full execution summary", () => {
    const state: ExecutionState = {
      workflowId: "test-workflow",
      runId: "run-123",
      status: "completed",
      startedAt: "2025-01-01T00:00:00.000Z",
      completedAt: "2025-01-01T00:00:05.000Z",
      steps: [
        {
          sequence: 1,
          name: "Create key",
          status: "completed",
          startedAt: "2025-01-01T00:00:00.000Z",
          completedAt: "2025-01-01T00:00:02.000Z",
        },
      ],
    };

    const output = renderExecutionSummary(state);
    expect(output).toContain("Execution Summary");
    expect(output).toContain("test-workflow");
    expect(output).toContain("run-123");
    expect(output).toContain("completed");
    expect(output).toContain("5000ms");
  });

  it("renders rollback log when present", () => {
    const state: ExecutionState = {
      workflowId: "test-wf",
      runId: "run-456",
      status: "rolled_back",
      startedAt: "2025-01-01T00:00:00.000Z",
      completedAt: "2025-01-01T00:00:10.000Z",
      steps: [],
      rollbackLog: [
        { sequence: 1, stepName: "Create key", status: "success", timestamp: "2025-01-01T00:00:06.000Z" },
        { sequence: 2, stepName: "Store secret", status: "failed", timestamp: "2025-01-01T00:00:07.000Z", error: "API timeout" },
      ],
    };

    const output = renderExecutionSummary(state);
    expect(output).toContain("Rollback Log");
    expect(output).toContain("Create key");
    expect(output).toContain("Store secret");
    expect(output).toContain("API timeout");
  });

  it("renders error when present", () => {
    const state: ExecutionState = {
      workflowId: "test-wf",
      runId: "run-789",
      status: "failed",
      startedAt: "2025-01-01T00:00:00.000Z",
      steps: [],
      error: { step: 1, code: "PLUGIN_ERROR", message: "Connection refused" },
    };

    const output = renderExecutionSummary(state);
    expect(output).toContain("Connection refused");
  });
});
