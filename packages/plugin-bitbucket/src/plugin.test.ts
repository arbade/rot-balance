import { describe, it, expect } from "vitest";
import { BitbucketPlugin } from "./plugin.js";

describe("BitbucketPlugin", () => {
  const plugin = new BitbucketPlugin();

  it("has correct name and version", () => {
    expect(plugin.name).toBe("bitbucket");
    expect(plugin.version).toBe("0.1.0");
  });

  it("declares all expected actions", () => {
    expect(Object.keys(plugin.actions)).toEqual([
      "create-pipeline-variable",
      "update-pipeline-variable",
      "delete-pipeline-variable",
      "create-workspace-variable",
      "delete-workspace-variable",
      "create-deployment-variable",
      "list-branch-restrictions",
      "get-repository-settings",
      "security-scan",
    ]);
  });

  it("marks read-only actions as idempotent", () => {
    expect(plugin.actions["list-branch-restrictions"].idempotent).toBe(true);
    expect(plugin.actions["get-repository-settings"].idempotent).toBe(true);
    expect(plugin.actions["security-scan"].idempotent).toBe(true);
  });

  it("marks create actions as reversible", () => {
    expect(plugin.actions["create-pipeline-variable"].reversible).toBe(true);
    expect(plugin.actions["create-workspace-variable"].reversible).toBe(true);
    expect(plugin.actions["create-deployment-variable"].reversible).toBe(true);
  });

  it("marks delete actions as not reversible", () => {
    expect(plugin.actions["delete-pipeline-variable"].reversible).toBe(false);
    expect(plugin.actions["delete-workspace-variable"].reversible).toBe(false);
  });

  it("throws when not initialized", async () => {
    await expect(plugin.execute("security-scan", { workspace: "test" }))
      .rejects.toThrow("not initialized");
  });

  it("requires auth credentials on initialize", async () => {
    await expect(plugin.initialize({}))
      .rejects.toThrow("requires either an OAuth2 token");
  });
});
