import {
  type CatalogVersion,
  type EditablePermission,
  editablePermissionSchema,
  type GameSchema,
} from "@opengames-labs/protocol";
import { createLocalStore } from "@/shared/lib/local-store";
import { isCompatible } from "./catalog-check";

// TODO: Browser-only stand-in for the games API. On the server, an install request enqueues a
// BullMQ job that downloads the release archive named in the catalog, verifies it against the
// catalog's sha256, sizeBytes and sdkApiMajor, and installs it as a plugin. This module fakes that
// job's lifecycle (queued → downloading → installing → installed) so the UI can be built against
// it. Replace these functions with `apiClient` calls once the endpoints exist.

export const INSTALLED_GAMES_STORAGE_KEY = "opengames-installed-games";

/** One release of a game, as taken from its catalog. */
export interface GameRelease {
  /** Catalog game id, stable across releases. */
  gameId: string;
  name: string;
  version: string;
  description?: string;
  coverImage?: string;
  homepage?: string;
  /** In-game actions admins can grant per user, as declared in the catalog. */
  editablePermissions?: EditablePermission[];
  /** Catalog URL the game was installed from. */
  source: string;
  /** Short form of `source` for display. */
  sourceLabel: string;
}

export interface InstalledGame extends GameRelease {
  id: string;
  installedAt: string;
}

export type InstallJobState = "queued" | "downloading" | "installing" | "failed";

export interface InstallJob extends GameRelease {
  id: string;
  state: InstallJobState;
  /** Set when `state` is `failed`. */
  error?: string;
  createdAt: string;
}

export interface InstallRequest {
  /** URL of the checked catalog. */
  source: string;
  sourceLabel: string;
  game: GameSchema;
  release: CatalogVersion;
}

export interface GamesOverview {
  /** Newest first. */
  installed: InstalledGame[];
  /** Jobs that haven't finished yet, plus failed ones until dismissed. Oldest first. */
  jobs: InstallJob[];
}

export type InstallErrorCode = "INCOMPATIBLE" | "ALREADY_INSTALLED" | "ALREADY_QUEUED";

export class InstallError extends Error {
  readonly code: InstallErrorCode;

  constructor(code: InstallErrorCode, message: string) {
    super(message);
    this.name = "InstallError";
    this.code = code;
  }
}

const REQUIRED_FIELDS = ["id", "gameId", "name", "version", "source", "sourceLabel", "installedAt"];
const OPTIONAL_FIELDS = ["description", "coverImage", "homepage"];
const editablePermissionsSchema = editablePermissionSchema.array().optional();

function parseInstalledGames(value: unknown): readonly InstalledGame[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (entry: unknown): entry is InstalledGame =>
      typeof entry === "object" &&
      entry !== null &&
      REQUIRED_FIELDS.every((key) => typeof (entry as Record<string, unknown>)[key] === "string") &&
      OPTIONAL_FIELDS.every((key) =>
        ["string", "undefined"].includes(typeof (entry as Record<string, unknown>)[key]),
      ) &&
      editablePermissionsSchema.safeParse((entry as Record<string, unknown>).editablePermissions)
        .success,
  );
}

const installedStore = createLocalStore(INSTALLED_GAMES_STORAGE_KEY, parseInstalledGames);

interface MockTiming {
  /** Simulated request round trip. */
  latencyMs: number;
  /** Duration of each job step. */
  stepMs: number;
  /** Return an error message to make a job fail while downloading. */
  failDownload: (source: string) => string | null;
}

const DEFAULT_TIMING: MockTiming = { latencyMs: 150, stepMs: 1200, failDownload: () => null };

let timing: MockTiming = DEFAULT_TIMING;
let jobs: InstallJob[] = [];
const timers = new Set<ReturnType<typeof setTimeout>>();

/** Tests use this to speed up or fail the simulated jobs. */
export function configureMockGamesApi(options: Partial<MockTiming>): void {
  timing = { ...timing, ...options };
}

/** Drops in-flight jobs and restores the default timing. */
export function resetMockGamesApi(): void {
  for (const timer of timers) clearTimeout(timer);
  timers.clear();
  jobs = [];
  timing = DEFAULT_TIMING;
}

function after(ms: number, run: () => void): void {
  const timer = setTimeout(() => {
    timers.delete(timer);
    run();
  }, ms);
  timers.add(timer);
}

function latency(): Promise<void> {
  return new Promise((resolve) => after(timing.latencyMs, resolve));
}

function updateJob(id: string, patch: Partial<InstallJob>): InstallJob | undefined {
  const current = jobs.find((job) => job.id === id);
  if (!current) return undefined;
  const updated = { ...current, ...patch };
  jobs = jobs.map((job) => (job === current ? updated : job));
  return updated;
}

/** Plays the job through its steps, like the BullMQ worker reporting progress. */
function runJob(id: string): void {
  after(timing.stepMs, () => {
    const job = updateJob(id, { state: "downloading" });
    if (!job) return;
    after(timing.stepMs * 2, () => {
      const error = timing.failDownload(job.source);
      if (error) {
        updateJob(id, { state: "failed", error });
        return;
      }
      if (!updateJob(id, { state: "installing" })) return;
      after(timing.stepMs, () => {
        jobs = jobs.filter((entry) => entry.id !== id);
        const { state: _state, error: _error, createdAt: _createdAt, ...release } = job;
        installedStore.set([
          ...installedStore.get(),
          { ...release, id: crypto.randomUUID(), installedAt: new Date().toISOString() },
        ]);
      });
    });
  });
}

export async function fetchGamesOverview(): Promise<GamesOverview> {
  await latency();
  return {
    installed: [...installedStore.get()].sort((a, b) => b.installedAt.localeCompare(a.installedAt)),
    jobs: [...jobs],
  };
}

export async function requestInstall({
  source,
  sourceLabel,
  game,
  release,
}: InstallRequest): Promise<InstallJob> {
  await latency();
  if (!isCompatible(release)) {
    throw new InstallError(
      "INCOMPATIBLE",
      `${game.name} ${release.version} needs another SDK API.`,
    );
  }
  if (installedStore.get().some((installed) => installed.gameId === game.id)) {
    throw new InstallError("ALREADY_INSTALLED", `${game.name} is already installed.`);
  }
  if (jobs.some((job) => job.state !== "failed" && job.gameId === game.id)) {
    throw new InstallError("ALREADY_QUEUED", `${game.name} is already being installed.`);
  }

  // A new request for a game whose install failed replaces the failed job.
  jobs = jobs.filter((job) => job.gameId !== game.id);
  const job: InstallJob = {
    id: crypto.randomUUID(),
    gameId: game.id,
    name: game.name,
    version: release.version,
    ...(game.description && { description: game.description }),
    ...(game.coverImage && { coverImage: game.coverImage }),
    ...(game.homepage && { homepage: game.homepage }),
    ...(game.editablePermissions?.length ? { editablePermissions: game.editablePermissions } : {}),
    source,
    sourceLabel,
    state: "queued",
    createdAt: new Date().toISOString(),
  };
  jobs = [...jobs, job];
  runJob(job.id);
  return job;
}

export async function retryInstallJob(id: string): Promise<void> {
  await latency();
  const failed = jobs.find((job) => job.id === id && job.state === "failed");
  if (!failed) return;
  const { error: _error, ...rest } = failed;
  jobs = jobs.map((job) => (job === failed ? { ...rest, state: "queued" } : job));
  runJob(id);
}

export async function dismissInstallJob(id: string): Promise<void> {
  await latency();
  jobs = jobs.filter((job) => job.id !== id);
}

export async function uninstallGame(id: string): Promise<void> {
  await latency();
  installedStore.set(installedStore.get().filter((game) => game.id !== id));
}
