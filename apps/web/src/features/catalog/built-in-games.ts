import type { EditablePermission } from "@opengames-labs/protocol";
import type { InstalledGame } from "@/features/games";

/** A game as the catalogue lists it: an installed plugin, or one that ships with the app. */
export interface CatalogEntry {
  key: string;
  gameId: string;
  name: string;
  sourceLabel: string;
  coverImage?: string;
  /** In-game actions admins can grant per user. */
  editablePermissions?: EditablePermission[];
  /** Unset for built-in games, which are never installed. */
  installedAt?: string;
  builtIn?: boolean;
  /** Where the entry opens. Only built-in games can be played so far. */
  playPath?: "/play/debug";
}

// TODO: Mock-only. The debug player stands in for a real game until games can be played.
export const DEBUG_GAME: CatalogEntry = {
  key: "built-in:debug",
  gameId: "opengames-debug",
  name: "Debug game",
  sourceLabel: "built-in",
  builtIn: true,
  playPath: "/play/debug",
  // Same as the example game's catalog, so permissions can be tried without installing a game.
  editablePermissions: [
    {
      id: "startMatch",
      name: "Start matches",
      description: "Start a match for everyone in the lobby.",
    },
    {
      id: "modifyMaxLobbySize",
      name: "Change lobby size",
      description: "Change how many players can join a lobby.",
    },
  ],
};

export const BUILT_IN_GAMES: readonly CatalogEntry[] = [DEBUG_GAME];

export function toCatalogEntry(game: InstalledGame): CatalogEntry {
  return {
    key: game.id,
    gameId: game.gameId,
    name: game.name,
    sourceLabel: game.sourceLabel,
    coverImage: game.coverImage,
    editablePermissions: game.editablePermissions,
    installedAt: game.installedAt,
  };
}
