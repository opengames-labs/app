import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "./index.ts";

const REQUIRED_DEV_ENV = {
  DATABASE_URL: "postgresql://opengames:opengames@localhost:5432/opengames",
  BETTER_AUTH_SECRET: "s".repeat(32),
  RUNTIME_API_TOKEN: "t".repeat(32),
  S3_BUCKET: "opengames",
  S3_ACCESS_KEY_ID: "access-key",
  S3_SECRET_ACCESS_KEY: "secret-key",
};

describe("loadConfig", () => {
  it("applies sensible defaults in development when required env vars are set", () => {
    const config = loadConfig(REQUIRED_DEV_ENV);

    expect(config.nodeEnv).toBe("development");
    expect(config.host).toBe("0.0.0.0");
    expect(config.port).toBe(6490);
    expect(config.logLevel).toBe("info");
    expect(config.appOrigin).toBe("http://localhost:6490");
    expect(config.gamesOrigin).toBeUndefined();
    expect(config.databaseUrl).toBe(REQUIRED_DEV_ENV.DATABASE_URL);
    expect(config.autoMigrate).toBe(false);
    expect(config.snapshotRetentionCount).toBe(10);
    expect(config.snapshotMaxBytes).toBe(1_048_576);
    expect(config.catalogFetchTimeoutMs).toBe(15_000);
    expect(config.catalogMaxBytes).toBe(2_097_152);
    expect(config.catalogMaxRedirects).toBe(3);
    expect(config.catalogAllowedHosts).toEqual(["raw.githubusercontent.com"]);
    expect(config.s3).toEqual({
      endpoint: undefined,
      region: "us-east-1",
      bucket: "opengames",
      accessKeyId: "access-key",
      secretAccessKey: "secret-key",
      forcePathStyle: true,
    });
  });

  it("allows omitting database, secrets, and S3 in test mode", () => {
    const config = loadConfig({ NODE_ENV: "test" });

    expect(config.nodeEnv).toBe("test");
    expect(config.logLevel).toBe("silent");
    expect(config.databaseUrl).toBeUndefined();
    expect(config.betterAuthSecret).toBeUndefined();
    expect(config.runtimeApiToken).toBeUndefined();
    expect(config.s3).toBeUndefined();
  });

  it("parses database, auth, runtime API, and S3 configuration", () => {
    const secret = "s".repeat(32);
    const token = "t".repeat(32);
    const nextToken = "n".repeat(32);
    const config = loadConfig({
      DATABASE_URL: "postgresql://opengames:secret@localhost:5432/opengames",
      AUTO_MIGRATE: "true",
      BETTER_AUTH_SECRET: secret,
      RUNTIME_API_TOKEN: token,
      RUNTIME_API_TOKEN_NEXT: nextToken,
      SNAPSHOT_RETENTION_COUNT: "15",
      SNAPSHOT_MAX_BYTES: "524288",
      CATALOG_FETCH_TIMEOUT_MS: "10000",
      CATALOG_MAX_BYTES: "1048576",
      CATALOG_MAX_REDIRECTS: "2",
      CATALOG_ALLOWED_HOSTS: "Raw.GitHubUserContent.com, catalog.example.com.",
      S3_ENDPOINT: "http://localhost:3900",
      S3_REGION: "garage",
      S3_BUCKET: "opengames",
      S3_ACCESS_KEY_ID: "access-key",
      S3_SECRET_ACCESS_KEY: "secret-key",
      S3_FORCE_PATH_STYLE: "false",
    });

    expect(config.databaseUrl).toBe("postgresql://opengames:secret@localhost:5432/opengames");
    expect(config.autoMigrate).toBe(true);
    expect(config.betterAuthSecret).toBe(secret);
    expect(config.runtimeApiToken).toBe(token);
    expect(config.runtimeApiTokenNext).toBe(nextToken);
    expect(config.snapshotRetentionCount).toBe(15);
    expect(config.snapshotMaxBytes).toBe(524288);
    expect(config.catalogFetchTimeoutMs).toBe(10000);
    expect(config.catalogMaxBytes).toBe(1048576);
    expect(config.catalogMaxRedirects).toBe(2);
    expect(config.catalogAllowedHosts).toEqual([
      "raw.githubusercontent.com",
      "catalog.example.com",
    ]);
    expect(config.s3).toEqual({
      endpoint: "http://localhost:3900",
      region: "garage",
      bucket: "opengames",
      accessKeyId: "access-key",
      secretAccessKey: "secret-key",
      forcePathStyle: false,
    });
  });

  it("requires database, secrets, and S3 credentials in development and production", () => {
    for (const env of [{}, { NODE_ENV: "production" }]) {
      let caught: unknown;
      try {
        loadConfig(env);
      } catch (error) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(ConfigError);
      const configError = caught as ConfigError;
      expect(configError.issues.map((issue) => issue.envVar)).toEqual([
        "DATABASE_URL",
        "BETTER_AUTH_SECRET",
        "RUNTIME_API_TOKEN",
        "S3_BUCKET",
        "S3_ACCESS_KEY_ID",
        "S3_SECRET_ACCESS_KEY",
      ]);
    }
  });

  it("requires DATABASE_URL when AUTO_MIGRATE=true in test mode", () => {
    let caught: unknown;
    try {
      loadConfig({ NODE_ENV: "test", AUTO_MIGRATE: "true" });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ConfigError);
    expect((caught as ConfigError).issues.map((issue) => issue.envVar)).toEqual(["DATABASE_URL"]);
  });

  it("rejects partial S3 configuration and short secrets", () => {
    let caught: unknown;
    try {
      loadConfig({
        NODE_ENV: "test",
        DATABASE_URL: "mysql://localhost/db",
        BETTER_AUTH_SECRET: "too-short",
        S3_ENDPOINT: "http://localhost:3900",
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ConfigError);
    const configError = caught as ConfigError;
    expect(configError.issues.map((issue) => issue.envVar)).toEqual([
      "DATABASE_URL",
      "BETTER_AUTH_SECRET",
      "S3_BUCKET",
      "S3_ACCESS_KEY_ID",
      "S3_SECRET_ACCESS_KEY",
    ]);
  });

  it("treats empty and whitespace-only env vars as unset and trims surrounding spaces", () => {
    const config = loadConfig({
      ...REQUIRED_DEV_ENV,
      NODE_ENV: "  ",
      HOST: "   ",
      PORT: " 6495 ",
      LOG_LEVEL: "",
      APP_ORIGIN: "  ",
      GAMES_ORIGIN: "",
    });

    expect(config.nodeEnv).toBe("development");
    expect(config.host).toBe("0.0.0.0");
    expect(config.port).toBe(6495);
    expect(config.logLevel).toBe("info");
    expect(config.appOrigin).toBe("http://localhost:6495");
    expect(config.gamesOrigin).toBeUndefined();
  });

  it("throws ConfigError naming PORT when PORT is not a valid port number", () => {
    let caught: unknown;
    try {
      loadConfig({ ...REQUIRED_DEV_ENV, PORT: "abc" });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ConfigError);
    const configError = caught as ConfigError;
    expect(configError.issues).toHaveLength(1);
    expect(configError.issues[0]?.envVar).toBe("PORT");
    expect(configError.message).toContain("PORT:");
    expect(configError.message).not.toContain("port:");
  });

  it("throws ConfigError naming APP_ORIGIN when APP_ORIGIN includes a path", () => {
    let caught: unknown;
    try {
      loadConfig({ ...REQUIRED_DEV_ENV, APP_ORIGIN: "https://opengames.example.com/app" });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ConfigError);
    const configError = caught as ConfigError;
    expect(configError.issues[0]?.envVar).toBe("APP_ORIGIN");
    expect(configError.message).toContain("APP_ORIGIN:");
  });

  it("rejects invalid CATALOG_ALLOWED_HOSTS values while normalizing IPv6 literals and IDNs", () => {
    for (const invalid of [
      ",",
      " , , ",
      "catalog.example.com:8443",
      "catalog.example.com..",
      "[catalog.example.com",
      "catalog.example.com]",
      "[catalog.example.com]",
      "*.example.com",
      "*,catalog.example.com",
    ]) {
      let caught: unknown;
      try {
        loadConfig({ ...REQUIRED_DEV_ENV, CATALOG_ALLOWED_HOSTS: invalid });
      } catch (error) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(ConfigError);
      expect((caught as ConfigError).issues[0]?.envVar).toBe("CATALOG_ALLOWED_HOSTS");
    }

    const optOutConfig = loadConfig({ ...REQUIRED_DEV_ENV, CATALOG_ALLOWED_HOSTS: " * " });
    expect(optOutConfig.catalogAllowedHosts).toBeUndefined();

    const normalizedConfig = loadConfig({
      ...REQUIRED_DEV_ENV,
      CATALOG_ALLOWED_HOSTS: "[2606:2800:0220:0001:0248:1893:25c8:1946], bücher.example",
    });
    expect(normalizedConfig.catalogAllowedHosts).toEqual([
      "2606:2800:220:1:248:1893:25c8:1946",
      "xn--bcher-kva.example",
    ]);
  });

  it("collects all invalid environment variables in a single ConfigError", () => {
    let caught: unknown;
    try {
      loadConfig({
        ...REQUIRED_DEV_ENV,
        PORT: "99999",
        LOG_LEVEL: "verbose",
        GAMES_ORIGIN: "ftp://games.example.com",
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ConfigError);
    const configError = caught as ConfigError;
    expect(configError.issues.map((issue) => issue.envVar)).toEqual([
      "PORT",
      "LOG_LEVEL",
      "GAMES_ORIGIN",
    ]);
  });
});
