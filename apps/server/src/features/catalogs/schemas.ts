import { catalogGameSchema, httpsUrlSchema } from "@opengames-labs/protocol";
import { z } from "zod";
import { paginationSchema } from "../../shared/api/query.ts";

export const catalogParamsSchema = z.object({
  catalogId: z.uuid(),
});

export const createCatalogRequestSchema = z.object({
  name: z
    .string()
    .max(120)
    .trim()
    .min(1)
    .refine((value) => !value.includes("\u0000"), "Must not contain NUL bytes."),
  url: httpsUrlSchema,
});

export type CreateCatalogRequest = z.infer<typeof createCatalogRequestSchema>;

export const catalogSourceSummarySchema = z.object({
  id: z.uuid(),
  name: z.string().min(1),
  url: z.string().min(1),
  isOfficial: z.boolean(),
  lastSyncedAt: z.iso.datetime().nullable(),
  lastSyncedEtag: z.string().nullable(),
  gameCount: z.int().nonnegative(),
  createdAt: z.iso.datetime(),
});

export type CatalogSourceSummary = z.infer<typeof catalogSourceSummarySchema>;

export const listCatalogsResponseSchema = z.object({
  pagination: paginationSchema,
  catalogs: z.array(catalogSourceSummarySchema),
});

export type ListCatalogsResponse = z.infer<typeof listCatalogsResponseSchema>;

export const createCatalogResponseSchema = z.object({
  catalog: catalogSourceSummarySchema,
});

export type CreateCatalogResponse = z.infer<typeof createCatalogResponseSchema>;

export const syncCatalogResponseSchema = z.object({
  catalog: catalogSourceSummarySchema,
  notModified: z.boolean(),
});

export type SyncCatalogResponse = z.infer<typeof syncCatalogResponseSchema>;

export const listCatalogGamesResponseSchema = z.object({
  pagination: paginationSchema,
  catalogId: z.uuid(),
  catalogName: z.string().min(1),
  lastSyncedAt: z.iso.datetime().nullable(),
  games: z.array(catalogGameSchema),
});

export type ListCatalogGamesResponse = z.infer<typeof listCatalogGamesResponseSchema>;
