import { scrubSecrets } from "./security/secret-box.js";
import { sanitizeString } from "./security/sanitizer.js";

type ShutdownHandler = () => void | Promise<void>;

const handlers: ShutdownHandler[] = [];
let installed = false;
let forceExitTimeout: ReturnType<typeof setTimeout> | null = null;

export function setup(): void {
  if (installed) return;
  installed = true;

  let firstSignal = true;

  const handler = (signal: string) => {
    if (!firstSignal) {
      process.stderr.write(
        "\nForce quit — state may be inconsistent. Run 'rot-balance status' to inspect.\n",
      );
      process.exit(1);
    }

    firstSignal = false;
    process.stderr.write(`\nReceived ${signal}, initiating graceful shutdown...\n`);

    forceExitTimeout = setTimeout(() => {
      process.stderr.write("\nGrace period expired, forcing exit.\n");
      process.exit(1);
    }, 10_000);

    void runHandlers().finally(() => {
      if (forceExitTimeout) clearTimeout(forceExitTimeout);
      process.exit(130);
    });
  };

  process.on("SIGINT", () => handler("SIGINT"));
  process.on("SIGTERM", () => handler("SIGTERM"));
}

export function onShutdown(fn: ShutdownHandler): void {
  handlers.push(fn);
}

async function runHandlers(): Promise<void> {
  for (let i = handlers.length - 1; i >= 0; i--) {
    try {
      await handlers[i]();
    } catch (err) {
      const raw = scrubSecrets(err instanceof Error ? err.message : String(err)) as string;
      process.stderr.write(`Shutdown handler error: ${sanitizeString(raw)}\n`);
    }
  }
}
