import { describe, it, expect } from "vitest";
import {
  PLUGIN_CREDENTIALS,
  AI_ENV_VARS,
} from "./prompts.js";

describe("PLUGIN_CREDENTIALS", () => {
  it("has entries for all 8 plugins", () => {
    const expected = ["aws", "github", "slack", "kubernetes", "gcp", "azure", "jira", "linear"];
    for (const name of expected) {
      expect(PLUGIN_CREDENTIALS[name]).toBeDefined();
      expect(Array.isArray(PLUGIN_CREDENTIALS[name])).toBe(true);
    }
  });

  it("kubernetes has no required credentials", () => {
    expect(PLUGIN_CREDENTIALS.kubernetes).toHaveLength(0);
  });

  it("aws requires accessKeyId and secretAccessKey", () => {
    const fields = PLUGIN_CREDENTIALS.aws.map((f) => f.field);
    expect(fields).toContain("accessKeyId");
    expect(fields).toContain("secretAccessKey");
  });

  it("marks secrets correctly", () => {
    const awsKey = PLUGIN_CREDENTIALS.aws.find((f) => f.field === "accessKeyId");
    const awsSecret = PLUGIN_CREDENTIALS.aws.find((f) => f.field === "secretAccessKey");
    expect(awsKey?.secret).toBe(false);
    expect(awsSecret?.secret).toBe(true);
  });

  it("all credential fields have envVar references", () => {
    for (const [, fields] of Object.entries(PLUGIN_CREDENTIALS)) {
      for (const field of fields) {
        expect(field.envVar).toBeTruthy();
        expect(field.envVar).toMatch(/^[A-Z_]+$/);
      }
    }
  });

  it("azure has 4 credential fields", () => {
    expect(PLUGIN_CREDENTIALS.azure).toHaveLength(4);
  });

  it("jira has host, email, and apiToken", () => {
    const fields = PLUGIN_CREDENTIALS.jira.map((f) => f.field);
    expect(fields).toContain("host");
    expect(fields).toContain("email");
    expect(fields).toContain("apiToken");
  });
});

describe("AI_ENV_VARS", () => {
  it("has entries for all 12 engines", () => {
    const expected = [
      "anthropic", "openai", "ollama", "google", "bedrock",
      "azure", "mistral", "cohere", "deepseek", "groq", "xai", "openrouter",
    ];
    for (const name of expected) {
      expect(name in AI_ENV_VARS).toBe(true);
    }
  });

  it("ollama requires no API key", () => {
    expect(AI_ENV_VARS.ollama).toBeNull();
  });

  it("bedrock uses AWS credential chain (no key)", () => {
    expect(AI_ENV_VARS.bedrock).toBeNull();
  });

  it("anthropic maps to ANTHROPIC_API_KEY", () => {
    expect(AI_ENV_VARS.anthropic).toBe("ANTHROPIC_API_KEY");
  });

  it("openai maps to OPENAI_API_KEY", () => {
    expect(AI_ENV_VARS.openai).toBe("OPENAI_API_KEY");
  });
});
