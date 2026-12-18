ALTER TABLE "catalogs" DROP CONSTRAINT "catalogs_url_unique";--> statement-breakpoint
ALTER TABLE "catalogs" ADD COLUMN "synced_catalog_json" jsonb;--> statement-breakpoint
ALTER TABLE "catalogs" ADD COLUMN "removed_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "catalogs_active_url_uq" ON "catalogs" USING btree ("url") WHERE "catalogs"."removed_at" IS NULL;