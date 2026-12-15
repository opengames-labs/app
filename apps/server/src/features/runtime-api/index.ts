import {
  matchResultRequestSchema,
  matchResultResponseSchema,
  matchSnapshotRequestSchema,
  matchSnapshotResponseSchema,
  OpenGamesError,
  runtimeGamesResponseSchema,
  sha256Schema,
  singleplayerSavePutRequestSchema,
  singleplayerSavePutResponseSchema,
  singleplayerSaveResponseSchema,
} from "@opengames-labs/protocol";
import type { FastifyPluginAsync } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import type { Database } from "../../shared/db/client.ts";
import type { ObjectStorage } from "../../shared/storage/index.ts";
import { createRuntimeAuthGuard } from "./auth-guard.ts";
import { createRuntimeApiService } from "./service.ts";

export interface RuntimeApiFeatureOptions {
  db?: Database | undefined;
  storage?: ObjectStorage | undefined;
  primaryToken?: string | undefined;
  nextToken?: string | undefined;
  snapshotRetentionCount: number;
  snapshotMaxBytes: number;
}

const bundleParamsSchema = z.object({
  sha256: sha256Schema,
});

const matchParamsSchema = z.object({
  matchId: z.uuid(),
});

const saveParamsSchema = z.object({
  sourceId: z.uuid(),
  gameId: z.string().min(1),
  userId: z.uuid(),
});

export const runtimeApiFeature: FastifyPluginAsync<RuntimeApiFeatureOptions> = async (
  app,
  options,
) => {
  const authGuard = createRuntimeAuthGuard({
    primaryToken: options.primaryToken,
    nextToken: options.nextToken,
  });

  const service = options.db
    ? createRuntimeApiService({
        db: options.db,
        storage: options.storage,
        snapshotRetentionCount: options.snapshotRetentionCount,
        snapshotMaxBytes: options.snapshotMaxBytes,
      })
    : undefined;

  const requireService = () => {
    if (!service) {
      throw new OpenGamesError("SERVICE_UNAVAILABLE", "Database is not configured.");
    }
    return service;
  };

  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get(
    "/internal/runtime/v1/games",
    {
      preHandler: authGuard,
      schema: {
        hide: true,
        response: {
          200: runtimeGamesResponseSchema,
        },
      },
    },
    async () => {
      return requireService().listActiveGames();
    },
  );

  typedApp.get(
    "/internal/runtime/v1/bundles/:sha256",
    {
      preHandler: authGuard,
      schema: {
        hide: true,
        params: bundleParamsSchema,
      },
    },
    async (request, reply) => {
      const bundle = await requireService().getServerBundle(request.params.sha256);
      reply.header("content-type", "text/javascript; charset=utf-8");
      reply.header("x-game-sha256", bundle.sha256);
      if (bundle.contentLength !== undefined) {
        reply.header("content-length", bundle.contentLength);
      }
      return reply.send(bundle.stream);
    },
  );

  // Allow envelope overhead above snapshotMaxBytes so assertStateByteLimit enforces the exact state cap.
  const stateRouteBodyLimit = options.snapshotMaxBytes + 16_384;

  typedApp.post(
    "/internal/runtime/v1/matches/:matchId/snapshots",
    {
      preHandler: authGuard,
      bodyLimit: stateRouteBodyLimit,
      schema: {
        hide: true,
        params: matchParamsSchema,
        body: matchSnapshotRequestSchema,
        response: {
          200: matchSnapshotResponseSchema,
        },
      },
    },
    async (request) => {
      return requireService().saveMatchSnapshot(request.params.matchId, request.body);
    },
  );

  typedApp.post(
    "/internal/runtime/v1/matches/:matchId/results",
    {
      preHandler: authGuard,
      schema: {
        hide: true,
        params: matchParamsSchema,
        body: matchResultRequestSchema,
        response: {
          201: matchResultResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const result = await requireService().recordMatchResult(request.params.matchId, request.body);
      return reply.status(201).send(result);
    },
  );

  typedApp.get(
    "/internal/runtime/v1/saves/:sourceId/:gameId/:userId",
    {
      preHandler: authGuard,
      schema: {
        hide: true,
        params: saveParamsSchema,
        response: {
          200: singleplayerSaveResponseSchema,
        },
      },
    },
    async (request) => {
      return requireService().getSingleplayerSave(request.params);
    },
  );

  typedApp.put(
    "/internal/runtime/v1/saves/:sourceId/:gameId/:userId",
    {
      preHandler: authGuard,
      bodyLimit: stateRouteBodyLimit,
      schema: {
        hide: true,
        params: saveParamsSchema,
        body: singleplayerSavePutRequestSchema,
        response: {
          200: singleplayerSavePutResponseSchema,
        },
      },
    },
    async (request) => {
      return requireService().putSingleplayerSave(request.params, request.body);
    },
  );
};
