import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const originSchema = z
  .url()
  .refine((value) => {
    const url = new URL(value);
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      url.origin === value.replace(/\/$/, "")
    );
  }, "Must be an http(s) origin without path, query, or hash (e.g. https://opengames.example.com)")
  .transform((value) => new URL(value).origin);

const configSchema = z.object({
  nodeEnv: z.enum(["development", "test", "production"]).default("development"),
  host: z.string().min(1).default("0.0.0.0"),
  port: z.coerce.number().int().min(1).max(65535).default(8080),
  logLevel: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).optional(),
  webDistDir: z.string().min(1).optional(),
  appOrigin: originSchema.optional(),
  gamesOrigin: originSchema.optional(),
});

export interface AppConfig {
  nodeEnv: "development" | "test" | "production";
  host: string;
  port: number;
  logLevel: "fatal" | "error" | "warn" | "info" | "debug" | "trace" | "silent";
  webDistDir: string;
  /**
   * Public origin where the OpenGames platform itself is hosted
   * (e.g. `https://opengames.example.com`). Used for auth cookies, CSP
   * `frame-ancestors`/`connect-src`, and Host-Bridge origin checks.
   */
  appOrigin: string;
  /**
   * Optional dedicated origin for serving sandboxed game client iframes
   * (e.g. `https://games.opengames.example.com`).
   * - When set: iframes load from this origin with `sandbox="allow-scripts allow-same-origin"`
   *   so game assets remain isolated from platform cookies while keeping engine IndexedDB caches.
   * - When omitted: games are served on `appOrigin` inside an opaque-origin iframe
   *   (`sandbox="allow-scripts"` only, no extra subdomain required).
   */
  gamesOrigin?: string | undefined;
}

const DEFAULT_WEB_DIST_DIR = resolve(fileURLToPath(new URL("../../../web/dist", import.meta.url)));

/**
 * Validates raw environment variables into a typed application configuration.
 * Loaded once at startup and injected into `createApp` / features via options
 * so tests can supply explicit overrides without mutating `process.env`.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = configSchema.parse({
    nodeEnv: env.NODE_ENV || undefined,
    host: env.HOST || undefined,
    port: env.PORT || undefined,
    logLevel: env.LOG_LEVEL || undefined,
    webDistDir: env.WEB_DIST_DIR || undefined,
    appOrigin: env.APP_ORIGIN || undefined,
    gamesOrigin: env.GAMES_ORIGIN || undefined,
  });

  const defaultLogLevel = parsed.nodeEnv === "test" ? "silent" : "info";

  return {
    nodeEnv: parsed.nodeEnv,
    host: parsed.host,
    port: parsed.port,
    logLevel: parsed.logLevel ?? defaultLogLevel,
    webDistDir: parsed.webDistDir ? resolve(parsed.webDistDir) : DEFAULT_WEB_DIST_DIR,
    appOrigin: parsed.appOrigin ?? `http://localhost:${parsed.port}`,
    gamesOrigin: parsed.gamesOrigin,
  };
}
