import { Readable } from "node:stream";
import type { Catalog } from "@opengames-labs/protocol";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "../../shared/db/client.ts";
import type { DnsLookupFn, HttpRequestFn } from "../../shared/http/safe-https-fetch.ts";
import {
  type CatalogsServiceOptions,
  createCatalogsService,
  MAX_CATALOG_GAMES,
  MAX_CATALOG_TOTAL_RELEASES,
  MAX_RELEASES_PER_GAME,
  MAX_VALIDATION_ISSUES,
} from "./service.ts";

const CATALOG_ID = "0194f2d8-0000-7000-8000-000000000010";
const VALID_SHA256 = "a".repeat(64);
const NOW = new Date("2026-12-17T12:00:00.000Z");
const CATALOG_URL = "https://catalog.example.com/catalog.json";

const VALID_CATALOG: Catalog = {
  catalogVersion: 1,
  name: "Community Catalog",
  games: [
    {
      id: "grid-duel",
      name: "Grid Duel",
      description: "Two players take turns placing marks on a grid.",
      sourceRepository: "https://github.com/opengames-example/grid-duel",
      releases: [
        {
          version: "1.2.0",
          package: {
            url: "https://github.com/opengames-example/grid-duel/releases/download/v1.2.0/grid-duel-1.2.0.tgz",
            sha256: VALID_SHA256,
            sizeBytes: 262144,
          },
        },
      ],
    },
  ],
};

const publicDns: DnsLookupFn = async () => [{ address: "93.184.216.34", family: 4 }];

interface HttpMockSpec {
  statusCode: number;
  headers?: Record<string, string>;
  body?: string;
}

function createHttpMock(spec: HttpMockSpec | HttpMockSpec[]): HttpRequestFn {
  const specs = Array.isArray(spec) ? spec : [spec];
  let index = 0;

  return async () => {
    const current = specs[Math.min(index++, specs.length - 1)] ?? { statusCode: 500 };
    return {
      statusCode: current.statusCode,
      headers: current.headers ?? {},
      body: Readable.from(current.body !== undefined ? [Buffer.from(current.body)] : []),
    };
  };
}

function catalogRow(overrides?: Record<string, unknown>) {
  return {
    id: CATALOG_ID,
    name: "Community Catalog",
    url: CATALOG_URL,
    isOfficial: false,
    lastSyncedAt: null as Date | null,
    lastSyncedEtag: null as string | null,
    syncedCatalogJson: null as Catalog | null,
    createdAt: NOW,
    ...overrides,
  };
}

function makeService(db: Database, overrides?: Partial<Omit<CatalogsServiceOptions, "db">>) {
  return createCatalogsService({
    db,
    fetchTimeoutMs: 5_000,
    maxBytes: 1_048_576,
    maxRedirects: 3,
    dnsLookup: publicDns,
    ...overrides,
  });
}

function createMockDb(options?: {
  selectResults?: unknown[][];
  insertResult?: unknown[];
  insertError?: unknown;
  updateResult?: unknown[];
  updateResults?: unknown[][];
}) {
  let selectIndex = 0;
  const select = vi.fn(() => {
    const result = options?.selectResults?.[selectIndex++] ?? [];
    const chain = { from: vi.fn(), where: vi.fn(), orderBy: vi.fn(), limit: vi.fn() };
    chain.from.mockReturnValue(chain);
    chain.where.mockReturnValue(chain);
    chain.orderBy.mockReturnValue({ limit: () => ({ offset: async () => result }) });
    chain.limit.mockResolvedValue(result);
    return chain;
  });

  const insertValues = vi.fn(() => ({
    returning: options?.insertError
      ? vi.fn().mockRejectedValue(options.insertError)
      : vi.fn().mockResolvedValue(options?.insertResult ?? []),
  }));
  const insert = vi.fn(() => ({ values: insertValues }));

  let updateIndex = 0;
  const updateReturning = vi.fn(async () =>
    options?.updateResults
      ? (options.updateResults[updateIndex++] ?? [])
      : (options?.updateResult ?? []),
  );
  const updateWhere = vi.fn(() =>
    Object.assign(Promise.resolve(undefined), { returning: updateReturning }),
  );
  const updateSet = vi.fn(() => ({ where: updateWhere }));
  const update = vi.fn(() => ({ set: updateSet }));

  const db = {
    select,
    insert,
    update,
    $count: async () => options?.selectResults?.[0]?.length ?? 0,
  } as unknown as Database;

  return { db, select, insert, insertValues, update, updateSet };
}

describe("createCatalogsService", () => {
  it("registers a valid HTTPS catalog and handles duplicate, bad scheme, and private DNS errors", async () => {
    const { db, insertValues } = createMockDb({ insertResult: [catalogRow()] });
    const created = await makeService(db).registerCatalog({
      name: "Community Catalog",
      url: "https://catalog.example.com./catalog.json#section",
    });

    expect(insertValues).toHaveBeenCalledWith({ name: "Community Catalog", url: CATALOG_URL });
    expect(created.catalog).toEqual({
      id: CATALOG_ID,
      name: "Community Catalog",
      url: CATALOG_URL,
      isOfficial: false,
      lastSyncedAt: null,
      lastSyncedEtag: null,
      gameCount: 0,
      createdAt: NOW.toISOString(),
    });

    const duplicate = createMockDb({
      insertError: Object.assign(new Error("duplicate"), { code: "23505" }),
    });
    await expect(
      makeService(duplicate.db).registerCatalog({ name: "Duplicate", url: CATALOG_URL }),
    ).rejects.toMatchObject({ code: "ALREADY_EXISTS", statusCode: 409 });

    const blocked = createMockDb();
    const privateDns: DnsLookupFn = async () => [{ address: "10.0.0.5", family: 4 }];
    const blockedService = makeService(blocked.db, { dnsLookup: privateDns });

    await expect(
      blockedService.registerCatalog({
        name: "HTTP",
        url: "http://catalog.example.com/catalog.json",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", statusCode: 400 });

    await expect(
      blockedService.registerCatalog({
        name: "Private DNS",
        url: "https://internal.example.com/catalog.json",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 });

    expect(blocked.insert).not.toHaveBeenCalled();
  });

  it("soft-deletes non-official catalogs and rejects official or missing ones", async () => {
    const nonOfficial = createMockDb({ updateResult: [{ id: CATALOG_ID }] });
    await makeService(nonOfficial.db).removeCatalog(CATALOG_ID);

    expect(nonOfficial.update).toHaveBeenCalledOnce();
    expect(nonOfficial.select).not.toHaveBeenCalled();
    expect(nonOfficial.updateSet).toHaveBeenCalledWith(
      expect.objectContaining({ removedAt: expect.any(Date) }),
    );

    const official = createMockDb({ selectResults: [[catalogRow({ isOfficial: true })]] });
    await expect(makeService(official.db).removeCatalog(CATALOG_ID)).rejects.toMatchObject({
      code: "FORBIDDEN",
      statusCode: 403,
    });

    const missing = createMockDb({ selectResults: [[]] });
    await expect(makeService(missing.db).removeCatalog(CATALOG_ID)).rejects.toMatchObject({
      code: "NOT_FOUND",
      statusCode: 404,
    });
  });

  it("syncs 200 payloads, throws 404 if removed during sync, and drops cross-origin ETags", async () => {
    const existing = catalogRow();
    const updated = catalogRow({
      lastSyncedAt: NOW,
      lastSyncedEtag: '"etag-1"',
      syncedCatalogJson: VALID_CATALOG,
    });
    const okHttp = createHttpMock({
      statusCode: 200,
      headers: { etag: '"etag-1"' },
      body: JSON.stringify(VALID_CATALOG),
    });

    const { db, updateSet } = createMockDb({
      selectResults: [[existing]],
      updateResult: [updated],
    });
    const result = await makeService(db, { httpRequest: okHttp }).syncCatalog(CATALOG_ID);

    expect(result).toMatchObject({
      notModified: false,
      catalog: { gameCount: 1, lastSyncedEtag: '"etag-1"' },
    });
    expect(updateSet).toHaveBeenCalledWith(
      expect.objectContaining({ syncedCatalogJson: VALID_CATALOG, lastSyncedEtag: '"etag-1"' }),
    );

    const removed = createMockDb({ selectResults: [[existing]], updateResult: [] });
    await expect(
      makeService(removed.db, { httpRequest: okHttp }).syncCatalog(CATALOG_ID),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 });

    const crossOrigin = createMockDb({
      selectResults: [[existing]],
      updateResult: [catalogRow({ lastSyncedAt: NOW, syncedCatalogJson: VALID_CATALOG })],
    });
    const crossOriginResult = await makeService(crossOrigin.db, {
      httpRequest: createHttpMock([
        { statusCode: 302, headers: { location: "https://cdn.other-example.com/catalog.json" } },
        {
          statusCode: 200,
          headers: { etag: '"cross-origin-etag"' },
          body: JSON.stringify(VALID_CATALOG),
        },
      ]),
    }).syncCatalog(CATALOG_ID);

    expect(crossOriginResult.catalog.lastSyncedEtag).toBeNull();
    expect(crossOrigin.updateSet).toHaveBeenCalledWith(
      expect.objectContaining({ lastSyncedEtag: null }),
    );
  });

  it("handles 304 Not Modified, concurrent ETag race, removal during 304, and unsolicited 304", async () => {
    const existing = catalogRow({
      lastSyncedAt: NOW,
      lastSyncedEtag: '"etag-1"',
      syncedCatalogJson: VALID_CATALOG,
    });
    const http304 = createHttpMock({ statusCode: 304, headers: { etag: '"etag-1"' } });

    const ok = createMockDb({ selectResults: [[existing]], updateResult: [existing] });
    const result = await makeService(ok.db, { httpRequest: http304 }).syncCatalog(CATALOG_ID);

    expect(result).toMatchObject({
      notModified: true,
      catalog: { gameCount: 1, lastSyncedEtag: '"etag-1"' },
    });

    const raced = createMockDb({
      selectResults: [[existing], [catalogRow({ ...existing, lastSyncedEtag: '"etag-2"' })]],
      updateResult: [],
    });
    const raceResult = await makeService(raced.db, { httpRequest: http304 }).syncCatalog(
      CATALOG_ID,
    );
    expect(raceResult.catalog.lastSyncedEtag).toBe('"etag-2"');

    const removed = createMockDb({ selectResults: [[existing], []], updateResult: [] });
    await expect(
      makeService(removed.db, { httpRequest: http304 }).syncCatalog(CATALOG_ID),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 });

    const unsynced = createMockDb({ selectResults: [[catalogRow()]] });
    await expect(
      makeService(unsynced.db, { httpRequest: createHttpMock({ statusCode: 304 }) }).syncCatalog(
        CATALOG_ID,
      ),
    ).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", statusCode: 503 });
    expect(unsynced.update).not.toHaveBeenCalled();
  });

  it("coalesces concurrent syncCatalog calls for the same catalog into one HTTP fetch", async () => {
    const updated = catalogRow({
      lastSyncedAt: NOW,
      lastSyncedEtag: '"etag-1"',
      syncedCatalogJson: VALID_CATALOG,
    });
    const { db } = createMockDb({
      selectResults: [[catalogRow()], [updated]],
      updateResults: [[updated], [updated]],
    });

    let releaseFetch!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseFetch = resolve;
    });
    const httpRequest = vi.fn<HttpRequestFn>(async () => {
      await gate;
      return {
        statusCode: 200,
        headers: { etag: '"etag-1"' },
        body: Readable.from([Buffer.from(JSON.stringify(VALID_CATALOG))]),
      };
    });

    const service = makeService(db, { httpRequest });
    const first = service.syncCatalog(CATALOG_ID);
    const second = service.syncCatalog(CATALOG_ID);
    releaseFetch();

    const [firstResult, secondResult] = await Promise.all([first, second]);
    expect(httpRequest).toHaveBeenCalledTimes(1);
    expect(firstResult).toEqual(secondResult);

    await service.syncCatalog(CATALOG_ID);
    expect(httpRequest).toHaveBeenCalledTimes(2);
  });

  it("lists catalogs with game counts and lists synced or unsynced catalog games", async () => {
    const listDb = createMockDb({
      selectResults: [[catalogRow({ lastSyncedAt: NOW, gameCount: 3 })]],
    });
    const listed = await makeService(listDb.db).listCatalogs({ page: 1, pageSize: 25 });

    expect(listed.pagination).toEqual({ page: 1, pageSize: 25, total: 1 });
    expect(listed.catalogs[0]?.gameCount).toBe(3);

    const gamesDb = createMockDb({
      selectResults: [
        [catalogRow({ lastSyncedAt: NOW, syncedCatalogJson: VALID_CATALOG })],
        [catalogRow({ name: "Unsynced" })],
      ],
    });
    const service = makeService(gamesDb.db);

    const synced = await service.listCatalogGames(CATALOG_ID, {
      page: 1,
      pageSize: 25,
      search: "MARKS",
    });
    expect(synced).toMatchObject({ games: VALID_CATALOG.games, lastSyncedAt: NOW.toISOString() });

    const unsynced = await service.listCatalogGames(CATALOG_ID, { page: 1, pageSize: 25 });
    expect(unsynced).toMatchObject({ pagination: { total: 0 }, games: [], lastSyncedAt: null });
  });

  const payload = (games: unknown[], catalogVersion = 1) =>
    JSON.stringify({ catalogVersion, name: "Test", games });
  const fullReleases = Array(MAX_RELEASES_PER_GAME).fill({});
  const fullGames = Math.floor(MAX_CATALOG_TOTAL_RELEASES / MAX_RELEASES_PER_GAME);
  const remainderReleases = MAX_CATALOG_TOTAL_RELEASES - fullGames * MAX_RELEASES_PER_GAME + 1;

  it.each<[string, string, Record<string, unknown>?, boolean?]>([
    [
      "too many games",
      payload(Array(MAX_CATALOG_GAMES + 1).fill({})),
      { maxGames: MAX_CATALOG_GAMES, gameCount: MAX_CATALOG_GAMES + 1 },
    ],
    [
      "too many releases per game",
      payload([{ id: "busy", releases: Array(MAX_RELEASES_PER_GAME + 1).fill({}) }]),
      {
        maxReleasesPerGame: MAX_RELEASES_PER_GAME,
        releaseCount: MAX_RELEASES_PER_GAME + 1,
        gameId: "busy",
      },
    ],
    [
      "too many total releases",
      payload([
        ...Array.from({ length: fullGames }, (_, index) => ({
          id: `game-${index}`,
          releases: fullReleases,
        })),
        { id: "overflow", releases: Array(remainderReleases).fill({}) },
      ]),
      {
        maxTotalReleases: MAX_CATALOG_TOTAL_RELEASES,
        totalReleases: MAX_CATALOG_TOTAL_RELEASES + 1,
      },
    ],
    ["truncated Zod validation issues", payload(Array(30).fill({})), undefined, true],
    ["invalid JSON", "{not json"],
    ["bad catalogVersion", payload([], 99)],
    [
      "SSRF package.url",
      payload([
        {
          id: "evil-game",
          name: "Evil Game",
          releases: [
            {
              version: "1.0.0",
              package: { url: "https://127.0.0.1/game.tgz", sha256: VALID_SHA256, sizeBytes: 128 },
            },
          ],
        },
      ]),
      { reason: "FORBIDDEN", gameId: "evil-game", version: "1.0.0", field: "package.url" },
    ],
  ])(
    "rejects invalid 200 payload for %s without mutating DB",
    async (_, body, details, truncated) => {
      const { db, update } = createMockDb({ selectResults: [[catalogRow()]] });
      const caught = await makeService(db, {
        httpRequest: createHttpMock({ statusCode: 200, body }),
      })
        .syncCatalog(CATALOG_ID)
        .catch((error: unknown) => error);

      expect(caught).toMatchObject({
        code: "INVALID_CATALOG",
        statusCode: 422,
        ...(details ? { details } : {}),
      });

      if (truncated) {
        const errDetails = (caught as { details?: { issues?: unknown[]; totalIssues?: number } })
          .details;
        expect(errDetails?.issues).toHaveLength(MAX_VALIDATION_ISSUES);
        expect(errDetails?.totalIssues).toBeGreaterThan(MAX_VALIDATION_ISSUES);
      }

      expect(update).not.toHaveBeenCalled();
    },
  );
});
