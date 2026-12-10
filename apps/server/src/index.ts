import { createApp } from "./app/create-app.ts";
import { createLogger } from "./app/logger.ts";
import { ConfigError, loadConfig, nodeEnvSchema } from "./config/index.ts";

const SHUTDOWN_SIGNALS: readonly NodeJS.Signals[] = ["SIGINT", "SIGTERM"];

async function main(): Promise<void> {
  const config = loadConfig();
  const app = await createApp({ config });

  try {
    await app.listen({ host: config.host, port: config.port });
  } catch (error) {
    await app.close().catch(() => {});
    throw error;
  }

  let isShuttingDown = false;
  const shutdown = async (signal: NodeJS.Signals): Promise<void> => {
    if (isShuttingDown) {
      return;
    }
    isShuttingDown = true;
    app.log.info({ signal }, "Received shutdown signal; closing Fastify server");

    try {
      await app.close();
      process.exit(0);
    } catch (error) {
      app.log.error({ err: error }, "Error during graceful shutdown");
      process.exit(1);
    }
  };

  for (const signal of SHUTDOWN_SIGNALS) {
    process.once(signal, () => {
      void shutdown(signal);
    });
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

  logger.flush(() => {
    process.exit(1);
  });
});
