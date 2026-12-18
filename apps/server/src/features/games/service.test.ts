import type { GameManifest } from "@opengames-labs/protocol";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "../../shared/db/client.ts";
import { gameVersions } from "../../shared/db/schema/index.ts";
import { createGamesService } from "./service.ts";

const pgDialect = new PgDialect();
const SOURCE_ID = "0194f2d8-0000-7000-8000-000000000020";
const SHA = "a".repeat(64);
const INSTALLED_AT = new Date("2026-12-17T12:00:00.000Z");

const baseManifest: GameManifest = {
  manifestVersion: 1,
  id: "grid-duel",
  name: "Grid Duel",
  description: "Two players take turns placing marks on a grid.",
  version: "1.2.0",
  sdkApiMajor: 1,
  mode: "multiplayer",
  players: { min: 2, max: 2 },
  client: {
    entry: "client/index.html",
    renderer: "javascript",
    hosting: "web-basic",
    cover: "client/assets/cover.png",
  },
  server: { entry: "server/index.mjs", runtime: "colyseus" },
  saveSchemaVersion: 1,
  capabilities: ["context", "multiplayer"],
  settingsSchema: { type: "object", properties: {}, additionalProperties: false },
  license: "MIT",
};

function createRow(overrides: Record<string, unknown> = {}) {
  return {
    catalogId: SOURCE_ID,
    gameId: "grid-duel",
    version: "1.2.0",
    sha256: SHA,
    sdkApiMajor: 1,
    mode: "multiplayer" as const,
    manifestJson: baseManifest,
    installedAt: INSTALLED_AT,
    ...overrides,
  };
}

const compileSql = (expr: SQL | undefined) =>
  expr ? pgDialect.sqlToQuery(expr) : { sql: "", params: [] };

function createMockDb(rows: unknown[], total = rows.length) {
  const whereClauses: (SQL | undefined)[] = [];
  const offset = vi.fn(async (_start: number) => rows);
  const limit = vi.fn((_size: number) => Object.assign(Promise.resolve(rows), { offset }));
  const chain = {
    as: () => gameVersions,
    from: () => chain,
    orderBy: () => chain,
    where: (expr?: SQL) => {
      whereClauses.push(expr);
      return chain;
    },
    limit,
  };
  const count = vi.fn(async (_source: unknown, _filter?: SQL) => total);
  const db = {
    select: () => chain,
    selectDistinctOn: () => chain,
    $count: count,
  } as unknown as Database;
  return { db, whereClauses, count, limit, offset };
}

describe("createGamesService", () => {
  describe("listActiveGames", () => {
    it("maps manifest metadata and builds absolute asset URLs", async () => {
      const { db, whereClauses } = createMockDb([createRow()]);
      const origin = "https://games.example.com";
      const result = await createGamesService({ db, gamesOrigin: origin }).listActiveGames({
        page: 1,
        pageSize: 25,
      });

      expect(compileSql(whereClauses[0])).toMatchObject({
        sql: expect.stringContaining('"status" = $1'),
        params: ["active"],
      });
      expect(result).toEqual({
        pagination: { page: 1, pageSize: 25, total: 1 },
        games: [
          {
            sourceId: SOURCE_ID,
            gameId: "grid-duel",
            name: baseManifest.name,
            description: baseManifest.description,
            version: "1.2.0",
            sha256: SHA,
            sdkApiMajor: 1,
            mode: "multiplayer",
            players: baseManifest.players,
            renderer: "javascript",
            hosting: "web-basic",
            capabilities: baseManifest.capabilities,
            settingsSchema: baseManifest.settingsSchema,
            license: "MIT",
            launchUrl: `${origin}/games/${SOURCE_ID}/grid-duel/${SHA}/client/index.html`,
            coverUrl: `${origin}/games/${SOURCE_ID}/grid-duel/${SHA}/client/assets/cover.png`,
            installedAt: INSTALLED_AT.toISOString(),
          },
        ],
      });
    });

    it("uses relative asset URLs and defaults optional manifest fields", async () => {
      const { name: _n, description: _d, ...rest } = baseManifest;
      const manifest: GameManifest = {
        ...rest,
        id: "orbit-solo",
        mode: "singleplayer",
        players: { min: 1, max: 1 },
        client: { entry: "client/index.html", renderer: "godot-web", hosting: "web-basic" },
      };
      const { db } = createMockDb([
        createRow({ gameId: "orbit-solo", mode: "singleplayer", manifestJson: manifest }),
      ]);

      const { games } = await createGamesService({ db }).listActiveGames({ page: 1, pageSize: 25 });
      expect(games[0]).toMatchObject({
        gameId: "orbit-solo",
        name: "orbit-solo",
        description: null,
        coverUrl: null,
        launchUrl: `/games/${SOURCE_ID}/orbit-solo/${SHA}/client/index.html`,
      });
    });

    it("applies active status, mode, and search filters with pagination", async () => {
      const { db, whereClauses, count, limit, offset } = createMockDb([createRow()], 12);
      const result = await createGamesService({ db }).listActiveGames({
        page: 3,
        pageSize: 5,
        mode: "multiplayer",
        search: "duel",
      });

      expect(result.pagination).toEqual({ page: 3, pageSize: 5, total: 12 });
      expect(limit).toHaveBeenCalledWith(5);
      expect(offset).toHaveBeenCalledWith(10);
      expect(count).toHaveBeenCalledWith(gameVersions, whereClauses[1]);
      expect(compileSql(whereClauses[0]).params).toEqual(["active"]);

      const filter = compileSql(whereClauses[1]);
      expect(filter.params).toEqual(["multiplayer", "%duel%", "%duel%", "%duel%"]);
      expect(filter.sql).toMatch(
        /"mode" = \$1.*"game_id" ilike \$2.*->> 'name' ilike \$3.*->> 'description' ilike \$4/,
      );
    });
  });

  describe("getActiveGame", () => {
    it("returns active game detail filtered by sourceId, gameId, and active status", async () => {
      const { db, whereClauses } = createMockDb([createRow()]);
      const origin = "https://games.example.com";
      const detail = await createGamesService({ db, gamesOrigin: origin }).getActiveGame(
        SOURCE_ID,
        "grid-duel",
      );

      expect(compileSql(whereClauses[0]).params).toEqual([SOURCE_ID, "grid-duel", "active"]);
      expect(detail.game).toMatchObject({
        sourceId: SOURCE_ID,
        gameId: "grid-duel",
        version: "1.2.0",
        launchUrl: `${origin}/games/${SOURCE_ID}/grid-duel/${SHA}/client/index.html`,
        coverUrl: `${origin}/games/${SOURCE_ID}/grid-duel/${SHA}/client/assets/cover.png`,
      });
    });

    it.each([
      { label: "no active version exists", rows: [], code: "NOT_FOUND", statusCode: 404 },
      {
        label: "stored manifest JSON is invalid",
        rows: [createRow({ manifestJson: { manifestVersion: 999 } })],
        code: "INTERNAL_ERROR",
        statusCode: 500,
      },
    ])("throws $code when $label", async ({ rows, code, statusCode }) => {
      const { db } = createMockDb(rows);
      await expect(
        createGamesService({ db }).getActiveGame(SOURCE_ID, "grid-duel"),
      ).rejects.toMatchObject({ code, statusCode });
    });
  });
});
