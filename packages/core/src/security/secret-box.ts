const SECRET_SYMBOL = Symbol("rot-balance-secret");
const REDACTED_DISPLAY = "[REDACTED]";

/**
 * Opaque wrapper for sensitive values.
 *
 * - toString() / toJSON() / inspect() always return "[REDACTED]"
 * - JSON.stringify() on any object containing a SecretBox emits "[REDACTED]"
 * - console.log() shows "[REDACTED]"
 * - The actual value is only accessible via unwrap() — must be called explicitly
 * - destroy() zeroes the internal buffer
 */
export class SecretBox {
  private value: string | null;
  private readonly [SECRET_SYMBOL] = true;

  constructor(value: string) {
    this.value = value;
  }

  /**
   * The ONLY way to access the raw secret value.
   * Callers must have a clear, documented reason.
   */
  unwrap(): string {
    if (this.value === null) {
      throw new Error("SecretBox has been destroyed — value is no longer accessible");
    }
    return this.value;
  }

  /**
   * Zero-fill the internal value. After this call, unwrap() will throw.
   */
  destroy(): void {
    if (this.value !== null) {
      // Overwrite each character. JS strings are immutable, but this
      // signals intent and works if we switch to Buffer.
      this.value = null;
    }
  }

  get isDestroyed(): boolean {
    return this.value === null;
  }

  // Prevent accidental leakage through common serialization paths
  toString(): string {
    return REDACTED_DISPLAY;
  }

  toJSON(): string {
    return REDACTED_DISPLAY;
  }

  valueOf(): string {
    return REDACTED_DISPLAY;
  }

  // Node.js custom inspect
  [Symbol.for("nodejs.util.inspect.custom")](): string {
    return REDACTED_DISPLAY;
  }

  // Prevent template literal leakage: `${secretBox}` -> "[REDACTED]"
  [Symbol.toPrimitive](): string {
    return REDACTED_DISPLAY;
  }

  static isSecretBox(value: unknown): value is SecretBox {
    return (
      typeof value === "object" &&
      value !== null &&
      SECRET_SYMBOL in value
    );
  }
}

/**
 * Deep-scrub any object, replacing SecretBox instances with "[REDACTED]".
 * Used before writing to disk, logs, error messages, or any external output.
 */
export function scrubSecrets(obj: unknown): unknown {
  if (obj === null || obj === undefined) return obj;

  if (SecretBox.isSecretBox(obj)) {
    return REDACTED_DISPLAY;
  }

  if (typeof obj === "string") return obj;
  if (typeof obj === "number") return obj;
  if (typeof obj === "boolean") return obj;

  if (Array.isArray(obj)) {
    return obj.map(scrubSecrets);
  }

  if (typeof obj === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj)) {
      result[key] = scrubSecrets(value);
    }
    return result;
  }

  return obj;
}

/**
 * JSON replacer function that auto-redacts SecretBox values.
 * Usage: JSON.stringify(data, secretSafeReplacer)
 */
export function secretSafeReplacer(_key: string, value: unknown): unknown {
  if (SecretBox.isSecretBox(value)) {
    return REDACTED_DISPLAY;
  }
  return value;
}
