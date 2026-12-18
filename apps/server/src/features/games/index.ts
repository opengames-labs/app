import { OpenGamesError } from "@opengames-labs/protocol";
import type { FastifyPluginAsync } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { Database } from "../../shared/db/client.ts";
import {
  gameDetailParamsSchema,
  installedGameDetailResponseSchema,
  listInstalledGamesQuerySchema,
  listInstalledGamesResponseSchema,
} from "./schemas.ts";
import { createGamesService, type GamesServiceOptions } from "./service.ts";

export type GamesFeatureOptions = Omit<GamesServiceOptions, "db"> & { db?: Database };

export const gamesFeature: FastifyPluginAsync<GamesFeatureOptions> = async (app, options) => {
  const service = options.db ? createGamesService({ ...options, db: options.db }) : undefined;

  const requireService = () => {
    if (!service) {
      throw new OpenGamesError("SERVICE_UNAVAILABLE", "Database is not configured.");
    }
    return service;
  };

  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get(
    "/api/v1/games",
    {
      preHandler: app.authGuards.requireAuth,
      schema: {
        summary: "List active installed games",
        querystring: listInstalledGamesQuerySchema,
        tags: ["games"],
        response: { 200: listInstalledGamesResponseSchema },
      },
    },
    async (request) => requireService().listActiveGames(request.query),
  );

  typedApp.get(
    "/api/v1/games/:sourceId/:gameId",
    {
      preHandler: app.authGuards.requireAuth,
      schema: {
        summary: "Get details for an active installed game",
        tags: ["games"],
        params: gameDetailParamsSchema,
        response: { 200: installedGameDetailResponseSchema },
      },
    },
    async (request) =>
      requireService().getActiveGame(request.params.sourceId, request.params.gameId),
  );
};
