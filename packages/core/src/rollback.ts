import type { UndoFunction } from "./types/plugin.js";
import type { RollbackLogEntry } from "./types/execution.js";
import { scrubSecrets } from "./security/secret-box.js";
import { sanitizeString } from "./security/sanitizer.js";

interface RollbackEntry {
  sequence: number;
  name: string;
  undo: UndoFunction;
}

export interface RollbackReport {
  totalSteps: number;
  succeeded: number;
  failed: number;
  errors: Array<{ sequence: number; name: string; error: string }>;
  log: RollbackLogEntry[];
  clean: boolean;
}

export class RollbackEngine {
  private stack: RollbackEntry[] = [];

  push(sequence: number, name: string, undo: UndoFunction): void {
    this.stack.push({ sequence, name, undo });
  }

  async execute(): Promise<RollbackReport> {
    const errors: RollbackReport["errors"] = [];
    const log: RollbackLogEntry[] = [];

    for (let i = this.stack.length - 1; i >= 0; i--) {
      const entry = this.stack[i];
      const logEntry: RollbackLogEntry = {
        sequence: entry.sequence,
        stepName: entry.name,
        status: "pending",
        timestamp: new Date().toISOString(),
      };

      try {
        await entry.undo();
        logEntry.status = "success";
      } catch (err) {
        logEntry.status = "failed";
        const raw = err instanceof Error ? err.message : String(err);
        const message = sanitizeString(scrubSecrets(raw) as string);
        logEntry.error = message;
        errors.push({ sequence: entry.sequence, name: entry.name, error: message });
      }

      log.push(logEntry);
    }

    this.stack = [];

    return {
      totalSteps: log.length,
      succeeded: log.filter((e) => e.status === "success").length,
      failed: errors.length,
      errors,
      log,
      clean: errors.length === 0,
    };
  }

  depth(): number {
    return this.stack.length;
  }

  clear(): void {
    this.stack = [];
  }
}
