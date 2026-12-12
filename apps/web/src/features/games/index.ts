export {
  GAMES_QUERY_KEY,
  gamesQueryOptions,
  useCheckCatalog,
  useDismissInstall,
  useGames,
  useInstallGame,
  useRetryInstall,
  useUninstallGame,
} from "./api";
export {
  CatalogCheckError,
  type CatalogCheckErrorCode,
  type CatalogIssue,
  type CheckedCatalog,
  checkCatalog,
  isCompatible,
  latestRelease,
  linkLabel,
  normalizeCatalogUrl,
} from "./catalog-check";
export { GameCover, type GameCoverProps } from "./GameCover";
export { gameCover, gameCoverDataUri } from "./game-cover";
export {
  configureMockGamesApi,
  type GameRelease,
  type GamesOverview,
  INSTALLED_GAMES_STORAGE_KEY,
  InstallError,
  type InstallErrorCode,
  type InstalledGame,
  type InstallJob,
  type InstallJobState,
  type InstallRequest,
  resetMockGamesApi,
} from "./mock-games-api";
