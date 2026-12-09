import fastifySwagger from "@fastify/swagger";
import type { FastifyInstance } from "fastify";
import { jsonSchemaTransform } from "fastify-type-provider-zod";

/**
 * Registers OpenAPI 3.1 schema generation derived directly from Fastify + Zod
 * route schemas. Internal/SPA-fallback routes opt out with `schema: { hide: true }`.
 */
export async function registerOpenApi(app: FastifyInstance): Promise<void> {
  await app.register(fastifySwagger, {
    openapi: {
      openapi: "3.1.0",
      info: {
        title: "OpenGames App API",
        version: "0.0.1",
      },
    },
    transform: jsonSchemaTransform,
  });
}
