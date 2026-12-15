import {
  type MatchResultRequest,
  type MatchResultResponse,
  type MatchSnapshotRequest,
  type MatchSnapshotResponse,
  OpenGamesError,
  type RuntimeGamesResponse,
  type SingleplayerSavePutRequest,
  type SingleplayerSavePutResponse,
  type SingleplayerSaveResponse,
} from "@opengames-labs/protocol";
import { and, asc, desc, eq, lte, sql } from "drizzle-orm";
import type { Database } from "../../shared/db/client.ts";
import * as schema from "../../shared/db/schema/index.ts";
import type { ObjectStorage, StoredObjectStream } from "../../shared/storage/index.ts";

export interface RuntimeApiServiceOptions {
  db: Database;
  storage?: ObjectStorage | undefined;
  snapshotRetentionCount: number;
  snapshotMaxBytes: number;
}

function assertStateByteLimit(state: Record<string, unknown>, maxBytes: number): void {
  const bytes = Buffer.byteLength(JSON.stringify(state), "utf8");
  if (bytes > maxBytes) {
    throw new OpenGamesError(
      "PAYLOAD_TOO_LARGE",
      `Serialized state exceeds maximum allowed size of ${maxBytes} bytes.`,
      { details: { sizeBytes: bytes, maxBytes } },
    );
  }
}

function hasManifestCapability(manifestJson: Record<string, unknown>, capability: string): boolean {
  const capabilities = manifestJson.capabilities;
  return Array.isArray(capabilities) && capabilities.includes(capability);
}

function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const pgCode = "code" in error ? error.code : undefined;
  if (pgCode === "23505") {
    return true;
  }
  const cause = "cause" in error ? error.cause : undefined;
  return Boolean(cause && typeof cause === "object" && "code" in cause && cause.code === "23505");
}

export function createRuntimeApiService(options: RuntimeApiServiceOptions) {
  const { db, storage, snapshotRetentionCount, snapshotMaxBytes } = options;

  return {
    async listActiveGames(): Promise<RuntimeGamesResponse> {
      const rows = await db
        .select({
          sourceId: schema.gameVersions.catalogId,
          gameId: schema.gameVersions.gameId,
          version: schema.gameVersions.version,
          sha256: schema.gameVersions.sha256,
          sdkApiMajor: schema.gameVersions.sdkApiMajor,
        })
        .from(schema.gameVersions)
        .where(eq(schema.gameVersions.status, "active"))
        .orderBy(
          asc(schema.gameVersions.catalogId),
          asc(schema.gameVersions.gameId),
          asc(schema.gameVersions.version),
        );

      return {
        games: rows.map((row) => ({
          ...row,
          bundlePath: `/internal/runtime/v1/bundles/${row.sha256}`,
        })),
      };
    },

    async getServerBundle(sha256: string): Promise<StoredObjectStream & { sha256: string }> {
      const [gameVersion] = await db
        .select({
          sha256: schema.gameVersions.sha256,
          s3ServerKey: schema.gameVersions.s3ServerKey,
        })
        .from(schema.gameVersions)
        .where(
          and(eq(schema.gameVersions.sha256, sha256), eq(schema.gameVersions.status, "active")),
        )
        .orderBy(asc(schema.gameVersions.installedAt))
        .limit(1);

      if (!gameVersion) {
        throw new OpenGamesError("NOT_FOUND", `Server bundle ${sha256} not found.`);
      }

      if (!storage) {
        throw new OpenGamesError("SERVICE_UNAVAILABLE", "Object storage is not configured.");
      }

      const object = await storage.getObjectStream(gameVersion.s3ServerKey);
      if (!object) {
        throw new OpenGamesError("NOT_FOUND", `Server bundle object ${sha256} missing in storage.`);
      }

      return {
        ...object,
        sha256: gameVersion.sha256,
      };
    },

    async saveMatchSnapshot(
      matchId: string,
      payload: MatchSnapshotRequest,
    ): Promise<MatchSnapshotResponse> {
      assertStateByteLimit(payload.state, snapshotMaxBytes);

      return db.transaction(async (tx) => {
        const [match] = await tx
          .select({
            id: schema.matches.id,
            sha256: schema.matches.sha256,
            status: schema.matches.status,
            ownerEpoch: schema.matches.ownerEpoch,
            lastSnapshotRevision: schema.matches.lastSnapshotRevision,
          })
          .from(schema.matches)
          .where(eq(schema.matches.id, matchId))
          .for("update");

        if (!match) {
          throw new OpenGamesError("NOT_FOUND", `Match ${matchId} not found.`);
        }

        if (match.sha256 !== payload.sha256) {
          throw new OpenGamesError(
            "DIGEST_MISMATCH",
            "Snapshot game digest does not match match game digest.",
            {
              details: {
                expectedSha256: match.sha256,
                receivedSha256: payload.sha256,
              },
            },
          );
        }

        if (match.ownerEpoch !== payload.ownerEpoch) {
          throw new OpenGamesError(
            "STALE_OWNER_EPOCH",
            `Owner epoch ${payload.ownerEpoch} does not match current epoch ${match.ownerEpoch}.`,
            {
              details: {
                receivedOwnerEpoch: payload.ownerEpoch,
                currentOwnerEpoch: match.ownerEpoch,
              },
            },
          );
        }

        if (match.status === "finished" || match.status === "aborted") {
          throw new OpenGamesError(
            "BAD_REQUEST",
            `Cannot save snapshot for ${match.status} match ${matchId}.`,
            { details: { status: match.status } },
          );
        }

        if (match.lastSnapshotRevision !== payload.expectedRevision) {
          throw new OpenGamesError(
            "CONFLICT_REVISION_MISMATCH",
            `Expected revision ${payload.expectedRevision} does not match current revision ${match.lastSnapshotRevision}.`,
            {
              details: {
                expectedRevision: payload.expectedRevision,
                currentRevision: match.lastSnapshotRevision,
              },
            },
          );
        }

        const nextRevision = match.lastSnapshotRevision + 1;
        const savedAt = new Date();

        await tx
          .update(schema.matches)
          .set({
            lastSnapshotRevision: nextRevision,
            lastSnapshotAt: savedAt,
            updatedAt: savedAt,
          })
          .where(eq(schema.matches.id, matchId));

        await tx.insert(schema.matchSnapshots).values({
          matchId,
          revision: nextRevision,
          ownerEpoch: match.ownerEpoch,
          sha256: match.sha256,
          saveSchemaVersion: payload.saveSchemaVersion,
          stateJson: payload.state,
          createdAt: savedAt,
        });

        const pruneCutoff = nextRevision - snapshotRetentionCount;
        if (pruneCutoff > 0) {
          await tx
            .delete(schema.matchSnapshots)
            .where(
              and(
                eq(schema.matchSnapshots.matchId, matchId),
                lte(schema.matchSnapshots.revision, pruneCutoff),
              ),
            );
        }

        return {
          matchId,
          revision: nextRevision,
          ownerEpoch: match.ownerEpoch,
          savedAt: savedAt.toISOString(),
        };
      });
    },

    async recordMatchResult(
      matchId: string,
      payload: MatchResultRequest,
    ): Promise<MatchResultResponse> {
      return db.transaction(async (tx) => {
        const [match] = await tx
          .select({
            id: schema.matches.id,
            sha256: schema.matches.sha256,
            status: schema.matches.status,
            ownerEpoch: schema.matches.ownerEpoch,
          })
          .from(schema.matches)
          .where(eq(schema.matches.id, matchId))
          .for("update");

        if (!match) {
          throw new OpenGamesError("NOT_FOUND", `Match ${matchId} not found.`);
        }

        if (match.sha256 !== payload.sha256) {
          throw new OpenGamesError(
            "DIGEST_MISMATCH",
            "Result game digest does not match match game digest.",
            {
              details: {
                expectedSha256: match.sha256,
                receivedSha256: payload.sha256,
              },
            },
          );
        }

        if (match.ownerEpoch !== payload.ownerEpoch) {
          throw new OpenGamesError(
            "STALE_OWNER_EPOCH",
            `Owner epoch ${payload.ownerEpoch} does not match current epoch ${match.ownerEpoch}.`,
            {
              details: {
                receivedOwnerEpoch: payload.ownerEpoch,
                currentOwnerEpoch: match.ownerEpoch,
              },
            },
          );
        }

        const [existingResult] = await tx
          .select({ id: schema.matchResults.id })
          .from(schema.matchResults)
          .where(eq(schema.matchResults.matchId, matchId))
          .limit(1);

        if (existingResult || match.status === "finished") {
          throw new OpenGamesError(
            "ALREADY_EXISTS",
            `Result already recorded for match ${matchId}.`,
          );
        }

        if (match.status === "aborted") {
          throw new OpenGamesError(
            "BAD_REQUEST",
            `Cannot record result for aborted match ${matchId}.`,
            { details: { status: match.status } },
          );
        }

        const recordedAt = new Date();

        const [inserted] = await tx
          .insert(schema.matchResults)
          .values({
            matchId,
            ownerEpoch: match.ownerEpoch,
            sha256: match.sha256,
            outcomeJson: payload.outcome,
            recordedAt,
          })
          .returning({ id: schema.matchResults.id });

        if (!inserted) {
          throw new OpenGamesError("INTERNAL_ERROR", "Failed to record match result.");
        }

        await tx
          .update(schema.matches)
          .set({
            status: "finished",
            finishedAt: recordedAt,
            updatedAt: recordedAt,
          })
          .where(eq(schema.matches.id, matchId));

        return {
          id: inserted.id,
          matchId,
          ownerEpoch: match.ownerEpoch,
          sha256: match.sha256,
          recordedAt: recordedAt.toISOString(),
        };
      });
    },

    async getSingleplayerSave(params: {
      sourceId: string;
      gameId: string;
      userId: string;
    }): Promise<SingleplayerSaveResponse> {
      const [save] = await db
        .select()
        .from(schema.singleplayerSaves)
        .where(
          and(
            eq(schema.singleplayerSaves.userId, params.userId),
            eq(schema.singleplayerSaves.catalogId, params.sourceId),
            eq(schema.singleplayerSaves.gameId, params.gameId),
          ),
        )
        .limit(1);

      const [gameVersion] = await db
        .select({
          manifestJson: schema.gameVersions.manifestJson,
          mode: schema.gameVersions.mode,
        })
        .from(schema.gameVersions)
        .where(
          and(
            eq(schema.gameVersions.catalogId, params.sourceId),
            eq(schema.gameVersions.gameId, params.gameId),
            eq(schema.gameVersions.status, "active"),
          ),
        )
        .orderBy(
          ...(save ? [desc(sql`${schema.gameVersions.sha256} = ${save.sha256}`)] : []),
          desc(schema.gameVersions.isDefault),
          desc(schema.gameVersions.installedAt),
        )
        .limit(1);

      if (!gameVersion) {
        throw new OpenGamesError(
          "NOT_FOUND",
          `Game ${params.sourceId}/${params.gameId} not found.`,
        );
      }

      if (gameVersion.mode !== "singleplayer") {
        throw new OpenGamesError(
          "FORBIDDEN",
          `Game ${params.sourceId}/${params.gameId} is not a singleplayer game.`,
        );
      }

      if (!hasManifestCapability(gameVersion.manifestJson, "savegame")) {
        throw new OpenGamesError(
          "FORBIDDEN",
          `Game ${params.sourceId}/${params.gameId} does not declare the savegame capability.`,
        );
      }

      if (!save) {
        throw new OpenGamesError("NOT_FOUND", "Singleplayer save not found.");
      }

      return {
        sourceId: save.catalogId,
        gameId: save.gameId,
        userId: save.userId,
        sha256: save.sha256,
        saveSchemaVersion: save.saveSchemaVersion,
        revision: save.revision,
        state: save.stateJson,
        updatedAt: save.updatedAt.toISOString(),
      };
    },

    async putSingleplayerSave(
      params: { sourceId: string; gameId: string; userId: string },
      payload: SingleplayerSavePutRequest,
    ): Promise<SingleplayerSavePutResponse> {
      assertStateByteLimit(payload.state, snapshotMaxBytes);

      // Do not filter by active status so draining singleplayer rooms on recently disabled versions can still save.
      const [gameVersion] = await db
        .select({
          manifestJson: schema.gameVersions.manifestJson,
          mode: schema.gameVersions.mode,
        })
        .from(schema.gameVersions)
        .where(
          and(
            eq(schema.gameVersions.catalogId, params.sourceId),
            eq(schema.gameVersions.gameId, params.gameId),
            eq(schema.gameVersions.sha256, payload.sha256),
          ),
        )
        .limit(1);

      if (!gameVersion) {
        throw new OpenGamesError(
          "NOT_FOUND",
          `Game version ${params.sourceId}/${params.gameId}@${payload.sha256} not found.`,
        );
      }

      if (gameVersion.mode !== "singleplayer") {
        throw new OpenGamesError(
          "FORBIDDEN",
          `Game ${params.sourceId}/${params.gameId} is not a singleplayer game.`,
        );
      }

      if (!hasManifestCapability(gameVersion.manifestJson, "savegame")) {
        throw new OpenGamesError(
          "FORBIDDEN",
          `Game ${params.sourceId}/${params.gameId} does not declare the savegame capability.`,
        );
      }

      const [existingUser] = await db
        .select({ id: schema.user.id })
        .from(schema.user)
        .where(eq(schema.user.id, params.userId))
        .limit(1);

      if (!existingUser) {
        throw new OpenGamesError("NOT_FOUND", `User ${params.userId} not found.`);
      }

      try {
        return await db.transaction(async (tx) => {
          const [existing] = await tx
            .select({ revision: schema.singleplayerSaves.revision })
            .from(schema.singleplayerSaves)
            .where(
              and(
                eq(schema.singleplayerSaves.userId, params.userId),
                eq(schema.singleplayerSaves.catalogId, params.sourceId),
                eq(schema.singleplayerSaves.gameId, params.gameId),
              ),
            )
            .for("update");

          const updatedAt = new Date();

          if (payload.expectedRevision === 0) {
            if (existing) {
              throw new OpenGamesError(
                "CONFLICT_REVISION_MISMATCH",
                `Expected revision 0 does not match current revision ${existing.revision}.`,
                { details: { expectedRevision: 0, currentRevision: existing.revision } },
              );
            }

            await tx.insert(schema.singleplayerSaves).values({
              userId: params.userId,
              catalogId: params.sourceId,
              gameId: params.gameId,
              sha256: payload.sha256,
              saveSchemaVersion: payload.saveSchemaVersion,
              revision: 1,
              stateJson: payload.state,
              updatedAt,
            });

            return {
              sourceId: params.sourceId,
              gameId: params.gameId,
              userId: params.userId,
              sha256: payload.sha256,
              saveSchemaVersion: payload.saveSchemaVersion,
              revision: 1,
              updatedAt: updatedAt.toISOString(),
            };
          }

          if (!existing || existing.revision !== payload.expectedRevision) {
            const currentRevision = existing?.revision ?? 0;
            throw new OpenGamesError(
              "CONFLICT_REVISION_MISMATCH",
              `Expected revision ${payload.expectedRevision} does not match current revision ${currentRevision}.`,
              {
                details: {
                  expectedRevision: payload.expectedRevision,
                  currentRevision,
                },
              },
            );
          }

          const nextRevision = existing.revision + 1;

          await tx
            .update(schema.singleplayerSaves)
            .set({
              sha256: payload.sha256,
              saveSchemaVersion: payload.saveSchemaVersion,
              revision: nextRevision,
              stateJson: payload.state,
              updatedAt,
            })
            .where(
              and(
                eq(schema.singleplayerSaves.userId, params.userId),
                eq(schema.singleplayerSaves.catalogId, params.sourceId),
                eq(schema.singleplayerSaves.gameId, params.gameId),
              ),
            );

          return {
            sourceId: params.sourceId,
            gameId: params.gameId,
            userId: params.userId,
            sha256: payload.sha256,
            saveSchemaVersion: payload.saveSchemaVersion,
            revision: nextRevision,
            updatedAt: updatedAt.toISOString(),
          };
        });
      } catch (error) {
        if (payload.expectedRevision === 0 && isUniqueViolation(error)) {
          const [current] = await db
            .select({ revision: schema.singleplayerSaves.revision })
            .from(schema.singleplayerSaves)
            .where(
              and(
                eq(schema.singleplayerSaves.userId, params.userId),
                eq(schema.singleplayerSaves.catalogId, params.sourceId),
                eq(schema.singleplayerSaves.gameId, params.gameId),
              ),
            )
            .limit(1);

          throw new OpenGamesError(
            "CONFLICT_REVISION_MISMATCH",
            `Expected revision 0 does not match current revision ${current?.revision ?? 1}.`,
            { details: { expectedRevision: 0, currentRevision: current?.revision ?? 1 } },
          );
        }
        throw error;
      }
    },
  };
}
