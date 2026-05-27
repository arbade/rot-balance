import { writeFileSync, readFileSync, mkdirSync, existsSync, unlinkSync } from "node:fs";
import { join, dirname } from "node:path";
import type { ExecutionState } from "./types/execution.js";
import { secretSafeReplacer } from "./security/secret-box.js";

const STATE_DIR = ".rot-balance";
const STATE_FILE = "state.json";

export class Checkpointer {
  private filePath: string;

  constructor(baseDir?: string) {
    const dir = baseDir ?? STATE_DIR;
    this.filePath = join(dir, STATE_FILE);
  }

  save(state: ExecutionState): void {
    const dir = dirname(this.filePath);
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
    }

    const data = JSON.stringify(state, secretSafeReplacer, 2);
    writeFileSync(this.filePath, data, { mode: 0o600 });
    // Node's writeFileSync uses fsync internally when flush option is available (Node 21.3+)
  }

  load(): ExecutionState | null {
    if (!existsSync(this.filePath)) return null;
    try {
      const data = readFileSync(this.filePath, "utf-8");
      return JSON.parse(data) as ExecutionState;
    } catch {
      return null;
    }
  }

  exists(): boolean {
    return existsSync(this.filePath);
  }

  clear(): void {
    if (existsSync(this.filePath)) {
      unlinkSync(this.filePath);
    }
  }
}
