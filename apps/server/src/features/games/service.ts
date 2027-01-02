import { gameManifestSchema, OpenGamesError } from "@opengames-labs/protocol";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { pageQuery, searchColumns } from "../../shared/api/query.ts";
import type { Database } from "../../shared/db/client.ts";
import { gameVersions } from "../../shared/db/schema/index.ts";
import type {
  InstalledGame,
  InstalledGameDetailResponse,
  ListInstalledGamesQuery,
  ListInstalledGamesResponse,
} from "./schemas.ts";

export interface GamesServiceOptions {
  db: Database;
  gamesOrigin?: string | undefined;
}

const gameFields = {
  catalogId: gameVersions.catalogId,
  gameId: gameVersions.gameId,
  version: gameVersions.version,
  sha256: gameVersions.sha256,
  sdkApiMajor: gameVersions.sdkApiMajor,
  mode: gameVersions.mode,
  manifestJson: gameVersions.manifestJson,
  installedAt: gameVersions.installedAt,
};

type ActiveGameVersionRow = Pick<typeof gameVersions.$inferSelect, keyof typeof gameFields>;

const versionOrder = [
  desc(gameVersions.isDefault),
  desc(gameVersions.installedAt),
  desc(gameVersions.id),
];

function toInstalledGame(
  row: ActiveGameVersionRow,
  gamesOrigin: string | undefined,
): InstalledGame {
  const parsed = gameManifestSchema.safeParse(row.manifestJson);
  if (!parsed.success) {
    throw new OpenGamesError(
      "INTERNAL_ERROR",
      `Stored manifest for ${row.catalogId}/${row.gameId}@${row.version} is invalid.`,
    );
  }

  const manifest = parsed.data;
  const assetBase = `${gamesOrigin ?? ""}/games/${row.catalogId}/${row.gameId}/${row.sha256}`;
  return {
    sourceId: row.catalogId,
    gameId: row.gameId,
    name: manifest.name ?? row.gameId,
    description: manifest.description ?? null,
    version: row.version,
    sha256: row.sha256,
    sdkApiMajor: row.sdkApiMajor,
    mode: row.mode,
    players: manifest.players,
    renderer: manifest.client.renderer,
    hosting: manifest.client.hosting,
    capabilities: manifest.capabilities,
    settingsSchema: manifest.settingsSchema,
    license: manifest.license,
    launchUrl: `${assetBase}/${manifest.client.entry}`,
    coverUrl: manifest.client.cover ? `${assetBase}/${manifest.client.cover}` : null,
    installedAt: row.installedAt.toISOString(),
  };
}

export function createGamesService(options: GamesServiceOptions) {
  const { db, gamesOrigin } = options;

  return {
    async listActiveGames(query: ListInstalledGamesQuery): Promise<ListInstalledGamesResponse> {
      // Only the version shown on the detail page may match a filter.
      const active = db
        .selectDistinctOn([gameVersions.catalogId, gameVersions.gameId], gameFields)
        .from(gameVersions)
        .where(eq(gameVersions.status, "active"))
        .orderBy(asc(gameVersions.catalogId), asc(gameVersions.gameId), ...versionOrder)
        .as("active_games");

      const where = and(
        query.mode && eq(active.mode, query.mode),
        searchColumns(
          query.search,
          active.gameId,
          sql`${active.manifestJson} ->> 'name'`,
          sql`${active.manifestJson} ->> 'description'`,
        ),
      );
      const select = db.select().from(active).where(where);
      const { rows, pagination } = await pageQuery(
        db.$count(active, where),
        select,
        query,
        asc(sql`lower(coalesce(${active.manifestJson} ->> 'name', ${active.gameId}))`),
        asc(active.gameId),
        asc(active.catalogId),
      );
      return { games: rows.map((row) => toInstalledGame(row, gamesOrigin)), pagination };
    },

    async getActiveGame(sourceId: string, gameId: string): Promise<InstalledGameDetailResponse> {
      const [row] = await db
        .select(gameFields)
        .from(gameVersions)
        .where(
          and(
            eq(gameVersions.catalogId, sourceId),
            eq(gameVersions.gameId, gameId),
            eq(gameVersions.status, "active"),
          ),
        )
        .orderBy(...versionOrder)
        .limit(1);

      if (!row) {
        throw new OpenGamesError("NOT_FOUND", `Game ${sourceId}/${gameId} not found.`);
      }

      return { game: toInstalledGame(row, gamesOrigin) };
    },
  };
}
