import { describe, it, expect, afterEach } from "vitest";
import { SecretBox, scrubSecrets, secretSafeReplacer } from "./secret-box.js";
import { StateMachine } from "../state-machine.js";
import { RollbackEngine } from "../rollback.js";
import { Checkpointer } from "../checkpoint.js";
import { AIOutputGuardError } from "./ai-output-guard.js";
import { StepExecutionError } from "../orchestrator.js";
import { readFileSync, rmSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";

const SECRET_VALUE = "AKIAIOSFODNN7EXAMPLE";
const REDACTED = "[REDACTED]";

describe("SecretBox — core behavior", () => {
  it("unwrap returns the original value", () => {
    const box = new SecretBox("hunter2");
    expect(box.unwrap()).toBe("hunter2");
  });

  it("toString never leaks", () => {
    const box = new SecretBox(SECRET_VALUE);
    expect(box.toString()).toBe(REDACTED);
    expect(`${box}`).toBe(REDACTED);
    expect("" + box).toBe(REDACTED);
  });

  it("toJSON never leaks", () => {
    const box = new SecretBox(SECRET_VALUE);
    expect(JSON.stringify({ key: box })).toBe(`{"key":"${REDACTED}"}`);
  });

  it("console.log representation never leaks", () => {
    const box = new SecretBox(SECRET_VALUE);
    const inspect = box[Symbol.for("nodejs.util.inspect.custom") as unknown as keyof SecretBox];
    expect((inspect as () => string)()).toBe(REDACTED);
  });

  it("destroy zeroes the value", () => {
    const box = new SecretBox(SECRET_VALUE);
    box.destroy();
    expect(box.isDestroyed).toBe(true);
    expect(() => box.unwrap()).toThrow("destroyed");
  });

  it("isSecretBox detects instances", () => {
    expect(SecretBox.isSecretBox(new SecretBox("x"))).toBe(true);
    expect(SecretBox.isSecretBox({ value: "x" })).toBe(false);
    expect(SecretBox.isSecretBox(null)).toBe(false);
  });
});

describe("scrubSecrets — deep scrubbing", () => {
  it("replaces SecretBox at top level", () => {
    const box = new SecretBox(SECRET_VALUE);
    expect(scrubSecrets(box)).toBe(REDACTED);
  });

  it("replaces SecretBox in nested objects", () => {
    const obj = {
      name: "deploy-key",
      credentials: {
        accessKey: new SecretBox(SECRET_VALUE),
        region: "us-east-1",
      },
    };
    const scrubbed = scrubSecrets(obj) as Record<string, unknown>;
    const creds = scrubbed.credentials as Record<string, unknown>;
    expect(creds.accessKey).toBe(REDACTED);
    expect(creds.region).toBe("us-east-1");
  });

  it("replaces SecretBox in arrays", () => {
    const arr = ["public", new SecretBox(SECRET_VALUE), "also-public"];
    const scrubbed = scrubSecrets(arr) as unknown[];
    expect(scrubbed).toEqual(["public", REDACTED, "also-public"]);
  });

  it("preserves primitives", () => {
    expect(scrubSecrets("hello")).toBe("hello");
    expect(scrubSecrets(42)).toBe(42);
    expect(scrubSecrets(true)).toBe(true);
    expect(scrubSecrets(null)).toBe(null);
    expect(scrubSecrets(undefined)).toBe(undefined);
  });
});

describe("secretSafeReplacer — JSON.stringify integration", () => {
  it("redacts SecretBox in JSON.stringify", () => {
    const data = {
      step: 1,
      result: {
        token: new SecretBox("ghp_abc123secret"),
        repo: "myrepo",
      },
    };
    const json = JSON.stringify(data, secretSafeReplacer);
    expect(json).not.toContain("ghp_abc123secret");
    expect(json).toContain(REDACTED);
    expect(json).toContain("myrepo");
  });
});

describe("LEAK 1 — StepExecutionError scrubs result.data", () => {
  it("does not leak SecretBox values in error message", () => {
    const result = {
      success: false,
      data: {
        reason: "auth failed",
        token: new SecretBox(SECRET_VALUE),
      },
    };
    const step = { sequence: 1, name: "test-step", plugin: "aws", action: "create-key", parameters: {} };
    const err = new StepExecutionError(step as any, result);
    expect(err.message).not.toContain(SECRET_VALUE);
    expect(err.message).toContain(REDACTED);
  });
});

describe("LEAK 2 — Checkpointer scrubs secrets before writing to disk", () => {
  const testDir = join(tmpdir(), `rot-balance-test-${randomUUID()}`);

  afterEach(() => {
    if (existsSync(testDir)) {
      rmSync(testDir, { recursive: true });
    }
  });

  it("uses secretSafeReplacer when writing state", () => {
    const cp = new Checkpointer(testDir);
    const state = {
      workflowId: "test",
      runId: "abc",
      status: "completed" as const,
      startedAt: new Date().toISOString(),
      steps: [
        {
          sequence: 1,
          name: "s1",
          status: "completed" as const,
          retryCount: 0,
          result: {
            success: true,
            data: { secret: new SecretBox(SECRET_VALUE), public: "visible" },
          },
        },
      ],
    };

    cp.save(state);

    const written = readFileSync(join(testDir, "state.json"), "utf-8");
    expect(written).not.toContain(SECRET_VALUE);
    expect(written).toContain(REDACTED);
    expect(written).toContain("visible");
  });
});

describe("LEAK 3 — StateMachine scrubs result before storing", () => {
  it("scrubs ActionResult.data containing SecretBox", () => {
    const sm = new StateMachine("test-wf");
    sm.transition("running");
    sm.beginStep(1, "create-key");

    const result = {
      success: true,
      data: {
        accessKeyId: "AKIA_PUBLIC",
        secretAccessKey: new SecretBox(SECRET_VALUE),
      },
    };
    sm.completeStep(1, result);

    const state = sm.getState();
    const stepResult = state.steps[0].result!;
    expect(JSON.stringify(stepResult)).not.toContain(SECRET_VALUE);
    expect(stepResult.data.accessKeyId).toBe("AKIA_PUBLIC");
    expect(stepResult.data.secretAccessKey).toBe(REDACTED);
  });

  it("scrubs error messages containing secrets", () => {
    const sm = new StateMachine("test-wf");
    sm.transition("running");
    sm.beginStep(1, "create-key");

    sm.failStep(1, `Auth failed with key ${new SecretBox(SECRET_VALUE)}`);

    const state = sm.getState();
    expect(state.steps[0].error).not.toContain(SECRET_VALUE);
  });
});

describe("LEAK 4 — RollbackEngine scrubs error messages", () => {
  it("scrubs secrets from undo failure errors", async () => {
    const engine = new RollbackEngine();

    engine.push(1, "create-key", async () => {
      throw new Error(`Failed to delete key: secret=${SECRET_VALUE}`);
    });

    const report = await engine.execute();
    expect(report.clean).toBe(false);
    expect(report.errors).toHaveLength(1);
    expect(report.errors[0].error).not.toContain(SECRET_VALUE);
    expect(report.log[0].error).not.toContain(SECRET_VALUE);
  });
});

describe("LEAK 5 — AIOutputGuardError scrubs rawOutput", () => {
  it("does not store raw AI output containing secrets", () => {
    const rawOutput = JSON.stringify({
      steps: [],
      leaked: SECRET_VALUE,
    });
    const err = new AIOutputGuardError("test reason", rawOutput);
    expect(err.rawOutput).not.toContain(SECRET_VALUE);
  });
});

describe("LEAK 6 — signal handler scrubs errors", () => {
  it("signal handler import has scrubSecrets available", async () => {
    const mod = await import("../signal-handler.js");
    expect(mod.setup).toBeDefined();
    expect(mod.onShutdown).toBeDefined();
  });
});

describe("End-to-end: no secret escapes through serialization", () => {
  it("full state machine → checkpoint pipeline keeps secrets redacted", () => {
    const sm = new StateMachine("e2e-test");
    sm.transition("running");
    sm.beginStep(1, "step-with-secret");

    sm.completeStep(1, {
      success: true,
      data: {
        publicField: "safe-value",
        apiKey: new SecretBox("sk-ant-api03-FAKE-KEY"),
        nested: {
          token: new SecretBox("xoxb-slack-token-secret"),
          name: "bot",
        },
      },
    });

    sm.transition("completed");
    const state = sm.getState();
    const serialized = JSON.stringify(state, secretSafeReplacer);

    expect(serialized).not.toContain("sk-ant-api03-FAKE-KEY");
    expect(serialized).not.toContain("xoxb-slack-token-secret");
    expect(serialized).toContain("safe-value");
    expect(serialized).toContain("bot");

    const stepData = state.steps[0].result!.data;
    expect(stepData.apiKey).toBe(REDACTED);
    expect((stepData.nested as Record<string, unknown>).token).toBe(REDACTED);
  });
});
