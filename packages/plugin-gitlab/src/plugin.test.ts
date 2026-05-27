import { describe, it, expect } from "vitest";
import { GitLabPlugin } from "./plugin.js";

describe("GitLabPlugin", () => {
  const plugin = new GitLabPlugin();

  it("has correct name and version", () => {
    expect(plugin.name).toBe("gitlab");
    expect(plugin.version).toBe("0.1.0");
  });

  it("declares all expected actions", () => {
    expect(Object.keys(plugin.actions)).toEqual([
      "create-project-variable",
      "update-project-variable",
      "delete-project-variable",
      "create-group-variable",
      "delete-group-variable",
      "list-protected-branches",
      "get-project-settings",
      "security-scan",
    ]);
  });

  it("marks read-only actions as idempotent", () => {
    expect(plugin.actions["list-protected-branches"].idempotent).toBe(true);
    expect(plugin.actions["get-project-settings"].idempotent).toBe(true);
    expect(plugin.actions["security-scan"].idempotent).toBe(true);
  });

  it("marks create actions as reversible", () => {
    expect(plugin.actions["create-project-variable"].reversible).toBe(true);
    expect(plugin.actions["create-group-variable"].reversible).toBe(true);
  });

  it("throws when not initialized", async () => {
    await expect(plugin.execute("security-scan", { groupId: 1 }))
      .rejects.toThrow("not initialized");
  });

  it("requires a token on initialize", async () => {
    await expect(plugin.initialize({}))
      .rejects.toThrow("requires a personal access token");
  });
});
