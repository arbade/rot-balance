import { describe, it, expect } from "vitest";
import { sanitize, assertNoSecrets, SecretLeakageError } from "./sanitizer.js";

describe("sanitize", () => {
  it("redacts AWS access key patterns", () => {
    const input = { keyId: "AKIAIOSFODNN7EXAMPLE", name: "deploy-bot" };
    const result = sanitize(input);
    expect(result.keyId).toBe("[REDACTED]");
    expect(result.name).toBe("deploy-bot");
  });

  it("redacts GitHub token patterns", () => {
    const input = { token: "ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghij" };
    const result = sanitize(input);
    expect(result.token).toBe("[REDACTED]");
  });

  it("redacts OpenAI API key patterns", () => {
    const input = { key: "sk-proj-ABCDEFGHIJKLMNOPQRSTUVWXYZabcd" };
    const result = sanitize(input);
    expect(result.key).toBe("[REDACTED]");
  });

  it("preserves non-sensitive values", () => {
    const input = {
      provider: "aws",
      status: "Active",
      age_days: 90,
      enabled: true,
    };
    const result = sanitize(input);
    expect(result).toEqual(input);
  });

  it("handles nested objects", () => {
    const input = {
      metadata: {
        safe: "hello",
        secret: "ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghij",
      },
    };
    const result = sanitize(input);
    expect((result.metadata as Record<string, unknown>).safe).toBe("hello");
    expect((result.metadata as Record<string, unknown>).secret).toBe("[REDACTED]");
  });

  it("handles arrays with secrets", () => {
    const input = {
      tokens: ["safe-value", "ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghij"],
    };
    const result = sanitize(input);
    const tokens = result.tokens as string[];
    expect(tokens[0]).toBe("safe-value");
    expect(tokens[1]).toBe("[REDACTED]");
  });

  it("throws in strict mode when secret detected", () => {
    const input = { secret: "ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghij" };
    expect(() => sanitize(input, { strict: true })).toThrow(SecretLeakageError);
  });

  it("detects high-entropy strings", () => {
    // Random base64-like string with high entropy
    const input = { data: "aB3cD4eF5gH6iJ7kL8mN9oP0qR1sT2uV" };
    const result = sanitize(input);
    expect(result.data).toBe("[REDACTED]");
  });
});

describe("assertNoSecrets", () => {
  it("passes for safe data", () => {
    const input = { provider: "aws", keyId: "SOME_SHORT_ID", status: "Active" };
    expect(() => assertNoSecrets(input, "test")).not.toThrow();
  });

  it("throws for data containing secrets", () => {
    const input = { secret: "ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghij" };
    expect(() => assertNoSecrets(input, "test")).toThrow(SecretLeakageError);
  });

  it("error includes field path", () => {
    const input = {
      nested: { deeply: { secret: "ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghij" } },
    };
    try {
      assertNoSecrets(input, "test");
      expect.fail("should have thrown");
    } catch (err) {
      expect((err as SecretLeakageError).fieldPath).toBe("test.nested.deeply.secret");
    }
  });
});
