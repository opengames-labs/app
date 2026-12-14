import { sql } from "drizzle-orm";
import {
  bigint,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth.ts";
import { catalogs, gameVersions } from "./games.ts";

export const matchStatusEnum = pgEnum("match_status", [
  "waiting",
  "active",
  "paused",
  "finished",
  "aborted",
]);

export const matches = pgTable(
  "matches",
  {
    id: uuid("id").default(sql`uuidv7()`).primaryKey(),
    gameVersionId: uuid("game_version_id")
      .notNull()
      .references(() => gameVersions.id),
    sha256: text("sha256").notNull(),
    status: matchStatusEnum("status").notNull().default("waiting"),
    settingsJson: jsonb("settings_json").$type<Record<string, unknown>>().notNull().default({}),
    ownerEpoch: bigint("owner_epoch", { mode: "number" }).notNull().default(1),
    lastSnapshotRevision: bigint("last_snapshot_revision", { mode: "number" }).notNull().default(0),
    lastSnapshotAt: timestamp("last_snapshot_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => [index("matches_game_version_id_idx").on(table.gameVersionId)],
);

export const matchPlayers = pgTable(
  "match_players",
  {
    matchId: uuid("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    seatIndex: integer("seat_index").notNull(),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.matchId, table.userId] }),
    uniqueIndex("match_players_match_seat_uq").on(table.matchId, table.seatIndex),
  ],
);

export const matchSnapshots = pgTable(
  "match_snapshots",
  {
    id: uuid("id").default(sql`uuidv7()`).primaryKey(),
    matchId: uuid("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    revision: bigint("revision", { mode: "number" }).notNull(),
    ownerEpoch: bigint("owner_epoch", { mode: "number" }).notNull(),
    sha256: text("sha256").notNull(),
    saveSchemaVersion: integer("save_schema_version").notNull(),
    stateJson: jsonb("state_json").$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("match_snapshots_match_revision_uq").on(table.matchId, table.revision)],
);

export const matchResults = pgTable("match_results", {
  id: uuid("id").default(sql`uuidv7()`).primaryKey(),
  matchId: uuid("match_id")
    .notNull()
    .unique()
    .references(() => matches.id, { onDelete: "cascade" }),
  ownerEpoch: bigint("owner_epoch", { mode: "number" }).notNull(),
  sha256: text("sha256").notNull(),
  outcomeJson: jsonb("outcome_json").$type<Record<string, unknown>>().notNull(),
  recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
});

export const singleplayerSaves = pgTable(
  "singleplayer_saves",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    catalogId: uuid("catalog_id")
      .notNull()
      .references(() => catalogs.id),
    gameId: text("game_id").notNull(),
    sha256: text("sha256").notNull(),
    saveSchemaVersion: integer("save_schema_version").notNull(),
    revision: bigint("revision", { mode: "number" }).notNull().default(1),
    stateJson: jsonb("state_json").$type<Record<string, unknown>>().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [primaryKey({ columns: [table.userId, table.catalogId, table.gameId] })],
);
