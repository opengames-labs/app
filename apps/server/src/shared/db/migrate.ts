import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { createLogger } from "../../app/logger.ts";
import { logLevelSchema, nodeEnvSchema, postgresUrlSchema } from "../../config/index.ts";

// Stable 64-bit PostgreSQL advisory lock keys reserved for OpenGames schema migrations.
const MIGRATION_LOCK_KEY_1 = 20420261;
const MIGRATION_LOCK_KEY_2 = 1;
const CONNECTION_TIMEOUT_MS = 5_000;

const MIGRATIONS_FOLDER = resolve(fileURLToPath(new URL("../../../drizzle", import.meta.url)));

export async function runMigrations(pool: Pool): Promise<void> {
  const client = await pool.connect();
  let destroyClient = false;
  try {
    await client.query("SELECT pg_advisory_lock($1, $2)", [
      MIGRATION_LOCK_KEY_1,
      MIGRATION_LOCK_KEY_2,
    ]);
    try {
      await migrate(drizzle(client), { migrationsFolder: MIGRATIONS_FOLDER });
    } finally {
      try {
        await client.query("SELECT pg_advisory_unlock($1, $2)", [
          MIGRATION_LOCK_KEY_1,
          MIGRATION_LOCK_KEY_2,
        ]);
      } catch {
        // Destroy the connection so PostgreSQL releases the session lock without masking the original error.
        destroyClient = true;
      }
    }
  } finally {
    client.release(destroyClient);
  }
}

async function runCli(): Promise<void> {
  const nodeEnv = nodeEnvSchema.catch("production").parse(process.env.NODE_ENV?.trim());
  const logLevel = logLevelSchema
    .catch(nodeEnv === "test" ? "silent" : "info")
    .parse(process.env.LOG_LEVEL?.trim());
  const logger = createLogger({ nodeEnv, logLevel });

  const parsedUrl = postgresUrlSchema.safeParse(process.env.DATABASE_URL?.trim());
  if (!parsedUrl.success) {
    logger.fatal(
      { issues: parsedUrl.error.issues.map((issue) => issue.message) },
      "Valid DATABASE_URL is required to run database migrations",
    );
    process.exitCode = 1;
    return;
  }

  const pool = new Pool({
    connectionString: parsedUrl.data,
    max: 1,
    connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
  });
  pool.on("error", (error) => {
    logger.error({ err: error }, "Unexpected PostgreSQL pool error on idle client");
  });

  try {
    logger.info({ migrationsFolder: MIGRATIONS_FOLDER }, "Running database migrations");
    await runMigrations(pool);
    logger.info("Database migrations completed");
  } catch (error) {
    logger.fatal({ err: error }, "Database migration failed");
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

const isEntryPoint =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntryPoint) {
  void runCli();
}
