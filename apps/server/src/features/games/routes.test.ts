import { apiErrorEnvelopeSchema, type GameManifest } from "@opengames-labs/protocol";
import Fastify, { type FastifyInstance } from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { registerErrorHandlers } from "../../app/error-handler.ts";
import type { Database } from "../../shared/db/client.ts";
import { gameVersions } from "../../shared/db/schema/index.ts";
import { type AuthInstance, createAuthGuards } from "../auth/index.ts";
import { gamesFeature } from "./index.ts";
import { installedGameDetailResponseSchema, listInstalledGamesResponseSchema } from "./schemas.ts";

const SOURCE_ID = "0194f2d8-0000-7000-8000-000000000020";
const SHA = "a".repeat(64);
const DETAIL_URL = `/api/v1/games/${SOURCE_ID}/grid-duel`;

const SAMPLE_ROW = {
  catalogId: SOURCE_ID,
  gameId: "grid-duel",
  version: "1.2.0",
  sha256: SHA,
  sdkApiMajor: 1,
  mode: "multiplayer" as const,
  manifestJson: {
    manifestVersion: 1,
    id: "grid-duel",
    name: "Grid Duel",
    description: "Two players take turns placing marks on a grid.",
    version: "1.2.0",
    sdkApiMajor: 1,
    mode: "multiplayer",
    players: { min: 2, max: 2 },
    client: { entry: "client/index.html", renderer: "javascript", hosting: "web-basic" },
    server: { entry: "server/index.mjs", runtime: "colyseus" },
    saveSchemaVersion: 1,
    capabilities: ["context", "multiplayer"],
    settingsSchema: { type: "object", properties: {}, additionalProperties: false },
    license: "MIT",
  } satisfies GameManifest,
  installedAt: new Date("2026-12-17T12:00:00.000Z"),
};

describe("gamesFeature routes", () => {
  let app: FastifyInstance;
  let role: "player" | "admin" | undefined;
  let rows: unknown[];

  beforeAll(async () => {
    const chain = {
      as: () => gameVersions,
      from: () => chain,
      where: () => chain,
      orderBy: () => chain,
      limit: () => Object.assign(Promise.resolve(rows), { offset: async () => rows }),
    };
    const db = {
      select: () => chain,
      selectDistinctOn: () => chain,
      $count: async () => rows.length,
    } as unknown as Database;
    const auth = {
      api: {
        getSession: vi.fn(async () =>
          role ? { user: { id: SOURCE_ID, email: `${role}@example.com`, name: role, role } } : null,
        ),
      },
    } as unknown as AuthInstance;

    app = Fastify({ logger: false });
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    app.decorate("authGuards", createAuthGuards(auth));
    registerErrorHandlers(app);
    await app.register(gamesFeature, { db, gamesOrigin: "https://games.example.com" });
  });

  beforeEach(() => {
    role = "player";
    rows = [SAMPLE_ROW];
  });

  afterAll(async () => {
    await app.close();
  });

  it("rejects unauthenticated requests with 401 UNAUTHORIZED", async () => {
    role = undefined;
    for (const url of ["/api/v1/games", DETAIL_URL]) {
      const res = await app.inject({ method: "GET", url });
      expect(res.statusCode).toBe(401);
      expect(apiErrorEnvelopeSchema.parse(res.json()).error.code).toBe("UNAUTHORIZED");
    }
  });

  it.each(["player", "admin"] as const)("returns list and detail contract for %s", async (r) => {
    role = r;
    const listRes = await app.inject({ method: "GET", url: "/api/v1/games" });
    expect(listRes.statusCode).toBe(200);
    const listBody = listInstalledGamesResponseSchema.parse(listRes.json());
    expect(listBody.pagination).toEqual({ page: 1, pageSize: 25, total: 1 });
    expect(listBody.games[0]).toMatchObject({
      sourceId: SOURCE_ID,
      gameId: "grid-duel",
      launchUrl: `https://games.example.com/games/${SOURCE_ID}/grid-duel/${SHA}/client/index.html`,
    });

    const detailRes = await app.inject({ method: "GET", url: DETAIL_URL });
    expect(detailRes.statusCode).toBe(200);
    expect(installedGameDetailResponseSchema.parse(detailRes.json()).game).toMatchObject({
      sourceId: SOURCE_ID,
      gameId: "grid-duel",
      version: "1.2.0",
    });
  });

  it.each([
    "/api/v1/games?page=0",
    "/api/v1/games?mode=invalid",
    "/api/v1/games?unknown=true",
    "/api/v1/games/not-a-uuid/grid-duel",
    `/api/v1/games/${SOURCE_ID}/INVALID_ID`,
  ])("rejects invalid request %s with 400 VALIDATION_ERROR", async (url) => {
    const res = await app.inject({ method: "GET", url });
    expect(res.statusCode).toBe(400);
    expect(apiErrorEnvelopeSchema.parse(res.json()).error.code).toBe("VALIDATION_ERROR");
  });

  it("propagates 404 NOT_FOUND when the requested game does not exist", async () => {
    rows = [];
    const res = await app.inject({ method: "GET", url: `/api/v1/games/${SOURCE_ID}/missing-game` });
    expect(res.statusCode).toBe(404);
    expect(apiErrorEnvelopeSchema.parse(res.json()).error.code).toBe("NOT_FOUND");
  });
});
