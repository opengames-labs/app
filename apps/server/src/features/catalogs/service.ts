import { type Catalog, catalogSchema, OpenGamesError } from "@opengames-labs/protocol";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { type ListQuery, pageArray, pageQuery, searchColumns } from "../../shared/api/query.ts";
import { type Database, isUniqueViolation } from "../../shared/db/client.ts";
import { catalogs } from "../../shared/db/schema/index.ts";
import {
  assertSafeHttpsUrl,
  type DnsLookupFn,
  type HttpRequestFn,
  resolveAndVerifyHost,
  safeHttpsGet,
} from "../../shared/http/safe-https-fetch.ts";
import type {
  CatalogSourceSummary,
  CreateCatalogRequest,
  CreateCatalogResponse,
  ListCatalogGamesResponse,
  ListCatalogsResponse,
  SyncCatalogResponse,
} from "./schemas.ts";

export const MAX_CATALOG_GAMES = 5_000;
export const MAX_RELEASES_PER_GAME = 500;
export const MAX_CATALOG_TOTAL_RELEASES = 25_000;
export const MAX_VALIDATION_ISSUES = 25;

const summaryFields = {
  id: catalogs.id,
  name: catalogs.name,
  url: catalogs.url,
  isOfficial: catalogs.isOfficial,
  lastSyncedAt: catalogs.lastSyncedAt,
  lastSyncedEtag: catalogs.lastSyncedEtag,
  createdAt: catalogs.createdAt,
};

const catalogFields = {
  ...summaryFields,
  syncedCatalogJson: catalogs.syncedCatalogJson,
};

export interface CatalogsServiceOptions {
  db: Database;
  fetchTimeoutMs: number;
  maxBytes: number;
  maxRedirects: number;
  allowedHosts?: readonly string[] | undefined;
  dnsLookup?: DnsLookupFn | undefined;
  httpRequest?: HttpRequestFn | undefined;
}

type SummaryRow = Omit<typeof catalogs.$inferSelect, "removedAt" | "syncedCatalogJson"> & {
  gameCount?: number;
  syncedCatalogJson?: Catalog | null;
};

function toSummary(row: SummaryRow): CatalogSourceSummary {
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    isOfficial: row.isOfficial,
    lastSyncedAt: row.lastSyncedAt?.toISOString() ?? null,
    lastSyncedEtag: row.lastSyncedEtag,
    gameCount: row.gameCount ?? row.syncedCatalogJson?.games.length ?? 0,
    createdAt: row.createdAt.toISOString(),
  };
}

function failInvalid(message: string, details: Record<string, unknown>): never {
  throw new OpenGamesError("INVALID_CATALOG", message, { details });
}

function assertCatalogBounds(rawPayload: unknown): void {
  const games =
    rawPayload && typeof rawPayload === "object" && "games" in rawPayload ? rawPayload.games : null;
  if (!Array.isArray(games)) {
    return;
  }

  if (games.length > MAX_CATALOG_GAMES) {
    failInvalid(`Catalog exceeds maximum allowed limit of ${MAX_CATALOG_GAMES} games.`, {
      maxGames: MAX_CATALOG_GAMES,
      gameCount: games.length,
    });
  }

  let totalReleases = 0;
  for (const [gameIndex, game] of games.entries()) {
    const releases = game && typeof game === "object" && "releases" in game ? game.releases : null;
    if (!Array.isArray(releases)) {
      continue;
    }

    if (releases.length > MAX_RELEASES_PER_GAME) {
      const gameId = "id" in game && typeof game.id === "string" ? game.id : undefined;
      failInvalid(
        `Catalog game exceeds maximum allowed limit of ${MAX_RELEASES_PER_GAME} releases.`,
        {
          maxReleasesPerGame: MAX_RELEASES_PER_GAME,
          releaseCount: releases.length,
          ...(gameId ? { gameId } : { gameIndex }),
        },
      );
    }

    totalReleases += releases.length;
    if (totalReleases > MAX_CATALOG_TOTAL_RELEASES) {
      failInvalid(
        `Catalog exceeds maximum allowed limit of ${MAX_CATALOG_TOTAL_RELEASES} total releases.`,
        {
          maxTotalReleases: MAX_CATALOG_TOTAL_RELEASES,
          totalReleases,
        },
      );
    }
  }
}

function assertCatalogUrlsSafe(catalog: Catalog): void {
  const check = (url: string, gameId: string, field: string, version?: string) => {
    try {
      assertSafeHttpsUrl(url);
    } catch (error) {
      if (!(error instanceof OpenGamesError)) {
        throw error;
      }

      const location = version
        ? `game "${gameId}" release "${version}" (${field})`
        : `game "${gameId}" (${field})`;
      failInvalid(`Unsafe URL in ${location}: ${error.message}`, {
        ...error.details,
        reason: error.code,
        gameId,
        field,
        ...(version ? { version } : {}),
      });
    }
  };

  for (const game of catalog.games) {
    if (game.sourceRepository) {
      check(game.sourceRepository, game.id, "sourceRepository");
    }
    if (game.coverImage) {
      check(game.coverImage, game.id, "coverImage");
    }
    for (const release of game.releases) {
      check(release.package.url, game.id, "package.url", release.version);
    }
  }
}

export function createCatalogsService(options: CatalogsServiceOptions) {
  const { db, fetchTimeoutMs, ...fetchOptions } = options;
  const inFlightSyncs = new Map<string, Promise<SyncCatalogResponse>>();

  const notFound = (catalogId: string) =>
    new OpenGamesError("NOT_FOUND", `Catalog ${catalogId} not found.`);

  const activeWhere = (catalogId: string) =>
    and(eq(catalogs.id, catalogId), isNull(catalogs.removedAt));

  async function getActiveCatalog(catalogId: string) {
    const [row] = await db
      .select(catalogFields)
      .from(catalogs)
      .where(activeWhere(catalogId))
      .limit(1);

    if (!row) {
      throw notFound(catalogId);
    }
    return row;
  }

  async function executeSyncCatalog(catalogId: string): Promise<SyncCatalogResponse> {
    const existing = await getActiveCatalog(catalogId);

    // Only send If-None-Match when we already hold a validated catalog snapshot.
    const conditionalEtag =
      existing.syncedCatalogJson !== null && existing.lastSyncedEtag
        ? existing.lastSyncedEtag
        : undefined;

    const response = await safeHttpsGet(existing.url, {
      ...fetchOptions,
      timeoutMs: fetchTimeoutMs,
      etag: conditionalEtag,
    });

    const syncedAt = new Date();

    if (response.status === 304) {
      // safeHttpsGet rejects unsolicited 304 responses, so conditionalEtag is defined here.
      const etag = conditionalEtag ?? "";
      const [updated] = await db
        .update(catalogs)
        .set({
          lastSyncedAt: syncedAt,
          lastSyncedEtag: response.etag ?? etag,
        })
        .where(and(activeWhere(catalogId), eq(catalogs.lastSyncedEtag, etag)))
        .returning(catalogFields);

      return {
        catalog: toSummary(updated ?? (await getActiveCatalog(catalogId))),
        notModified: true,
      };
    }

    let rawPayload: unknown;
    try {
      rawPayload = JSON.parse(response.body.toString("utf8"));
    } catch {
      throw new OpenGamesError("INVALID_CATALOG", "Catalog payload is not valid JSON.");
    }

    assertCatalogBounds(rawPayload);

    const parsedCatalog = catalogSchema.safeParse(rawPayload);
    if (!parsedCatalog.success) {
      const allIssues = parsedCatalog.error.issues;
      failInvalid("Catalog payload failed schema validation.", {
        issues: allIssues
          .slice(0, MAX_VALIDATION_ISSUES)
          .map((issue) => ({ path: issue.path.join("."), message: issue.message })),
        ...(allIssues.length > MAX_VALIDATION_ISSUES ? { totalIssues: allIssues.length } : {}),
      });
    }

    assertCatalogUrlsSafe(parsedCatalog.data);

    const [updated] = await db
      .update(catalogs)
      .set({
        syncedCatalogJson: parsedCatalog.data,
        lastSyncedEtag: response.sameOrigin ? (response.etag ?? null) : null,
        lastSyncedAt: syncedAt,
      })
      .where(activeWhere(catalogId))
      .returning(catalogFields);

    if (!updated) {
      throw notFound(catalogId);
    }

    return {
      catalog: toSummary(updated),
      notModified: false,
    };
  }

  return {
    async listCatalogs(query: ListQuery): Promise<ListCatalogsResponse> {
      const where = and(
        isNull(catalogs.removedAt),
        searchColumns(query.search, catalogs.name, catalogs.url),
      );
      const select = db
        .select({
          ...summaryFields,
          gameCount: sql<number>`coalesce(jsonb_array_length(${catalogs.syncedCatalogJson} -> 'games'), 0)::int`,
        })
        .from(catalogs)
        .where(where);

      const { rows, pagination } = await pageQuery(
        db.$count(catalogs, where),
        select,
        query,
        desc(catalogs.isOfficial),
        asc(catalogs.createdAt),
        asc(catalogs.id),
      );

      return {
        pagination,
        catalogs: rows.map(toSummary),
      };
    },

    async registerCatalog(input: CreateCatalogRequest): Promise<CreateCatalogResponse> {
      const parsedUrl = assertSafeHttpsUrl(input.url, fetchOptions);
      parsedUrl.hash = "";
      await resolveAndVerifyHost(parsedUrl, fetchOptions.dnsLookup, fetchTimeoutMs);

      const normalizedUrl = parsedUrl.toString();

      try {
        const [inserted] = await db
          .insert(catalogs)
          .values({ name: input.name, url: normalizedUrl })
          .returning(catalogFields);

        if (!inserted) {
          throw new OpenGamesError("INTERNAL_ERROR", "Failed to register catalog source.");
        }

        return { catalog: toSummary(inserted) };
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new OpenGamesError(
            "ALREADY_EXISTS",
            "A catalog source with this URL is already registered.",
            { details: { url: normalizedUrl } },
          );
        }
        throw error;
      }
    },

    async removeCatalog(catalogId: string): Promise<void> {
      const [removed] = await db
        .update(catalogs)
        .set({ removedAt: new Date() })
        .where(and(activeWhere(catalogId), eq(catalogs.isOfficial, false)))
        .returning({ id: catalogs.id });

      if (removed) {
        return;
      }

      const existing = await getActiveCatalog(catalogId);
      if (existing.isOfficial) {
        throw new OpenGamesError("FORBIDDEN", "Official catalog sources cannot be removed.");
      }
      throw notFound(catalogId);
    },

    syncCatalog(catalogId: string): Promise<SyncCatalogResponse> {
      const inFlight = inFlightSyncs.get(catalogId);
      if (inFlight) {
        return inFlight;
      }

      const syncPromise = executeSyncCatalog(catalogId).finally(() => {
        inFlightSyncs.delete(catalogId);
      });
      inFlightSyncs.set(catalogId, syncPromise);
      return syncPromise;
    },

    async listCatalogGames(catalogId: string, query: ListQuery): Promise<ListCatalogGamesResponse> {
      const existing = await getActiveCatalog(catalogId);
      const search = query.search?.toLowerCase();
      const matches = (existing.syncedCatalogJson?.games ?? []).filter(
        (game) =>
          !search ||
          [game.id, game.name, game.description].some((text) =>
            text?.toLowerCase().includes(search),
          ),
      );
      const { rows, pagination } = pageArray(matches, query);

      return {
        pagination,
        catalogId: existing.id,
        catalogName: existing.name,
        lastSyncedAt: existing.lastSyncedAt?.toISOString() ?? null,
        games: rows,
      };
    },
  };
}
