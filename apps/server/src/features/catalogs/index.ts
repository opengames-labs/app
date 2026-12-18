import { OpenGamesError } from "@opengames-labs/protocol";
import type { FastifyPluginAsync } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { listQuerySchema } from "../../shared/api/query.ts";
import type { Database } from "../../shared/db/client.ts";
import {
  catalogParamsSchema,
  createCatalogRequestSchema,
  createCatalogResponseSchema,
  listCatalogGamesResponseSchema,
  listCatalogsResponseSchema,
  syncCatalogResponseSchema,
} from "./schemas.ts";
import { type CatalogsServiceOptions, createCatalogsService } from "./service.ts";

export type CatalogsFeatureOptions = Omit<CatalogsServiceOptions, "db"> & {
  db?: Database;
};

export const catalogsFeature: FastifyPluginAsync<CatalogsFeatureOptions> = async (app, options) => {
  const service = options.db ? createCatalogsService({ ...options, db: options.db }) : undefined;

  const requireService = () => {
    if (!service) {
      throw new OpenGamesError("SERVICE_UNAVAILABLE", "Database is not configured.");
    }
    return service;
  };

  const requireAdmin = app.authGuards.requireRole("admin");
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get(
    "/api/v1/admin/catalogs",
    {
      preHandler: requireAdmin,
      schema: {
        summary: "List registered catalog sources",
        querystring: listQuerySchema,
        tags: ["admin-catalogs"],
        response: { 200: listCatalogsResponseSchema },
      },
    },
    (request) => requireService().listCatalogs(request.query),
  );

  typedApp.post(
    "/api/v1/admin/catalogs",
    {
      preHandler: requireAdmin,
      schema: {
        summary: "Register an HTTPS catalog source",
        tags: ["admin-catalogs"],
        body: createCatalogRequestSchema,
        response: { 201: createCatalogResponseSchema },
      },
    },
    async (request, reply) => {
      const result = await requireService().registerCatalog(request.body);
      return reply.status(201).send(result);
    },
  );

  typedApp.delete(
    "/api/v1/admin/catalogs/:catalogId",
    {
      preHandler: requireAdmin,
      schema: {
        summary: "Remove a non-official catalog source",
        tags: ["admin-catalogs"],
        params: catalogParamsSchema,
        response: { 204: z.undefined().describe("Catalog source removed") },
      },
    },
    async (request, reply) => {
      await requireService().removeCatalog(request.params.catalogId);
      return reply.status(204).send();
    },
  );

  typedApp.post(
    "/api/v1/admin/catalogs/:catalogId/sync",
    {
      preHandler: requireAdmin,
      schema: {
        summary: "Sync a catalog source from its HTTPS URL",
        tags: ["admin-catalogs"],
        params: catalogParamsSchema,
        response: { 200: syncCatalogResponseSchema },
      },
    },
    (request) => requireService().syncCatalog(request.params.catalogId),
  );

  typedApp.get(
    "/api/v1/admin/catalogs/:catalogId/games",
    {
      preHandler: requireAdmin,
      schema: {
        summary: "List synced games and releases for a catalog source",
        tags: ["admin-catalogs"],
        params: catalogParamsSchema,
        querystring: listQuerySchema,
        response: { 200: listCatalogGamesResponseSchema },
      },
    },
    (request) => requireService().listCatalogGames(request.params.catalogId, request.query),
  );
};
