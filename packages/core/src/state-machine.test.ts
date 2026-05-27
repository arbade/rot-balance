import { describe, it, expect } from "vitest";
import { StateMachine, InvalidTransitionError } from "./state-machine.js";

describe("StateMachine", () => {
  it("starts in pending status", () => {
    const sm = new StateMachine("test-workflow");
    expect(sm.getStatus()).toBe("pending");
  });

  it("transitions through happy path: pending → running → completed", () => {
    const sm = new StateMachine("test");
    sm.transition("running");
    expect(sm.getStatus()).toBe("running");

    sm.transition("completed");
    expect(sm.getStatus()).toBe("completed");
  });

  it("transitions through sad path: running → failed → rolling_back → rolled_back", () => {
    const sm = new StateMachine("test");
    sm.transition("running");
    sm.transition("failed");
    sm.transition("rolling_back");
    sm.transition("rolled_back");
    expect(sm.getStatus()).toBe("rolled_back");
  });

  it("transitions to partially_failed when rollback itself fails", () => {
    const sm = new StateMachine("test");
    sm.transition("running");
    sm.transition("failed");
    sm.transition("rolling_back");
    sm.transition("partially_failed");
    expect(sm.getStatus()).toBe("partially_failed");
  });

  it("rejects invalid transitions", () => {
    const sm = new StateMachine("test");
    sm.transition("running");
    sm.transition("completed");

    expect(() => sm.transition("running")).toThrow(InvalidTransitionError);
  });

  it("rejects pending → completed (must go through running)", () => {
    const sm = new StateMachine("test");
    expect(() => sm.transition("completed")).toThrow(InvalidTransitionError);
  });

  it("tracks steps correctly", () => {
    const sm = new StateMachine("test");
    sm.transition("running");

    sm.beginStep(1, "create-key");
    sm.completeStep(1, { success: true, data: { keyId: "AKIA_NEW" } });

    sm.beginStep(2, "update-secret");
    sm.failStep(2, "GitHub API 503");

    const state = sm.getState();
    expect(state.steps).toHaveLength(2);
    expect(state.steps[0].status).toBe("completed");
    expect(state.steps[1].status).toBe("failed");
    expect(state.steps[1].error).toBe("GitHub API 503");
  });

  it("sets completedAt on terminal states", () => {
    const sm = new StateMachine("test");
    sm.transition("running");
    sm.transition("completed");

    const state = sm.getState();
    expect(state.completedAt).toBeDefined();
  });

  it("generates unique run IDs", () => {
    const sm1 = new StateMachine("test");
    const sm2 = new StateMachine("test");
    expect(sm1.getState().runId).not.toBe(sm2.getState().runId);
  });
});
