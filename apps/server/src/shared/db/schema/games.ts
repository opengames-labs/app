import type { Catalog } from "@opengames-labs/protocol";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth.ts";

export const gameModeEnum = pgEnum("game_mode", ["singleplayer", "multiplayer"]);

export const gameVersionStatusEnum = pgEnum("game_version_status", ["active", "disabled"]);

export const installJobStatusEnum = pgEnum("install_job_status", [
  "queued",
  "validating",
  "completed",
  "failed",
]);

export const catalogs = pgTable(
  "catalogs",
  {
    id: uuid("id").default(sql`uuidv7()`).primaryKey(),
    name: text("name").notNull(),
    url: text("url").notNull(),
    isOfficial: boolean("is_official").notNull().default(false),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    lastSyncedEtag: text("last_synced_etag"),
    syncedCatalogJson: jsonb("synced_catalog_json").$type<Catalog>(),
    removedAt: timestamp("removed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("catalogs_active_url_uq").on(table.url).where(sql`${table.removedAt} IS NULL`),
  ],
);

export const gameVersions = pgTable(
  "game_versions",
  {
    id: uuid("id").default(sql`uuidv7()`).primaryKey(),
    catalogId: uuid("catalog_id")
      .notNull()
      .references(() => catalogs.id),
    gameId: text("game_id").notNull(),
    version: text("version").notNull(),
    sha256: text("sha256").notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    manifestJson: jsonb("manifest_json").$type<Record<string, unknown>>().notNull(),
    sdkApiMajor: integer("sdk_api_major").notNull(),
    mode: gameModeEnum("mode").notNull(),
    s3ArchiveKey: text("s3_archive_key").notNull(),
    s3ClientPrefix: text("s3_client_prefix").notNull(),
    s3ServerKey: text("s3_server_key").notNull(),
    isDefault: boolean("is_default").notNull().default(false),
    status: gameVersionStatusEnum("status").notNull().default("active"),
    installedAt: timestamp("installed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("game_versions_catalog_game_version_uq").on(
      table.catalogId,
      table.gameId,
      table.version,
    ),
    uniqueIndex("game_versions_default_uq")
      .on(table.catalogId, table.gameId)
      .where(sql`${table.isDefault} = true`),
    index("game_versions_sha256_idx").on(table.sha256),
    index("game_versions_status_idx").on(table.status),
  ],
);

export const installJobs = pgTable(
  "install_jobs",
  {
    id: uuid("id").default(sql`uuidv7()`).primaryKey(),
    catalogId: uuid("catalog_id")
      .notNull()
      .references(() => catalogs.id),
    gameId: text("game_id").notNull(),
    version: text("version").notNull(),
    requestedBy: uuid("requested_by").references(() => user.id, { onDelete: "set null" }),
    status: installJobStatusEnum("status").notNull().default("queued"),
    bullmqJobId: text("bullmq_job_id").notNull().unique(),
    sha256: text("sha256"),
    errorCode: text("error_code"),
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [index("install_jobs_status_idx").on(table.status)],
);
