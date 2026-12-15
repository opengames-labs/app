import { OpenGamesError } from "@opengames-labs/protocol";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "../../shared/db/client.ts";
import { createRuntimeApiService } from "./service.ts";

const pgDialect = new PgDialect();

const VALID_SHA256 = "a".repeat(64);
const MATCH_ID = "0194f2d8-0000-7000-8000-000000000001";
const SOURCE_ID = "0194f2d8-0000-7000-8000-000000000002";
const USER_ID = "0194f2d8-0000-7000-8000-000000000003";

function createSelectChain(result: unknown[]) {
  const chain = {
    from: vi.fn(),
    where: vi.fn(),
    orderBy: vi.fn(),
    limit: vi.fn(),
    for: vi.fn(),
  };
  chain.from.mockReturnValue(chain);
  chain.where.mockReturnValue(chain);
  chain.orderBy.mockReturnValue(chain);
  chain.limit.mockResolvedValue(result);
  chain.for.mockResolvedValue(result);
  return chain;
}

function createMockDb(selectResults: unknown[][]) {
  let selectIndex = 0;
  const selectChains: Array<ReturnType<typeof createSelectChain>> = [];
  const select = vi.fn(() => {
    const next = selectResults[selectIndex++] ?? [];
    const chain = createSelectChain(next);
    selectChains.push(chain);
    return chain;
  });
  const update = vi.fn();
  const insert = vi.fn();
  const del = vi.fn();

  const tx = { select, update, insert, delete: del };
  const transaction = vi.fn(async <T>(callback: (innerTx: typeof tx) => Promise<T>) => {
    return callback(tx);
  });

  const db = { select, update, insert, delete: del, transaction } as unknown as Database;
  return { db, select, selectChains, update, insert, del };
}

describe("createRuntimeApiService", () => {
  it.each(["finished", "aborted"] as const)(
    "rejects saveMatchSnapshot for %s matches without mutating state",
    async (status) => {
      const { db, update, insert } = createMockDb([
        [
          {
            id: MATCH_ID,
            sha256: VALID_SHA256,
            status,
            ownerEpoch: 1,
            lastSnapshotRevision: 2,
          },
        ],
      ]);

      const service = createRuntimeApiService({
        db,
        snapshotRetentionCount: 10,
        snapshotMaxBytes: 1_048_576,
      });

      await expect(
        service.saveMatchSnapshot(MATCH_ID, {
          sha256: VALID_SHA256,
          saveSchemaVersion: 1,
          ownerEpoch: 1,
          expectedRevision: 2,
          state: { turn: 3 },
        }),
      ).rejects.toMatchObject({
        code: "BAD_REQUEST",
        statusCode: 400,
        details: { status },
      });

      expect(update).not.toHaveBeenCalled();
      expect(insert).not.toHaveBeenCalled();
    },
  );

  it("rejects recordMatchResult for aborted matches without recording a result", async () => {
    const { db, update, insert } = createMockDb([
      [{ id: MATCH_ID, sha256: VALID_SHA256, status: "aborted", ownerEpoch: 1 }],
      [],
    ]);

    const service = createRuntimeApiService({
      db,
      snapshotRetentionCount: 10,
      snapshotMaxBytes: 1_048_576,
    });

    await expect(
      service.recordMatchResult(MATCH_ID, {
        sha256: VALID_SHA256,
        ownerEpoch: 1,
        outcome: { winner: "none" },
      }),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      statusCode: 400,
      details: { status: "aborted" },
    });

    expect(insert).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it("rejects recordMatchResult for finished matches even when no result row exists", async () => {
    const { db, insert } = createMockDb([
      [{ id: MATCH_ID, sha256: VALID_SHA256, status: "finished", ownerEpoch: 1 }],
      [],
    ]);

    const service = createRuntimeApiService({
      db,
      snapshotRetentionCount: 10,
      snapshotMaxBytes: 1_048_576,
    });

    await expect(
      service.recordMatchResult(MATCH_ID, {
        sha256: VALID_SHA256,
        ownerEpoch: 1,
        outcome: { winner: USER_ID },
      }),
    ).rejects.toMatchObject({
      code: "ALREADY_EXISTS",
      statusCode: 409,
    });

    expect(insert).not.toHaveBeenCalled();
  });

  it("rejects getSingleplayerSave when the active game is not singleplayer", async () => {
    const { db } = createMockDb([
      [],
      [{ manifestJson: { capabilities: ["savegame"] }, mode: "multiplayer" }],
    ]);

    const service = createRuntimeApiService({
      db,
      snapshotRetentionCount: 10,
      snapshotMaxBytes: 1_048_576,
    });

    await expect(
      service.getSingleplayerSave({ sourceId: SOURCE_ID, gameId: "grid-duel", userId: USER_ID }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      statusCode: 403,
    });
  });

  it("loads a singleplayer save when an active game version declares savegame", async () => {
    const updatedAt = new Date("2026-12-14T12:00:00.000Z");
    const { db } = createMockDb([
      [
        {
          userId: USER_ID,
          catalogId: SOURCE_ID,
          gameId: "orbit-solo",
          sha256: VALID_SHA256,
          saveSchemaVersion: 1,
          revision: 3,
          stateJson: { level: 5 },
          updatedAt,
        },
      ],
      [{ manifestJson: { capabilities: ["savegame"] }, mode: "singleplayer" }],
    ]);

    const service = createRuntimeApiService({
      db,
      snapshotRetentionCount: 10,
      snapshotMaxBytes: 1_048_576,
    });

    const result = await service.getSingleplayerSave({
      sourceId: SOURCE_ID,
      gameId: "orbit-solo",
      userId: USER_ID,
    });

    expect(result).toEqual({
      sourceId: SOURCE_ID,
      gameId: "orbit-solo",
      userId: USER_ID,
      sha256: VALID_SHA256,
      saveSchemaVersion: 1,
      revision: 3,
      state: { level: 5 },
      updatedAt: updatedAt.toISOString(),
    });
  });

  it("rejects putSingleplayerSave for multiplayer game versions", async () => {
    const { db } = createMockDb([
      [{ manifestJson: { capabilities: ["savegame"] }, mode: "multiplayer" }],
    ]);

    const service = createRuntimeApiService({
      db,
      snapshotRetentionCount: 10,
      snapshotMaxBytes: 1_048_576,
    });

    let caught: unknown;
    try {
      await service.putSingleplayerSave(
        { sourceId: SOURCE_ID, gameId: "grid-duel", userId: USER_ID },
        {
          expectedRevision: 0,
          saveSchemaVersion: 1,
          sha256: VALID_SHA256,
          state: { score: 10 },
        },
      );
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(OpenGamesError);
    expect((caught as OpenGamesError).code).toBe("FORBIDDEN");
  });

  it("reports receivedOwnerEpoch and currentOwnerEpoch on STALE_OWNER_EPOCH", async () => {
    const { db } = createMockDb([
      [
        {
          id: MATCH_ID,
          sha256: VALID_SHA256,
          status: "active",
          ownerEpoch: 3,
          lastSnapshotRevision: 1,
        },
      ],
      [{ id: MATCH_ID, sha256: VALID_SHA256, status: "active", ownerEpoch: 3 }],
    ]);

    const service = createRuntimeApiService({
      db,
      snapshotRetentionCount: 10,
      snapshotMaxBytes: 1_048_576,
    });

    await expect(
      service.saveMatchSnapshot(MATCH_ID, {
        sha256: VALID_SHA256,
        saveSchemaVersion: 1,
        ownerEpoch: 2,
        expectedRevision: 1,
        state: { turn: 2 },
      }),
    ).rejects.toMatchObject({
      code: "STALE_OWNER_EPOCH",
      statusCode: 409,
      details: { receivedOwnerEpoch: 2, currentOwnerEpoch: 3 },
    });

    await expect(
      service.recordMatchResult(MATCH_ID, {
        sha256: VALID_SHA256,
        ownerEpoch: 2,
        outcome: { winner: USER_ID },
      }),
    ).rejects.toMatchObject({
      code: "STALE_OWNER_EPOCH",
      statusCode: 409,
      details: { receivedOwnerEpoch: 2, currentOwnerEpoch: 3 },
    });
  });

  it("filters game_versions by active status in getServerBundle but allows draining saves in putSingleplayerSave", async () => {
    const { db, selectChains } = createMockDb([[], []]);
    const service = createRuntimeApiService({
      db,
      snapshotRetentionCount: 10,
      snapshotMaxBytes: 1_048_576,
    });

    await expect(service.getServerBundle(VALID_SHA256)).rejects.toMatchObject({
      code: "NOT_FOUND",
      statusCode: 404,
    });

    await expect(
      service.putSingleplayerSave(
        { sourceId: SOURCE_ID, gameId: "orbit-solo", userId: USER_ID },
        {
          expectedRevision: 0,
          saveSchemaVersion: 1,
          sha256: VALID_SHA256,
          state: { score: 10 },
        },
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      statusCode: 404,
    });

    const bundleWhere = pgDialect.sqlToQuery(selectChains[0]?.where.mock.calls[0]?.[0] as SQL);
    expect(bundleWhere.sql).toContain('"game_versions"."status"');
    expect(bundleWhere.params).toContain("active");
    expect(selectChains[0]?.orderBy).toHaveBeenCalledOnce();

    const saveWhere = pgDialect.sqlToQuery(selectChains[1]?.where.mock.calls[0]?.[0] as SQL);
    expect(saveWhere.sql).not.toContain('"game_versions"."status"');
    expect(saveWhere.params).toEqual([SOURCE_ID, "orbit-solo", VALID_SHA256]);
  });
});
