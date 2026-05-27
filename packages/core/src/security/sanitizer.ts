const SECRET_PATTERNS = [
  /(?:AKIA|ABIA|ACCA|ASIA)[0-9A-Z]{16}/,                    // AWS Access Key ID
  /[A-Za-z0-9/+=]{40}/,                                       // AWS Secret Access Key
  /gh[ps]_[A-Za-z0-9]{36,}/,                                  // GitHub Token
  /xox[bpsa]-[A-Za-z0-9-]+/,                                  // Slack Token
  /sk-[A-Za-z0-9]{20,}/,                                      // OpenAI API Key
  /sk-ant-[A-Za-z0-9-]{80,}/,                                 // Anthropic API Key
  /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, // JWT
];

const REDACTED = "[REDACTED]";

export class SecretLeakageError extends Error {
  constructor(
    public readonly fieldPath: string,
    public readonly patternName: string,
  ) {
    super(
      `SECURITY ALERT: Potential secret detected at '${fieldPath}' (pattern: ${patternName}). Payload was NOT sent to AI engine.`,
    );
    this.name = "SecretLeakageError";
  }
}

function shannonEntropy(str: string): number {
  const freq = new Map<string, number>();
  for (const ch of str) {
    freq.set(ch, (freq.get(ch) ?? 0) + 1);
  }
  let entropy = 0;
  for (const count of freq.values()) {
    const p = count / str.length;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}

function matchesSecretPattern(value: string): string | null {
  for (const pattern of SECRET_PATTERNS) {
    if (pattern.test(value)) {
      return pattern.source;
    }
  }
  if (value.length > 20 && !value.includes(" ") && shannonEntropy(value) > 4.5) {
    return "high-entropy-string";
  }
  return null;
}

export function sanitize(
  data: Record<string, unknown>,
  options: { strict?: boolean } = {},
): Record<string, unknown> {
  return sanitizeObject(data, "", options.strict ?? false);
}

export function sanitizeString(value: string): string {
  let result = value;
  for (const pattern of SECRET_PATTERNS) {
    result = result.replace(new RegExp(pattern.source, "g"), REDACTED);
  }
  return result;
}

export function assertNoSecrets(
  data: Record<string, unknown>,
  context: string,
): void {
  checkForSecrets(data, context);
}

function sanitizeObject(
  obj: Record<string, unknown>,
  path: string,
  strict: boolean,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(obj)) {
    const currentPath = path ? `${path}.${key}` : key;

    if (typeof value === "string") {
      const pattern = matchesSecretPattern(value);
      if (pattern) {
        if (strict) {
          throw new SecretLeakageError(currentPath, pattern);
        }
        result[key] = REDACTED;
      } else {
        result[key] = value;
      }
    } else if (Array.isArray(value)) {
      result[key] = value.map((item, i) => {
        if (typeof item === "object" && item !== null) {
          return sanitizeObject(
            item as Record<string, unknown>,
            `${currentPath}[${i}]`,
            strict,
          );
        }
        if (typeof item === "string") {
          const pattern = matchesSecretPattern(item);
          if (pattern) {
            if (strict) {
              throw new SecretLeakageError(`${currentPath}[${i}]`, pattern);
            }
            return REDACTED;
          }
        }
        return item;
      });
    } else if (typeof value === "object" && value !== null) {
      result[key] = sanitizeObject(
        value as Record<string, unknown>,
        currentPath,
        strict,
      );
    } else {
      result[key] = value;
    }
  }

  return result;
}

function checkForSecrets(obj: Record<string, unknown>, path: string): void {
  for (const [key, value] of Object.entries(obj)) {
    const currentPath = path ? `${path}.${key}` : key;

    if (typeof value === "string") {
      const pattern = matchesSecretPattern(value);
      if (pattern) {
        throw new SecretLeakageError(currentPath, pattern);
      }
    } else if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) {
        const item = value[i];
        if (typeof item === "string") {
          const pattern = matchesSecretPattern(item);
          if (pattern) {
            throw new SecretLeakageError(`${currentPath}[${i}]`, pattern);
          }
        } else if (typeof item === "object" && item !== null) {
          checkForSecrets(item as Record<string, unknown>, `${currentPath}[${i}]`);
        }
      }
    } else if (typeof value === "object" && value !== null) {
      checkForSecrets(value as Record<string, unknown>, currentPath);
    }
  }
}
