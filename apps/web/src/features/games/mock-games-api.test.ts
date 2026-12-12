import type { CatalogGame } from "@opengames-labs/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  configureMockGamesApi,
  fetchGamesOverview,
  type InstallRequest,
  requestInstall,
  resetMockGamesApi,
  retryInstallJob,
  uninstallGame,
} from "./mock-games-api";

const RELEASE = {
  version: "1.2.0",
  sdkApiMajor: 1,
  url: "https://example.com/space-duel-1.2.0.tgz",
  sha256: "a".repeat(64),
  sizeBytes: 1024,
};

const GAME: CatalogGame = {
  id: "space-duel",
  name: "Space Duel",
  description: "Two ships, one arena.",
  coverImage: "https://example.com/cover.png",
  versions: [RELEASE],
};

const REQUEST: InstallRequest = {
  source: "https://example.com/catalog.json",
  sourceLabel: "example.com/catalog.json",
  game: GAME,
  release: RELEASE,
};

describe("mock games API", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    configureMockGamesApi({ latencyMs: 0, stepMs: 100 });
  });

  afterEach(() => {
    resetMockGamesApi();
    vi.useRealTimers();
  });

  /** Runs the simulated request latency; the caller still sees the original rejection. */
  async function settle<T>(promise: Promise<T>): Promise<T> {
    promise.catch(() => {});
    await vi.advanceTimersByTimeAsync(0);
    return promise;
  }

  async function overview() {
    return settle(fetchGamesOverview());
  }

  it("moves an install job through its steps until the game is installed", async () => {
    const job = await settle(requestInstall(REQUEST));
    expect(job).toMatchObject({ gameId: "space-duel", version: "1.2.0", state: "queued" });

    await vi.advanceTimersByTimeAsync(100);
    expect((await overview()).jobs[0]?.state).toBe("downloading");

    await vi.advanceTimersByTimeAsync(200);
    expect((await overview()).jobs[0]?.state).toBe("installing");

    await vi.advanceTimersByTimeAsync(100);
    const { installed, jobs } = await overview();
    expect(jobs).toEqual([]);
    expect(installed).toEqual([
      {
        id: expect.any(String),
        gameId: "space-duel",
        name: "Space Duel",
        version: "1.2.0",
        description: "Two ships, one arena.",
        coverImage: "https://example.com/cover.png",
        source: "https://example.com/catalog.json",
        sourceLabel: "example.com/catalog.json",
        installedAt: expect.any(String),
      },
    ]);
  });

  it("rejects duplicates and releases for another SDK API", async () => {
    await expect(
      settle(requestInstall({ ...REQUEST, release: { ...RELEASE, sdkApiMajor: 2 } })),
    ).rejects.toMatchObject({ code: "INCOMPATIBLE" });

    await settle(requestInstall(REQUEST));
    await expect(settle(requestInstall(REQUEST))).rejects.toMatchObject({
      code: "ALREADY_QUEUED",
    });

    await vi.advanceTimersByTimeAsync(400);
    await expect(settle(requestInstall(REQUEST))).rejects.toMatchObject({
      code: "ALREADY_INSTALLED",
    });
  });

  it("keeps failed jobs until they are retried", async () => {
    let fail = true;
    configureMockGamesApi({ failDownload: () => (fail ? "Checksum mismatch." : null) });

    const job = await settle(requestInstall(REQUEST));
    await vi.advanceTimersByTimeAsync(300);
    expect((await overview()).jobs).toEqual([
      expect.objectContaining({ state: "failed", error: "Checksum mismatch." }),
    ]);

    fail = false;
    await settle(retryInstallJob(job.id));
    await vi.advanceTimersByTimeAsync(400);
    expect((await overview()).installed).toHaveLength(1);
  });

  it("uninstalls games", async () => {
    await settle(requestInstall(REQUEST));
    await vi.advanceTimersByTimeAsync(400);
    const [game] = (await overview()).installed;

    await settle(uninstallGame(game?.id ?? ""));
    expect((await overview()).installed).toEqual([]);
  });
});
