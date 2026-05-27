import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerResources } from "./resources.js";

vi.mock("node:fs", () => ({
  existsSync: vi.fn().mockReturnValue(false),
  readFileSync: vi.fn().mockReturnValue(""),
  readdirSync: vi.fn().mockReturnValue([]),
}));

const mockCheckpointerState = { value: null as unknown };

vi.mock("@rot-balance/core", () => ({
  Checkpointer: class MockCheckpointer {
    load() { return mockCheckpointerState.value; }
    save() {}
    exists() { return false; }
    clear() {}
  },
}));

describe("registerResources", () => {
  let server: McpServer;
  let registeredResources: Map<string, { uri: string; metadata: unknown; handler: Function }>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockCheckpointerState.value = null;
    server = new McpServer({ name: "test", version: "0.1.0" });
    registeredResources = new Map();

    vi.spyOn(server, "resource").mockImplementation((...args: unknown[]) => {
      const name = args[0] as string;
      const uri = args[1] as string;
      if (args.length === 3) {
        registeredResources.set(name, { uri, metadata: {}, handler: args[2] as Function });
      } else if (args.length === 4) {
        registeredResources.set(name, { uri, metadata: args[2], handler: args[3] as Function });
      }
      return {} as any;
    });

    registerResources(server);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("registers all 4 resources", () => {
    expect(registeredResources.size).toBe(4);
    expect(registeredResources.has("config")).toBe(true);
    expect(registeredResources.has("execution-state")).toBe(true);
    expect(registeredResources.has("plugins")).toBe(true);
    expect(registeredResources.has("templates")).toBe(true);
  });

  describe("config resource", () => {
    it("uses rot-balance:// URI scheme", () => {
      expect(registeredResources.get("config")!.uri).toBe("rot-balance://config");
    });

    it("returns not-found message when config does not exist", async () => {
      vi.mocked(existsSync).mockReturnValue(false);

      const handler = registeredResources.get("config")!.handler;
      const uri = new URL("rot-balance://config");
      const result = await handler(uri);
      expect(result.contents[0].text).toContain("No rot-balance.config.yaml found");
    });

    it("returns config content when file exists", async () => {
      const configYaml = `version: "1"\nai:\n  engine: anthropic\n  model: claude-sonnet-4-20250514\nplugins:\n  aws: {}`;
      vi.mocked(existsSync).mockReturnValue(true);
      vi.mocked(readFileSync).mockReturnValue(configYaml);

      const handler = registeredResources.get("config")!.handler;
      const uri = new URL("rot-balance://config");
      const result = await handler(uri);
      expect(result.contents[0].text).toBe(configYaml);
      expect(result.contents[0].mimeType).toBe("text/yaml");
    });

    it("returns URI in contents", async () => {
      vi.mocked(existsSync).mockReturnValue(false);

      const handler = registeredResources.get("config")!.handler;
      const uri = new URL("rot-balance://config");
      const result = await handler(uri);
      expect(result.contents[0].uri).toBe("rot-balance://config");
    });
  });

  describe("execution-state resource", () => {
    it("uses rot-balance://state URI", () => {
      expect(registeredResources.get("execution-state")!.uri).toBe("rot-balance://state");
    });

    it("returns no-execution JSON when no state exists", async () => {
      const handler = registeredResources.get("execution-state")!.handler;
      const uri = new URL("rot-balance://state");
      const result = await handler(uri);
      const parsed = JSON.parse(result.contents[0].text);
      expect(parsed.status).toBe("none");
    });

    it("returns state JSON when execution exists", async () => {
      mockCheckpointerState.value = {
        workflowId: "wf-1",
        runId: "run-1",
        status: "completed",
        startedAt: "2026-05-25T00:00:00Z",
        steps: [],
      };

      const handler = registeredResources.get("execution-state")!.handler;
      const uri = new URL("rot-balance://state");
      const result = await handler(uri);
      const parsed = JSON.parse(result.contents[0].text);
      expect(parsed.workflowId).toBe("wf-1");
      expect(parsed.status).toBe("completed");
      expect(result.contents[0].mimeType).toBe("application/json");
    });
  });

  describe("plugins resource", () => {
    it("uses rot-balance://plugins URI", () => {
      expect(registeredResources.get("plugins")!.uri).toBe("rot-balance://plugins");
    });

    it("returns all 8 plugins", async () => {
      const handler = registeredResources.get("plugins")!.handler;
      const uri = new URL("rot-balance://plugins");
      const result = await handler(uri);
      const parsed = JSON.parse(result.contents[0].text);
      expect(Object.keys(parsed)).toEqual(
        expect.arrayContaining(["aws", "github", "slack", "kubernetes", "gcp", "azure", "jira", "linear"]),
      );
      expect(Object.keys(parsed)).toHaveLength(8);
    });

    it("includes actions for each plugin", async () => {
      const handler = registeredResources.get("plugins")!.handler;
      const uri = new URL("rot-balance://plugins");
      const result = await handler(uri);
      const parsed = JSON.parse(result.contents[0].text);
      expect(parsed.aws.actions).toContain("rotateAccessKey");
      expect(parsed.github.actions).toContain("createOrUpdateSecret");
      expect(parsed.slack.actions).toContain("sendMessage");
    });

    it("includes descriptions for each plugin", async () => {
      const handler = registeredResources.get("plugins")!.handler;
      const uri = new URL("rot-balance://plugins");
      const result = await handler(uri);
      const parsed = JSON.parse(result.contents[0].text);
      expect(parsed.aws.description).toContain("AWS");
      expect(parsed.kubernetes.description).toContain("Kubernetes");
    });
  });

  describe("templates resource", () => {
    it("uses rot-balance://templates URI", () => {
      expect(registeredResources.get("templates")!.uri).toBe("rot-balance://templates");
    });

    it("lists builtin templates", async () => {
      vi.mocked(existsSync).mockReturnValue(false);

      const handler = registeredResources.get("templates")!.handler;
      const uri = new URL("rot-balance://templates");
      const result = await handler(uri);
      const parsed = JSON.parse(result.contents[0].text);
      expect(parsed["key-rotation"]).toBeDefined();
      expect(parsed["secret-sync"]).toBeDefined();
    });

    it("marks templates as available when files exist", async () => {
      vi.mocked(existsSync).mockReturnValue(true);

      const handler = registeredResources.get("templates")!.handler;
      const uri = new URL("rot-balance://templates");
      const result = await handler(uri);
      const parsed = JSON.parse(result.contents[0].text);
      expect(parsed["key-rotation"].available).toBe(true);
    });

    it("marks templates as unavailable when files missing", async () => {
      vi.mocked(existsSync).mockReturnValue(false);

      const handler = registeredResources.get("templates")!.handler;
      const uri = new URL("rot-balance://templates");
      const result = await handler(uri);
      const parsed = JSON.parse(result.contents[0].text);
      expect(parsed["key-rotation"].available).toBe(false);
    });
  });
});
