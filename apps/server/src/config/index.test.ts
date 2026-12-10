import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "./index.ts";

describe("loadConfig", () => {
  it("applies sensible defaults when env is empty", () => {
    const config = loadConfig({});

    expect(config.nodeEnv).toBe("development");
    expect(config.host).toBe("0.0.0.0");
    expect(config.port).toBe(6490);
    expect(config.logLevel).toBe("info");
    expect(config.appOrigin).toBe("http://localhost:6490");
    expect(config.gamesOrigin).toBeUndefined();
  });

  it("treats empty and whitespace-only env vars as unset and trims surrounding spaces", () => {
    const config = loadConfig({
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
      loadConfig({ PORT: "abc" });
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
      loadConfig({ APP_ORIGIN: "https://opengames.example.com/app" });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ConfigError);
    const configError = caught as ConfigError;
    expect(configError.issues[0]?.envVar).toBe("APP_ORIGIN");
    expect(configError.message).toContain("APP_ORIGIN:");
  });

  it("collects all invalid environment variables in a single ConfigError", () => {
    let caught: unknown;
    try {
      loadConfig({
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
