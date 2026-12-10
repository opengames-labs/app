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

export const nodeEnvSchema = z.enum(["development", "test", "production"]);

const logLevelSchema = z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]);

const envSchema = z.object({
  NODE_ENV: nodeEnvSchema.default("development"),
  HOST: z.string().min(1).default("0.0.0.0"),
  PORT: z.coerce.number().int().min(1).max(65535).default(6490),
  LOG_LEVEL: logLevelSchema.optional(),
  WEB_DIST_DIR: z.string().min(1).optional(),
  APP_ORIGIN: originSchema.optional(),
  GAMES_ORIGIN: originSchema.optional(),
});

export interface ConfigIssue {
  envVar: string;
  message: string;
}

export class ConfigError extends Error {
  readonly issues: readonly ConfigIssue[];

  constructor(issues: readonly ConfigIssue[], options?: ErrorOptions) {
    const summary = issues.map((issue) => `${issue.envVar}: ${issue.message}`).join(", ");
    super(`Invalid environment configuration (${summary})`, options);
    this.name = "ConfigError";
    this.issues = issues;
  }
}

export interface AppConfig {
  nodeEnv: z.infer<typeof nodeEnvSchema>;
  host: string;
  port: number;
  logLevel: z.infer<typeof logLevelSchema>;
  webDistDir: string;
  appOrigin: string;
  /** Dedicated game iframe origin for cookie isolation with IndexedDB support. When omitted, games use an opaque sandbox on `appOrigin`. */
  gamesOrigin?: string | undefined;
}

const DEFAULT_WEB_DIST_DIR = resolve(fileURLToPath(new URL("../../../web/dist", import.meta.url)));

function normalizeEnv(env: NodeJS.ProcessEnv): Record<string, string | undefined> {
  const normalized: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(env)) {
    const trimmed = value?.trim();
    normalized[key] = trimmed ? trimmed : undefined;
  }
  return normalized;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const result = envSchema.safeParse(normalizeEnv(env));

  if (!result.success) {
    const issues: ConfigIssue[] = result.error.issues.map((issue) => ({
      envVar: issue.path.join(".") || "ENV",
      message: issue.message,
    }));
    throw new ConfigError(issues, { cause: result.error });
  }

  const parsed = result.data;
  const defaultLogLevel = parsed.NODE_ENV === "test" ? "silent" : "info";

  return {
    nodeEnv: parsed.NODE_ENV,
    host: parsed.HOST,
    port: parsed.PORT,
    logLevel: parsed.LOG_LEVEL ?? defaultLogLevel,
    webDistDir: parsed.WEB_DIST_DIR ? resolve(parsed.WEB_DIST_DIR) : DEFAULT_WEB_DIST_DIR,
    appOrigin: parsed.APP_ORIGIN ?? `http://localhost:${parsed.PORT}`,
    gamesOrigin: parsed.GAMES_ORIGIN,
  };
}
