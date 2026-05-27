import { describe, it, expect } from "vitest";
import { mergeAgentDefinition, loadAgentDefinitions } from "./loader.js";
import { DEFAULT_AGENTS } from "./definitions.js";
import type { AgentDefinition } from "@rot-balance/core";

const baseAgent: AgentDefinition = {
  id: "test",
  name: "Test Agent",
  role: "Testing",
  icon: "[TEST]",
  expertise: ["testing", "validation"],
  systemPrompt: "You are a test agent.",
  guidelines: ["Be concise", "Be accurate"],
  temperature: 0.5,
};

describe("mergeAgentDefinition", () => {
  it("overrides scalar fields", () => {
    const merged = mergeAgentDefinition(baseAgent, {
      name: "Override Agent",
      temperature: 0.9,
    });
    expect(merged.name).toBe("Override Agent");
    expect(merged.temperature).toBe(0.9);
    expect(merged.role).toBe("Testing");
  });

  it("replaces systemPrompt entirely", () => {
    const merged = mergeAgentDefinition(baseAgent, {
      systemPrompt: "New prompt.",
    });
    expect(merged.systemPrompt).toBe("New prompt.");
  });

  it("appends unique expertise values", () => {
    const merged = mergeAgentDefinition(baseAgent, {
      expertise: ["validation", "security"],
    });
    expect(merged.expertise).toEqual(["testing", "validation", "security"]);
  });

  it("appends unique guidelines", () => {
    const merged = mergeAgentDefinition(baseAgent, {
      guidelines: ["Be concise", "Check permissions"],
    });
    expect(merged.guidelines).toEqual(["Be concise", "Be accurate", "Check permissions"]);
  });

  it("replaces allowedPlugins entirely", () => {
    const merged = mergeAgentDefinition(
      { ...baseAgent, allowedPlugins: ["aws", "github"] },
      { allowedPlugins: ["gcp"] },
    );
    expect(merged.allowedPlugins).toEqual(["gcp"]);
  });

  it("deep merges allowedActions", () => {
    const merged = mergeAgentDefinition(
      { ...baseAgent, allowedActions: { aws: ["list-keys"] } },
      { allowedActions: { github: ["update-secret"], aws: ["create-key"] } },
    );
    expect(merged.allowedActions).toEqual({
      aws: ["create-key"],
      github: ["update-secret"],
    });
  });

  it("preserves base fields when override is empty", () => {
    const merged = mergeAgentDefinition(baseAgent, {});
    expect(merged).toEqual(baseAgent);
  });
});

describe("loadAgentDefinitions", () => {
  it("returns default agents with no config", () => {
    const agents = loadAgentDefinitions();
    expect(Object.keys(agents)).toEqual(Object.keys(DEFAULT_AGENTS));
    expect(agents.pm.id).toBe("pm");
    expect(agents.architect.id).toBe("architect");
    expect(agents.security.id).toBe("security");
    expect(agents.devops.id).toBe("devops");
    expect(agents.qa.id).toBe("qa");
  });

  it("merges project config overrides", () => {
    const agents = loadAgentDefinitions({
      version: "1",
      ai: { engine: "anthropic", model: "test" },
      plugins: {},
      agents: {
        architect: { temperature: 0.1 },
      },
    } as any);
    expect(agents.architect.temperature).toBe(0.1);
    expect(agents.pm.temperature).toBe(0.7);
  });

  it("does not mutate DEFAULT_AGENTS", () => {
    const originalTemp = DEFAULT_AGENTS.architect.temperature;
    loadAgentDefinitions({
      version: "1",
      ai: { engine: "anthropic", model: "test" },
      plugins: {},
      agents: { architect: { temperature: 999 } },
    } as any);
    expect(DEFAULT_AGENTS.architect.temperature).toBe(originalTemp);
  });
});
