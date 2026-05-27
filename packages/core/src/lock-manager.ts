import { writeFileSync, readFileSync, unlinkSync, existsSync } from "node:fs";

const DEFAULT_LOCK_PATH = ".rot-balance.lock";

export class LockAcquisitionError extends Error {
  constructor(
    public readonly lockPath: string,
    public readonly holdingPid: number | null,
  ) {
    const msg = holdingPid
      ? `Another rot-balance instance is running (PID ${holdingPid}). Lock: ${lockPath}`
      : `Lock file exists: ${lockPath}`;
    super(msg);
    this.name = "LockAcquisitionError";
  }
}

export class LockManager {
  private lockPath: string;
  private acquired = false;

  constructor(lockPath?: string) {
    this.lockPath = lockPath ?? DEFAULT_LOCK_PATH;
  }

  acquire(): void {
    if (existsSync(this.lockPath)) {
      const content = readFileSync(this.lockPath, "utf-8").trim();
      const pid = Number.parseInt(content, 10);

      if (!Number.isNaN(pid) && isProcessAlive(pid)) {
        throw new LockAcquisitionError(this.lockPath, pid);
      }

      // Stale lock — PID is dead
      unlinkSync(this.lockPath);
    }

    writeFileSync(this.lockPath, String(process.pid), { mode: 0o600 });
    this.acquired = true;
  }

  release(): void {
    if (!this.acquired) return;
    try {
      unlinkSync(this.lockPath);
    } catch {
      // Lock file may already be removed
    }
    this.acquired = false;
  }

  isStale(): boolean {
    if (!existsSync(this.lockPath)) return false;
    const content = readFileSync(this.lockPath, "utf-8").trim();
    const pid = Number.parseInt(content, 10);
    return !Number.isNaN(pid) && !isProcessAlive(pid);
  }

  isLocked(): boolean {
    return existsSync(this.lockPath);
  }
}

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
