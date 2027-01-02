import {
  gameCapabilitySchema,
  gameIdSchema,
  gameModeSchema,
  gamePlayersSchema,
  gameRendererSchema,
  hostingProfileSchema,
  semverSchema,
  sha256Schema,
} from "@opengames-labs/protocol";
import { z } from "zod";
import { listQuerySchema, paginationSchema } from "../../shared/api/query.ts";

export const gameDetailParamsSchema = z.object({
  sourceId: z.uuid(),
  gameId: gameIdSchema,
});

export const installedGameSchema = z.object({
  sourceId: z.uuid(),
  gameId: gameIdSchema,
  name: z.string().min(1),
  description: z.string().nullable(),
  version: semverSchema,
  sha256: sha256Schema,
  sdkApiMajor: z.int().positive(),
  mode: gameModeSchema,
  players: gamePlayersSchema,
  renderer: gameRendererSchema,
  hosting: hostingProfileSchema,
  capabilities: z.array(gameCapabilitySchema),
  settingsSchema: z.record(z.string(), z.unknown()),
  license: z.string().min(1),
  launchUrl: z.string().min(1),
  coverUrl: z.string().nullable(),
  installedAt: z.iso.datetime(),
});

export type InstalledGame = z.infer<typeof installedGameSchema>;

export const listInstalledGamesQuerySchema = listQuerySchema.safeExtend({
  mode: gameModeSchema.optional(),
});
export type ListInstalledGamesQuery = z.infer<typeof listInstalledGamesQuerySchema>;

export const listInstalledGamesResponseSchema = z.object({
  pagination: paginationSchema,
  games: z.array(installedGameSchema),
});

export type ListInstalledGamesResponse = z.infer<typeof listInstalledGamesResponseSchema>;

export const installedGameDetailResponseSchema = z.object({
  game: installedGameSchema,
});

export type InstalledGameDetailResponse = z.infer<typeof installedGameDetailResponseSchema>;
