import { randomUUID } from "node:crypto";
import type { ReadinessCheckStatus } from "@opengames-labs/protocol";
import Fastify, { type FastifyBaseLogger, type FastifyInstance } from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { type AppConfig, loadConfig } from "../config/index.ts";
import {
  type AuthGuards,
  authFeature,
  createAuth,
  createAuthGuards,
} from "../features/auth/index.ts";
import { catalogsFeature } from "../features/catalogs/index.ts";
import { frontendFeature } from "../features/frontend/index.ts";
import { gamesFeature } from "../features/games/index.ts";
import { healthFeature } from "../features/health/index.ts";
import { runtimeApiFeature } from "../features/runtime-api/index.ts";
import { createDatabase } from "../shared/db/client.ts";
import { runMigrations } from "../shared/db/migrate.ts";
import { createS3Storage } from "../shared/storage/index.ts";
import { registerErrorHandlers } from "./error-handler.ts";
import { createLogger } from "./logger.ts";
import { registerOpenApi } from "./openapi.ts";

declare module "fastify" {
  interface FastifyInstance {
    authGuards: AuthGuards;
  }
}

export interface CreateAppOptions {
  config?: AppConfig;
}

export async function createApp(options: CreateAppOptions = {}): Promise<FastifyInstance> {
  const config = options.config ?? loadConfig();

  const logger: FastifyBaseLogger = createLogger(config);
  const database = config.databaseUrl
    ? createDatabase(config.databaseUrl, (error) => {
        logger.error({ err: error }, "Unexpected PostgreSQL pool error on idle client");
      })
    : undefined;
  const storage = config.s3 ? createS3Storage(config.s3) : undefined;

  const closeResources = async (): Promise<void> => {
    storage?.close();
    await database?.close();
  };

  try {
    if (config.autoMigrate && database) {
      logger.info("Running database migrations");
      await runMigrations(database.pool);
      logger.info("Database migrations completed");
    }

    const auth =
      database && config.betterAuthSecret
        ? createAuth({
            db: database.db,
            appOrigin: config.appOrigin,
            secret: config.betterAuthSecret,
          })
        : undefined;
    const authGuards = createAuthGuards(auth, config.appOrigin);

    const app = Fastify({
      loggerInstance: logger,
      genReqId: () => `req_${randomUUID()}`,
    });

    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    app.decorate("authGuards", authGuards);

    app.addHook("onClose", closeResources);

    registerErrorHandlers(app);
    await registerOpenApi(app);

    const hasReadinessChecks = Boolean(database || storage);
    await app.register(
      healthFeature,
      hasReadinessChecks
        ? {
            checkReadiness: async () => {
              const checks: Record<string, ReadinessCheckStatus> = {};
              const tasks: Array<Promise<void>> = [];

              if (database) {
                tasks.push(
                  database.checkHealth().then((ok) => {
                    checks.postgres = ok ? "ok" : "unavailable";
                  }),
                );
              }
              if (storage) {
                tasks.push(
                  storage.checkHealth().then((ok) => {
                    checks.s3 = ok ? "ok" : "unavailable";
                  }),
                );
              }

              await Promise.all(tasks);
              const ready = Object.values(checks).every((status) => status === "ok");
              return { ready, checks };
            },
          }
        : {},
    );

    await app.register(authFeature, {
      auth,
      appOrigin: config.appOrigin,
    });

    await app.register(catalogsFeature, {
      db: database?.db,
      fetchTimeoutMs: config.catalogFetchTimeoutMs,
      maxBytes: config.catalogMaxBytes,
      maxRedirects: config.catalogMaxRedirects,
      allowedHosts: config.catalogAllowedHosts,
    });

    await app.register(gamesFeature, {
      db: database?.db,
      gamesOrigin: config.gamesOrigin,
    });

    await app.register(runtimeApiFeature, {
      db: database?.db,
      storage,
      primaryToken: config.runtimeApiToken,
      nextToken: config.runtimeApiTokenNext,
      snapshotRetentionCount: config.snapshotRetentionCount,
      snapshotMaxBytes: config.snapshotMaxBytes,
    });

    // Register static React SPA hosting last so its catch-all never shadows server routes.
    await app.register(frontendFeature, {
      webDistDir: config.webDistDir,
      nodeEnv: config.nodeEnv,
    });

    return app;
  } catch (error) {
    await closeResources().catch(() => {});
    throw error;
  }
}
