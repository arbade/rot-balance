import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { existsSync, readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

vi.mock("@clack/prompts", () => ({
  intro: vi.fn(),
  outro: vi.fn(),
  cancel: vi.fn(),
  log: { success: vi.fn(), info: vi.fn(), warn: vi.fn() },
  isCancel: () => false,
  multiselect: vi.fn().mockResolvedValue(["aws", "github"]),
  select: vi.fn().mockResolvedValue("anthropic"),
  confirm: vi.fn().mockResolvedValue(true),
  text: vi.fn().mockResolvedValue("test-goal"),
}));

import { handleInit } from "./init.js";

const TEST_DIR = join(tmpdir(), `rot-balance-init-test-${Date.now()}`);

beforeEach(() => {
  mkdirSync(TEST_DIR, { recursive: true });
});

afterEach(() => {
  rmSync(TEST_DIR, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe("handleInit — non-interactive", () => {
  let originalCwd: typeof process.cwd;

  beforeEach(() => {
    originalCwd = process.cwd;
    process.cwd = () => TEST_DIR;
  });

  afterEach(() => {
    process.cwd = originalCwd;
  });

  it("creates config file with --yes --plugins --engine", async () => {
    await handleInit({
      yes: true,
      plugins: "aws,github",
      engine: "anthropic",
    });

    const configPath = join(TEST_DIR, "rot-balance.config.yaml");
    expect(existsSync(configPath)).toBe(true);

    const content = readFileSync(configPath, "utf-8");
    expect(content).toContain("anthropic");
    expect(content).toContain("$AWS_ACCESS_KEY_ID");
    expect(content).toContain("$GITHUB_TOKEN");
  });

  it("creates .env.example with required env vars", async () => {
    await handleInit({
      yes: true,
      plugins: "aws,github",
      engine: "anthropic",
    });

    const envPath = join(TEST_DIR, ".env.example");
    expect(existsSync(envPath)).toBe(true);

    const content = readFileSync(envPath, "utf-8");
    expect(content).toContain("AWS_ACCESS_KEY_ID");
    expect(content).toContain("AWS_SECRET_ACCESS_KEY");
    expect(content).toContain("GITHUB_TOKEN");
    expect(content).toContain("ANTHROPIC_API_KEY");
  });

  it("updates .gitignore", async () => {
    await handleInit({
      yes: true,
      plugins: "aws",
      engine: "openai",
    });

    const gitignorePath = join(TEST_DIR, ".gitignore");
    expect(existsSync(gitignorePath)).toBe(true);

    const content = readFileSync(gitignorePath, "utf-8");
    expect(content).toContain(".rot-balance/");
    expect(content).toContain(".env");
  });

  it("throws without --plugins and --engine in non-interactive mode", async () => {
    await expect(handleInit({ yes: true })).rejects.toThrow(
      "Non-interactive mode requires --plugins and --engine",
    );
  });

  it("uses custom model when provided", async () => {
    await handleInit({
      yes: true,
      plugins: "aws",
      engine: "openai",
      model: "gpt-4.1",
    });

    const content = readFileSync(join(TEST_DIR, "rot-balance.config.yaml"), "utf-8");
    expect(content).toContain("gpt-4.1");
  });

  it("handles kubernetes (no credentials)", async () => {
    await handleInit({
      yes: true,
      plugins: "kubernetes",
      engine: "ollama",
    });

    const content = readFileSync(join(TEST_DIR, "rot-balance.config.yaml"), "utf-8");
    expect(content).toContain("kubernetes");
    expect(content).toContain("ollama");
  });

  it("does not duplicate .gitignore entries on re-run", async () => {
    await handleInit({ yes: true, plugins: "aws", engine: "anthropic" });
    await handleInit({ yes: true, plugins: "aws", engine: "anthropic" });

    const content = readFileSync(join(TEST_DIR, ".gitignore"), "utf-8");
    const matches = content.match(/\.rot-balance\//g);
    expect(matches).toHaveLength(1);
  });
});
