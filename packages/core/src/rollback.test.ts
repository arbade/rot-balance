import { describe, it, expect } from "vitest";
import { RollbackEngine } from "./rollback.js";

describe("RollbackEngine", () => {
  it("executes undo functions in LIFO order", async () => {
    const engine = new RollbackEngine();
    const order: number[] = [];

    engine.push(1, "step-1", async () => { order.push(1); });
    engine.push(2, "step-2", async () => { order.push(2); });
    engine.push(3, "step-3", async () => { order.push(3); });

    const report = await engine.execute();

    expect(order).toEqual([3, 2, 1]);
    expect(report.clean).toBe(true);
    expect(report.totalSteps).toBe(3);
    expect(report.succeeded).toBe(3);
    expect(report.failed).toBe(0);
  });

  it("continues on individual undo failure and collects errors", async () => {
    const engine = new RollbackEngine();
    const order: number[] = [];

    engine.push(1, "step-1", async () => { order.push(1); });
    engine.push(2, "step-2", async () => { throw new Error("github api down"); });
    engine.push(3, "step-3", async () => { order.push(3); });

    const report = await engine.execute();

    expect(order).toEqual([3, 1]);
    expect(report.clean).toBe(false);
    expect(report.failed).toBe(1);
    expect(report.errors[0].name).toBe("step-2");
    expect(report.errors[0].error).toBe("github api down");
  });

  it("handles empty stack gracefully", async () => {
    const engine = new RollbackEngine();
    const report = await engine.execute();

    expect(report.totalSteps).toBe(0);
    expect(report.clean).toBe(true);
  });

  it("tracks depth correctly", () => {
    const engine = new RollbackEngine();
    expect(engine.depth()).toBe(0);

    engine.push(1, "step-1", async () => {});
    expect(engine.depth()).toBe(1);

    engine.push(2, "step-2", async () => {});
    expect(engine.depth()).toBe(2);
  });

  it("clears stack after execution", async () => {
    const engine = new RollbackEngine();
    engine.push(1, "step-1", async () => {});
    engine.push(2, "step-2", async () => {});

    await engine.execute();
    expect(engine.depth()).toBe(0);
  });
});
