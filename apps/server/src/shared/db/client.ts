import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool, type PoolClient } from "pg";
import * as schema from "./schema/index.ts";

const CONNECTION_TIMEOUT_MS = 5_000;
const HEALTH_CHECK_TIMEOUT_MS = 3_000;

export type Database = NodePgDatabase<typeof schema>;

export function isUniqueViolation(error: unknown): boolean {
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

export function createDatabase(connectionString: string, onPoolError?: (error: Error) => void) {
  const pool = new Pool({
    connectionString,
    connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
  });
  // Always attach a pool error handler so idle client disconnects never crash the process.
  pool.on("error", (error) => {
    onPoolError?.(error);
  });
  const db = drizzle(pool, { schema });

  return {
    pool,
    db,
    async checkHealth(): Promise<boolean> {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Database health check timed out")),
          HEALTH_CHECK_TIMEOUT_MS,
        );
      });

      const connectPromise = pool.connect();
      let client: PoolClient | undefined;
      let destroyClient = false;
      try {
        client = await Promise.race([connectPromise, timeoutPromise]);
        await Promise.race([client.query("SELECT 1"), timeoutPromise]);
        return true;
      } catch {
        destroyClient = true;
        if (!client) {
          void connectPromise.then(
            (lateClient) => {
              lateClient.release(true);
            },
            () => {},
          );
        }
        return false;
      } finally {
        clearTimeout(timer);
        client?.release(destroyClient);
      }
    },
    async close(): Promise<void> {
      await pool.end();
    },
  };
}

export type DatabaseConnection = ReturnType<typeof createDatabase>;
