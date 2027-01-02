import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { parseAllowedHost } from "../shared/http/safe-https-fetch.ts";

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

export const postgresUrlSchema = z.url().refine((value) => {
  const url = new URL(value);
  return url.protocol === "postgres:" || url.protocol === "postgresql:";
}, "Must be a postgres:// or postgresql:// connection URL");

const httpUrlSchema = z.url().refine((value) => {
  const url = new URL(value);
  return url.protocol === "http:" || url.protocol === "https:";
}, "Must be an http:// or https:// URL");

const envBooleanSchema = z
  .enum(["true", "false", "1", "0"])
  .transform((value) => value === "true" || value === "1");

const DEFAULT_CATALOG_ALLOWED_HOSTS = ["raw.githubusercontent.com"] as const;

const allowedHostsSchema = z.string().transform((value, ctx): readonly string[] | null => {
  if (value === "*") {
    return null;
  }

  const hosts: string[] = [];
  for (const entry of value.split(",")) {
    if (!entry.trim()) {
      continue;
    }
    const parsed = parseAllowedHost(entry);
    if (parsed === null) {
      ctx.addIssue({
        code: "custom",
        message:
          'Must be "*" or a comma-separated list of hostnames without schemes, ports, or paths',
      });
      return z.NEVER;
    }
    hosts.push(parsed);
  }
  if (hosts.length === 0) {
    ctx.addIssue({ code: "custom", message: "Must contain at least one hostname" });
    return z.NEVER;
  }
  return hosts;
});

const secretSchema = z.string().min(32, "Must be at least 32 characters");

export const nodeEnvSchema = z.enum(["development", "test", "production"]);

export const logLevelSchema = z.enum([
  "fatal",
  "error",
  "warn",
  "info",
  "debug",
  "trace",
  "silent",
]);

const envSchema = z
  .object({
    NODE_ENV: nodeEnvSchema.default("development"),
    HOST: z.string().min(1).default("0.0.0.0"),
    PORT: z.coerce.number().int().min(1).max(65535).default(6490),
    LOG_LEVEL: logLevelSchema.optional(),
    WEB_DIST_DIR: z.string().min(1).optional(),
    APP_ORIGIN: originSchema.optional(),
    GAMES_ORIGIN: originSchema.optional(),
    DATABASE_URL: postgresUrlSchema.optional(),
    AUTO_MIGRATE: envBooleanSchema.default(false),
    BETTER_AUTH_SECRET: secretSchema.optional(),
    RUNTIME_API_TOKEN: secretSchema.optional(),
    RUNTIME_API_TOKEN_NEXT: secretSchema.optional(),
    SNAPSHOT_RETENTION_COUNT: z.coerce.number().int().min(1).max(1000).default(10),
    SNAPSHOT_MAX_BYTES: z.coerce.number().int().min(1024).max(16_777_216).default(1_048_576),
    CATALOG_FETCH_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120_000).default(15_000),
    CATALOG_MAX_BYTES: z.coerce.number().int().min(1024).max(16_777_216).default(2_097_152),
    CATALOG_MAX_REDIRECTS: z.coerce.number().int().min(0).max(10).default(3),
    CATALOG_ALLOWED_HOSTS: allowedHostsSchema.optional(),
    S3_ENDPOINT: httpUrlSchema.optional(),
    S3_REGION: z.string().min(1).default("us-east-1"),
    S3_BUCKET: z.string().min(1).optional(),
    S3_ACCESS_KEY_ID: z.string().min(1).optional(),
    S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
    S3_FORCE_PATH_STYLE: envBooleanSchema.default(true),
  })
  .superRefine((data, ctx) => {
    const requiredS3Keys = ["S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"] as const;

    if (data.NODE_ENV !== "test") {
      const requiredKeys = [
        "DATABASE_URL",
        "BETTER_AUTH_SECRET",
        "RUNTIME_API_TOKEN",
        ...requiredS3Keys,
      ] as const;
      for (const key of requiredKeys) {
        if (!data[key]) {
          ctx.addIssue({ code: "custom", path: [key], message: "Required" });
        }
      }
      return;
    }

    if (data.AUTO_MIGRATE && !data.DATABASE_URL) {
      ctx.addIssue({
        code: "custom",
        path: ["DATABASE_URL"],
        message: "Required when AUTO_MIGRATE=true",
      });
    }

    const anyS3Configured = Boolean(
      data.S3_BUCKET || data.S3_ENDPOINT || data.S3_ACCESS_KEY_ID || data.S3_SECRET_ACCESS_KEY,
    );
    if (anyS3Configured) {
      for (const key of requiredS3Keys) {
        if (!data[key]) {
          ctx.addIssue({
            code: "custom",
            path: [key],
            message: "Required when S3 storage is configured",
          });
        }
      }
    }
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

export interface S3Config {
  endpoint?: string | undefined;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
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
  databaseUrl?: string | undefined;
  autoMigrate: boolean;
  betterAuthSecret?: string | undefined;
  runtimeApiToken?: string | undefined;
  runtimeApiTokenNext?: string | undefined;
  snapshotRetentionCount: number;
  snapshotMaxBytes: number;
  catalogFetchTimeoutMs: number;
  catalogMaxBytes: number;
  catalogMaxRedirects: number;
  catalogAllowedHosts?: readonly string[] | undefined;
  s3?: S3Config | undefined;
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
  const s3 =
    parsed.S3_BUCKET && parsed.S3_ACCESS_KEY_ID && parsed.S3_SECRET_ACCESS_KEY
      ? {
          endpoint: parsed.S3_ENDPOINT,
          region: parsed.S3_REGION,
          bucket: parsed.S3_BUCKET,
          accessKeyId: parsed.S3_ACCESS_KEY_ID,
          secretAccessKey: parsed.S3_SECRET_ACCESS_KEY,
          forcePathStyle: parsed.S3_FORCE_PATH_STYLE,
        }
      : undefined;

  return {
    nodeEnv: parsed.NODE_ENV,
    host: parsed.HOST,
    port: parsed.PORT,
    logLevel: parsed.LOG_LEVEL ?? defaultLogLevel,
    webDistDir: parsed.WEB_DIST_DIR ? resolve(parsed.WEB_DIST_DIR) : DEFAULT_WEB_DIST_DIR,
    appOrigin: parsed.APP_ORIGIN ?? `http://localhost:${parsed.PORT}`,
    gamesOrigin: parsed.GAMES_ORIGIN,
    databaseUrl: parsed.DATABASE_URL,
    autoMigrate: parsed.AUTO_MIGRATE,
    betterAuthSecret: parsed.BETTER_AUTH_SECRET,
    runtimeApiToken: parsed.RUNTIME_API_TOKEN,
    runtimeApiTokenNext: parsed.RUNTIME_API_TOKEN_NEXT,
    snapshotRetentionCount: parsed.SNAPSHOT_RETENTION_COUNT,
    snapshotMaxBytes: parsed.SNAPSHOT_MAX_BYTES,
    catalogFetchTimeoutMs: parsed.CATALOG_FETCH_TIMEOUT_MS,
    catalogMaxBytes: parsed.CATALOG_MAX_BYTES,
    catalogMaxRedirects: parsed.CATALOG_MAX_REDIRECTS,
    catalogAllowedHosts:
      parsed.CATALOG_ALLOWED_HOSTS === undefined
        ? [...DEFAULT_CATALOG_ALLOWED_HOSTS]
        : (parsed.CATALOG_ALLOWED_HOSTS ?? undefined),
    s3,
  };
}
