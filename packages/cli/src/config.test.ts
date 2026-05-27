import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  loadConfig,
  configExists,
  getConfigPath,
  serializeConfig,
  resolveCredentials,
  resolveAIConfig,
} from "./config.js";

const TEST_DIR = join(tmpdir(), `rot-balance-config-test-${Date.now()}`);

function writeConfig(content: string): void {
  writeFileSync(join(TEST_DIR, "rot-balance.config.yaml"), content, "utf-8");
}

const VALID_YAML = `
version: "1"
ai:
  engine: anthropic
  model: claude-sonnet-4-20250514
plugins:
  aws:
    credentials:
      accessKeyId: $AWS_ACCESS_KEY_ID
      secretAccessKey: $AWS_SECRET_ACCESS_KEY
  github:
    credentials:
      token: $GITHUB_TOKEN
`;

beforeEach(() => {
  mkdirSync(TEST_DIR, { recursive: true });
});

afterEach(() => {
  rmSync(TEST_DIR, { recursive: true, force: true });
});

describe("getConfigPath", () => {
  it("returns path with custom cwd", () => {
    expect(getConfigPath("/some/dir")).toBe("/some/dir/rot-balance.config.yaml");
  });

  it("uses process.cwd when no cwd given", () => {
    const path = getConfigPath();
    expect(path).toContain("rot-balance.config.yaml");
  });
});

describe("configExists", () => {
  it("returns false when no config file", () => {
    expect(configExists(TEST_DIR)).toBe(false);
  });

  it("returns true when config file exists", () => {
    writeConfig(VALID_YAML);
    expect(configExists(TEST_DIR)).toBe(true);
  });
});

describe("loadConfig", () => {
  it("throws when config file does not exist", () => {
    expect(() => loadConfig(TEST_DIR)).toThrow("Config file not found");
  });

  it("parses a valid config", () => {
    writeConfig(VALID_YAML);
    const config = loadConfig(TEST_DIR);
    expect(config.version).toBe("1");
    expect(config.ai.engine).toBe("anthropic");
    expect(config.ai.model).toBe("claude-sonnet-4-20250514");
    expect(config.plugins.aws.credentials?.accessKeyId).toBe("$AWS_ACCESS_KEY_ID");
    expect(config.plugins.github.credentials?.token).toBe("$GITHUB_TOKEN");
  });

  it("throws on missing version", () => {
    writeConfig(`
ai:
  engine: anthropic
  model: gpt-4o
plugins: {}
`);
    expect(() => loadConfig(TEST_DIR)).toThrow("version");
  });

  it("throws on missing ai block", () => {
    writeConfig(`
version: "1"
plugins: {}
`);
    expect(() => loadConfig(TEST_DIR)).toThrow("ai");
  });

  it("throws on missing ai.engine", () => {
    writeConfig(`
version: "1"
ai:
  model: gpt-4o
plugins: {}
`);
    expect(() => loadConfig(TEST_DIR)).toThrow("ai.engine");
  });

  it("throws on missing ai.model", () => {
    writeConfig(`
version: "1"
ai:
  engine: openai
plugins: {}
`);
    expect(() => loadConfig(TEST_DIR)).toThrow("ai.model");
  });

  it("throws on missing plugins block", () => {
    writeConfig(`
version: "1"
ai:
  engine: openai
  model: gpt-4o
`);
    expect(() => loadConfig(TEST_DIR)).toThrow("plugins");
  });

  it("throws on non-string credential values", () => {
    writeConfig(`
version: "1"
ai:
  engine: openai
  model: gpt-4o
plugins:
  aws:
    credentials:
      accessKeyId: 12345
`);
    expect(() => loadConfig(TEST_DIR)).toThrow("must be a string");
  });

  it("parses config with fallback AI chain", () => {
    writeConfig(`
version: "1"
ai:
  engine: anthropic
  model: claude-sonnet-4-20250514
  fallback:
    engine: openai
    model: gpt-4o
plugins: {}
`);
    const config = loadConfig(TEST_DIR);
    expect(config.ai.fallback?.engine).toBe("openai");
    expect(config.ai.fallback?.model).toBe("gpt-4o");
  });

  it("parses config with policy section", () => {
    writeConfig(`
version: "1"
ai:
  engine: anthropic
  model: claude-sonnet-4-20250514
plugins: {}
policy:
  maxSteps: 10
  requireApproval: false
`);
    const config = loadConfig(TEST_DIR);
    expect(config.policy?.maxSteps).toBe(10);
    expect(config.policy?.requireApproval).toBe(false);
  });
});

describe("serializeConfig", () => {
  it("serializes config to YAML string", () => {
    const config = {
      version: "1",
      ai: { engine: "openai", model: "gpt-4o" },
      plugins: { aws: { credentials: { key: "$AWS_KEY" } } },
    };
    const yaml = serializeConfig(config);
    expect(yaml).toContain("version:");
    expect(yaml).toContain("openai");
    expect(yaml).toContain("$AWS_KEY");
  });
});

describe("resolveCredentials", () => {
  it("resolves $ENV_VAR references from environment", () => {
    const original = process.env.TEST_CRED_KEY;
    process.env.TEST_CRED_KEY = "my-secret-value";

    try {
      const result = resolveCredentials({
        credentials: { token: "$TEST_CRED_KEY" },
      });
      expect(result.credentials.token).toBe("my-secret-value");
    } finally {
      if (original === undefined) {
        delete process.env.TEST_CRED_KEY;
      } else {
        process.env.TEST_CRED_KEY = original;
      }
    }
  });

  it("throws on missing environment variables", () => {
    delete process.env.NONEXISTENT_ROT_VAR;
    expect(() =>
      resolveCredentials({
        credentials: { token: "$NONEXISTENT_ROT_VAR" },
      }),
    ).toThrow("Missing environment variables");
  });

  it("passes through non-$ prefixed values directly", () => {
    const result = resolveCredentials({
      credentials: { region: "us-east-1" },
    });
    expect(result.credentials.region).toBe("us-east-1");
  });

  it("returns empty credentials when block has none", () => {
    const result = resolveCredentials({});
    expect(result.credentials).toEqual({});
  });

  it("preserves options passthrough", () => {
    const result = resolveCredentials({
      options: { timeout: 5000 },
    });
    expect(result.options).toEqual({ timeout: 5000 });
  });
});

describe("resolveAIConfig", () => {
  it("resolves a simple AI config block", () => {
    const result = resolveAIConfig({
      engine: "anthropic",
      model: "claude-sonnet-4-20250514",
    });
    expect(result.engine).toBe("anthropic");
    expect(result.model).toBe("claude-sonnet-4-20250514");
  });

  it("resolves AI config with temperature", () => {
    const result = resolveAIConfig({
      engine: "openai",
      model: "gpt-4o",
      temperature: 0.7,
    });
    expect(result.temperature).toBe(0.7);
  });

  it("resolves nested fallback chain", () => {
    const result = resolveAIConfig({
      engine: "anthropic",
      model: "claude-sonnet-4-20250514",
      fallback: {
        engine: "openai",
        model: "gpt-4o",
        fallback: {
          engine: "ollama",
          model: "llama3.2",
        },
      },
    });
    expect(result.engine).toBe("anthropic");
    expect(result.fallback?.engine).toBe("openai");
    expect(result.fallback?.fallback?.engine).toBe("ollama");
  });
});
