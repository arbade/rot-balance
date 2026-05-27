import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  PolicyViolationError,
  LockAcquisitionError,
  PluginNotFoundError,
  ActionNotDeclaredError,
  SecretLeakageError,
} from "@rot-balance/core";
import { handleError } from "./error-handler.js";

describe("handleError", () => {
  const originalExit = process.exit;
  const originalConsoleError = console.error;
  let exitCode: number | undefined;
  let errorOutput: string[];

  beforeEach(() => {
    exitCode = undefined;
    errorOutput = [];
    process.exit = ((code?: number) => {
      exitCode = code;
      throw new Error("__EXIT__");
    }) as never;
    console.error = (...args: unknown[]) => {
      errorOutput.push(args.map(String).join(" "));
    };
  });

  afterEach(() => {
    process.exit = originalExit;
    console.error = originalConsoleError;
  });

  it("handles PolicyViolationError", () => {
    expect(() => handleError(new PolicyViolationError("too many steps"))).toThrow("__EXIT__");
    expect(exitCode).toBe(1);
    expect(errorOutput.some((s) => s.includes("Policy violation"))).toBe(true);
  });

  it("handles LockAcquisitionError", () => {
    expect(() => handleError(new LockAcquisitionError("lock held by PID 42"))).toThrow("__EXIT__");
    expect(exitCode).toBe(1);
    expect(errorOutput.some((s) => s.includes("Lock conflict"))).toBe(true);
  });

  it("handles PluginNotFoundError", () => {
    expect(() => handleError(new PluginNotFoundError("unknown-plugin", ["aws", "github"]))).toThrow("__EXIT__");
    expect(exitCode).toBe(1);
    expect(errorOutput.some((s) => s.includes("Plugin not found"))).toBe(true);
  });

  it("handles ActionNotDeclaredError", () => {
    expect(() => handleError(new ActionNotDeclaredError("aws", "bad-action", ["create-key", "delete-key"]))).toThrow("__EXIT__");
    expect(exitCode).toBe(1);
    expect(errorOutput.some((s) => s.includes("Unknown action"))).toBe(true);
  });

  it("handles SecretLeakageError", () => {
    expect(() => handleError(new SecretLeakageError("secret in output"))).toThrow("__EXIT__");
    expect(exitCode).toBe(1);
    expect(errorOutput.some((s) => s.includes("Secret leakage"))).toBe(true);
  });

  it("handles config-not-found errors", () => {
    expect(() => handleError(new Error("Config file not found: /path"))).toThrow("__EXIT__");
    expect(exitCode).toBe(1);
    expect(errorOutput.some((s) => s.includes("No configuration found"))).toBe(true);
  });

  it("handles missing env var errors", () => {
    expect(() => handleError(new Error("Missing environment variables: FOO, BAR"))).toThrow("__EXIT__");
    expect(exitCode).toBe(1);
    expect(errorOutput.some((s) => s.includes("Missing credentials"))).toBe(true);
  });

  it("handles generic errors", () => {
    expect(() => handleError(new Error("something went wrong"))).toThrow("__EXIT__");
    expect(exitCode).toBe(1);
    expect(errorOutput.some((s) => s.includes("something went wrong"))).toBe(true);
  });

  it("handles non-Error thrown values", () => {
    expect(() => handleError("string error")).toThrow("__EXIT__");
    expect(exitCode).toBe(1);
    expect(errorOutput.some((s) => s.includes("string error"))).toBe(true);
  });
});
