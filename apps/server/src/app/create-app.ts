import { randomUUID } from "node:crypto";
import Fastify, { type FastifyBaseLogger, type FastifyInstance } from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { type AppConfig, loadConfig } from "../config/index.ts";
import { avatarsFeature } from "../features/avatars/index.ts";
import { frontendFeature } from "../features/frontend/index.ts";
import { gamePermissionsFeature } from "../features/game-permissions/index.ts";
import { healthFeature } from "../features/health/index.ts";
import { placeholderFeature } from "../features/placeholder/index.ts";
import { registerErrorHandlers } from "./error-handler.ts";
import { createLogger } from "./logger.ts";
import { registerOpenApi } from "./openapi.ts";

export interface CreateAppOptions {
  config?: Partial<AppConfig>;
}

export async function createApp(options: CreateAppOptions = {}): Promise<FastifyInstance> {
  const config: AppConfig = {
    ...loadConfig(),
    ...options.config,
  };

  const logger: FastifyBaseLogger = createLogger(config);
  const app = Fastify({
    loggerInstance: logger,
    genReqId: () => `req_${randomUUID()}`,
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  registerErrorHandlers(app);
  await registerOpenApi(app);

  await app.register(healthFeature);
  await app.register(avatarsFeature);
  await app.register(gamePermissionsFeature);
  await app.register(placeholderFeature);

  // Register static React SPA hosting last so its catch-all never shadows server routes.
  await app.register(frontendFeature, {
    webDistDir: config.webDistDir,
    nodeEnv: config.nodeEnv,
  });

  return app;
}
