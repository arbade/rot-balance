import { describe, it, expect } from "vitest";
import {
  PLUGIN_REGISTRY,
  AI_REGISTRY,
  getAvailablePlugins,
  getAvailableAIEngines,
} from "./loader.js";

describe("PLUGIN_REGISTRY", () => {
  it("contains all 11 plugins", () => {
    const expected = ["aws", "github", "slack", "kubernetes", "gcp", "azure", "jira", "linear", "bitbucket", "gitlab", "privacy-crawler"];
    for (const name of expected) {
      expect(PLUGIN_REGISTRY[name]).toBeDefined();
      expect(PLUGIN_REGISTRY[name].package).toContain("@rot-balance/");
      expect(PLUGIN_REGISTRY[name].className).toBeTruthy();
    }
  });

  it("maps aws to correct package and class", () => {
    expect(PLUGIN_REGISTRY.aws.package).toBe("@rot-balance/plugin-aws");
    expect(PLUGIN_REGISTRY.aws.className).toBe("AWSPlugin");
  });

  it("maps github to correct package and class", () => {
    expect(PLUGIN_REGISTRY.github.package).toBe("@rot-balance/plugin-github");
    expect(PLUGIN_REGISTRY.github.className).toBe("GitHubPlugin");
  });

  it("maps all plugins to distinct packages", () => {
    const packages = Object.values(PLUGIN_REGISTRY).map((e) => e.package);
    expect(new Set(packages).size).toBe(packages.length);
  });
});

describe("AI_REGISTRY", () => {
  it("contains all 12 AI engines", () => {
    const expected = [
      "anthropic", "openai", "ollama", "google", "bedrock",
      "azure", "mistral", "cohere", "deepseek", "groq", "xai", "openrouter",
    ];
    for (const name of expected) {
      expect(AI_REGISTRY[name]).toBeDefined();
      expect(AI_REGISTRY[name].package).toContain("@rot-balance/");
      expect(AI_REGISTRY[name].className).toBeTruthy();
    }
  });

  it("maps anthropic to correct package and class", () => {
    expect(AI_REGISTRY.anthropic.package).toBe("@rot-balance/ai-anthropic");
    expect(AI_REGISTRY.anthropic.className).toBe("AnthropicAdapter");
  });

  it("maps all engines to distinct packages", () => {
    const packages = Object.values(AI_REGISTRY).map((e) => e.package);
    expect(new Set(packages).size).toBe(packages.length);
  });
});

describe("getAvailablePlugins", () => {
  it("returns all 11 plugin names", () => {
    const plugins = getAvailablePlugins();
    expect(plugins).toHaveLength(11);
    expect(plugins).toContain("aws");
    expect(plugins).toContain("linear");
    expect(plugins).toContain("bitbucket");
    expect(plugins).toContain("gitlab");
    expect(plugins).toContain("privacy-crawler");
  });
});

describe("getAvailableAIEngines", () => {
  it("returns all 13 engine names", () => {
    const engines = getAvailableAIEngines();
    expect(engines).toHaveLength(13);
    expect(engines).toContain("anthropic");
    expect(engines).toContain("openrouter");
  });
});
