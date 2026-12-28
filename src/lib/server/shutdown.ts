import { logger } from "./logger";

let shuttingDown = false;
let handlersRegistered = false;
const startedAt = Date.now();

export function isShuttingDown(): boolean {
  return shuttingDown;
}

export function getUptimeSeconds(): number {
  return Math.floor((Date.now() - startedAt) / 1000);
}

export function registerShutdownHandlers(): void {
  if (handlersRegistered || typeof process === "undefined") {
    return;
  }
  handlersRegistered = true;

  const handleSignal = (signal: NodeJS.Signals) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, "Received shutdown signal, draining in-flight requests");

    // Allow active serverless/Node responses a brief drain window before exiting
    setTimeout(() => {
      logger.info({ signal }, "Shutdown drain complete");
      process.exit(0);
    }, 250).unref();
  };

  process.once("SIGTERM", handleSignal);
  process.once("SIGINT", handleSignal);
}

registerShutdownHandlers();
