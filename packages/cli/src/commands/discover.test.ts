import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mockLoadConfig = vi.fn();
const mockLoadPlugin = vi.fn();

vi.mock("../config.js", () => ({
  loadConfig: (...args: unknown[]) => mockLoadConfig(...args),
}));

vi.mock("../loader.js", () => ({
  loadPlugin: (...args: unknown[]) => mockLoadPlugin(...args),
}));

vi.mock("../ui/spinner.js", () => ({
  withSpinner: async (_text: string, fn: () => Promise<unknown>) => fn(),
}));

import { handleDiscover } from "./discover.js";

describe("handleDiscover", () => {
  let consoleOutput: string[];
  let consoleErrors: string[];
  const originalLog = console.log;
  const originalError = console.error;
  const originalExit = process.exit;

  beforeEach(() => {
    consoleOutput = [];
    consoleErrors = [];
    console.log = (...args: unknown[]) => {
      consoleOutput.push(args.map(String).join(" "));
    };
    console.error = (...args: unknown[]) => {
      consoleErrors.push(args.map(String).join(" "));
    };
    process.exit = vi.fn() as never;
    mockLoadConfig.mockReset();
    mockLoadPlugin.mockReset();
  });

  afterEach(() => {
    console.log = originalLog;
    console.error = originalError;
    process.exit = originalExit;
  });

  it("shows message when no matching plugins found", async () => {
    mockLoadConfig.mockReturnValue({ plugins: { aws: {} } });
    await handleDiscover({ providers: ["nonexistent"] });
    expect(consoleErrors.some((s) => s.includes("No matching plugins"))).toBe(true);
  });

  it("discovers resources from plugins", async () => {
    mockLoadConfig.mockReturnValue({ plugins: { aws: {} } });
    mockLoadPlugin.mockResolvedValue({
      discover: vi.fn().mockResolvedValue({
        resources: [
          { id: "key-1", type: "access-key", name: "test-key", metadata: {} },
        ],
      }),
      destroy: vi.fn(),
    });

    await handleDiscover({ providers: ["aws"] });
    const output = consoleOutput.join("\n");
    expect(output).toContain("Discovered");
    expect(output).toContain("1 resources");
  });

  it("skips plugins without discover method", async () => {
    mockLoadConfig.mockReturnValue({ plugins: { slack: {} } });
    mockLoadPlugin.mockResolvedValue({
      destroy: vi.fn(),
    });

    await handleDiscover({ providers: ["slack"] });
    expect(consoleOutput.some((s) => s.includes("no discover()"))).toBe(true);
  });

  it("outputs JSON when --json flag is set", async () => {
    mockLoadConfig.mockReturnValue({ plugins: { aws: {} } });
    mockLoadPlugin.mockResolvedValue({
      discover: vi.fn().mockResolvedValue({
        resources: [{ id: "key-1", type: "key", name: "k", metadata: {} }],
      }),
      destroy: vi.fn(),
    });

    await handleDiscover({ providers: ["aws"], json: true });
    const jsonOutput = consoleOutput.find((s) => s.startsWith("["));
    expect(jsonOutput).toBeTruthy();
    expect(JSON.parse(jsonOutput!)).toHaveLength(1);
  });

  it("discovers from all configured plugins when no providers specified", async () => {
    mockLoadConfig.mockReturnValue({
      plugins: { aws: {}, github: {} },
    });
    mockLoadPlugin.mockResolvedValue({
      discover: vi.fn().mockResolvedValue({
        resources: [{ id: "r1", type: "t", name: "n", metadata: {} }],
      }),
      destroy: vi.fn(),
    });

    await handleDiscover({});
    const output = consoleOutput.join("\n");
    expect(output).toContain("2 providers");
  });

  it("handles plugin discovery errors gracefully", async () => {
    mockLoadConfig.mockReturnValue({ plugins: { aws: {} } });
    mockLoadPlugin.mockRejectedValue(new Error("connection refused"));

    await handleDiscover({ providers: ["aws"] });
    expect(consoleErrors.some((s) => s.includes("connection refused"))).toBe(true);
  });
});
