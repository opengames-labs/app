CREATE TYPE "public"."game_mode" AS ENUM('singleplayer', 'multiplayer');--> statement-breakpoint
CREATE TYPE "public"."game_version_status" AS ENUM('active', 'disabled');--> statement-breakpoint
CREATE TYPE "public"."install_job_status" AS ENUM('queued', 'validating', 'completed', 'failed');--> statement-breakpoint
CREATE TYPE "public"."match_status" AS ENUM('waiting', 'active', 'paused', 'finished', 'aborted');--> statement-breakpoint
CREATE TABLE "account" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" uuid NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" uuid NOT NULL,
	"impersonated_by" text,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"role" text,
	"banned" boolean DEFAULT false,
	"ban_reason" text,
	"ban_expires" timestamp with time zone,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "catalogs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"name" text NOT NULL,
	"url" text NOT NULL,
	"is_official" boolean DEFAULT false NOT NULL,
	"last_synced_at" timestamp with time zone,
	"last_synced_etag" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "catalogs_url_unique" UNIQUE("url")
);
--> statement-breakpoint
CREATE TABLE "game_versions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"catalog_id" uuid NOT NULL,
	"game_id" text NOT NULL,
	"version" text NOT NULL,
	"sha256" text NOT NULL,
	"size_bytes" bigint NOT NULL,
	"manifest_json" jsonb NOT NULL,
	"sdk_api_major" integer NOT NULL,
	"mode" "game_mode" NOT NULL,
	"s3_archive_key" text NOT NULL,
	"s3_client_prefix" text NOT NULL,
	"s3_server_key" text NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"status" "game_version_status" DEFAULT 'active' NOT NULL,
	"installed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "install_jobs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"catalog_id" uuid NOT NULL,
	"game_id" text NOT NULL,
	"version" text NOT NULL,
	"requested_by" uuid,
	"status" "install_job_status" DEFAULT 'queued' NOT NULL,
	"bullmq_job_id" text NOT NULL,
	"sha256" text,
	"error_code" text,
	"error_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "install_jobs_bullmq_job_id_unique" UNIQUE("bullmq_job_id")
);
--> statement-breakpoint
CREATE TABLE "match_players" (
	"match_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"seat_index" integer NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "match_players_match_id_user_id_pk" PRIMARY KEY("match_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "match_results" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"match_id" uuid NOT NULL,
	"owner_epoch" bigint NOT NULL,
	"sha256" text NOT NULL,
	"outcome_json" jsonb NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "match_results_match_id_unique" UNIQUE("match_id")
);
--> statement-breakpoint
CREATE TABLE "match_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"match_id" uuid NOT NULL,
	"revision" bigint NOT NULL,
	"owner_epoch" bigint NOT NULL,
	"sha256" text NOT NULL,
	"save_schema_version" integer NOT NULL,
	"state_json" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "matches" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"game_version_id" uuid NOT NULL,
	"sha256" text NOT NULL,
	"status" "match_status" DEFAULT 'waiting' NOT NULL,
	"settings_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"owner_epoch" bigint DEFAULT 1 NOT NULL,
	"last_snapshot_revision" bigint DEFAULT 0 NOT NULL,
	"last_snapshot_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "singleplayer_saves" (
	"user_id" uuid NOT NULL,
	"catalog_id" uuid NOT NULL,
	"game_id" text NOT NULL,
	"sha256" text NOT NULL,
	"save_schema_version" integer NOT NULL,
	"revision" bigint DEFAULT 1 NOT NULL,
	"state_json" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "singleplayer_saves_user_id_catalog_id_game_id_pk" PRIMARY KEY("user_id","catalog_id","game_id")
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_versions" ADD CONSTRAINT "game_versions_catalog_id_catalogs_id_fk" FOREIGN KEY ("catalog_id") REFERENCES "public"."catalogs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "install_jobs" ADD CONSTRAINT "install_jobs_catalog_id_catalogs_id_fk" FOREIGN KEY ("catalog_id") REFERENCES "public"."catalogs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "install_jobs" ADD CONSTRAINT "install_jobs_requested_by_user_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_players" ADD CONSTRAINT "match_players_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_players" ADD CONSTRAINT "match_players_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_results" ADD CONSTRAINT "match_results_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_snapshots" ADD CONSTRAINT "match_snapshots_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_game_version_id_game_versions_id_fk" FOREIGN KEY ("game_version_id") REFERENCES "public"."game_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "singleplayer_saves" ADD CONSTRAINT "singleplayer_saves_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "singleplayer_saves" ADD CONSTRAINT "singleplayer_saves_catalog_id_catalogs_id_fk" FOREIGN KEY ("catalog_id") REFERENCES "public"."catalogs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_userId_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "session_userId_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");--> statement-breakpoint
CREATE UNIQUE INDEX "game_versions_catalog_game_version_uq" ON "game_versions" USING btree ("catalog_id","game_id","version");--> statement-breakpoint
CREATE UNIQUE INDEX "game_versions_default_uq" ON "game_versions" USING btree ("catalog_id","game_id") WHERE "game_versions"."is_default" = true;--> statement-breakpoint
CREATE INDEX "game_versions_sha256_idx" ON "game_versions" USING btree ("sha256");--> statement-breakpoint
CREATE INDEX "game_versions_status_idx" ON "game_versions" USING btree ("status");--> statement-breakpoint
CREATE INDEX "install_jobs_status_idx" ON "install_jobs" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "match_players_match_seat_uq" ON "match_players" USING btree ("match_id","seat_index");--> statement-breakpoint
CREATE UNIQUE INDEX "match_snapshots_match_revision_uq" ON "match_snapshots" USING btree ("match_id","revision");--> statement-breakpoint
CREATE INDEX "matches_game_version_id_idx" ON "matches" USING btree ("game_version_id");