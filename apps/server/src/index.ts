import type { FastifyBaseLogger } from "fastify";
import type { Logger } from "pino";
import { createApp } from "./app/create-app.ts";
import { createLogger } from "./app/logger.ts";
import { ConfigError, loadConfig, nodeEnvSchema } from "./config/index.ts";

const SHUTDOWN_SIGNALS: readonly NodeJS.Signals[] = ["SIGINT", "SIGTERM"];

function flushAndExit(logger: FastifyBaseLogger | Logger, exitCode: number): void {
  if ("flush" in logger && typeof logger.flush === "function") {
    logger.flush(() => {
      process.exit(exitCode);
    });
    return;
  }
  process.exit(exitCode);
}

async function main(): Promise<void> {
  const config = loadConfig();
  const app = await createApp({ config });

  let isShuttingDown = false;
  const onSignal = (signal: NodeJS.Signals): void => {
    // Keep listening via process.on so duplicate signals do not trigger default termination mid-shutdown.
    if (isShuttingDown) {
      return;
    }
    isShuttingDown = true;
    app.log.info({ signal }, "Received shutdown signal, closing Fastify server");

    void app
      .close()
      .then(() => {
        flushAndExit(app.log, 0);
      })
      .catch((error: unknown) => {
        app.log.error({ err: error }, "Error during graceful shutdown");
        flushAndExit(app.log, 1);
      });
  };

  for (const signal of SHUTDOWN_SIGNALS) {
    process.on(signal, onSignal);
  }

  try {
    await app.listen({ host: config.host, port: config.port });
  } catch (error) {
    if (isShuttingDown) {
      return;
    }
    await app.close().catch(() => {});
    throw error;
  }
}

main().catch((error: unknown) => {
  const nodeEnv = nodeEnvSchema.catch("production").parse(process.env.NODE_ENV);
  const logger = createLogger({ nodeEnv, logLevel: "fatal" });

  if (error instanceof ConfigError) {
    logger.fatal({ issues: error.issues }, error.message);
  } else {
    logger.fatal({ err: error }, "Failed to start OpenGames App server");
  }

  flushAndExit(logger, 1);
});
