import { describe, it, expect, vi } from "vitest";
import { CLIBridgeAdapter } from "./adapter.js";
import * as cp from "node:child_process";

vi.mock("node:child_process", () => ({
  exec: vi.fn((cmd, opts, callback) => {
    if (cmd.includes("which gemini")) {
      callback(null, "/usr/local/bin/gemini", "");
    } else if (cmd.includes("gemini")) {
      callback(null, "Hello from Gemini CLI", "");
    } else if (cmd.includes("claude")) {
      callback(null, '{"status":"ok"}', "");
    } else {
      callback(new Error("Command failed"), "", "stderr error");
    }
  }),
}));

describe("CLIBridgeAdapter", () => {
  it("has correct name and models", () => {
    const adapter = new CLIBridgeAdapter();
    expect(adapter.name).toBe("cli-bridge");
    expect(adapter.models).toContain("gemini");
    expect(adapter.models).toContain("claude");
  });

  it("healthCheck returns ok if CLI exists", async () => {
    const adapter = new CLIBridgeAdapter();
    const res = await adapter.healthCheck();
    expect(res.ok).toBe(true);
  });

  it("generate calls CLI and returns output", async () => {
    const adapter = new CLIBridgeAdapter();
    const res = await adapter.generate({
      model: "gemini",
      systemPrompt: "System",
      messages: [{ role: "user", content: "Hi" }],
    });
    expect(res.content).toBe("Hello from Gemini CLI");
  });

  it("generate parses JSON if schema is provided", async () => {
    const adapter = new CLIBridgeAdapter();
    const res = await adapter.generate({
      model: "claude",
      systemPrompt: "System",
      messages: [{ role: "user", content: "Status?" }],
      schema: {} as any, // Mock schema
    });
    expect(res.content).toEqual({ status: "ok" });
  });
});
