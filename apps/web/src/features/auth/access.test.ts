import { afterEach, describe, expect, it, vi } from "vitest";
import { hasPermission, isEnvAdmin, parseEmailList } from "./access";

describe("access", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("lets admins do everything and users only join games", () => {
    expect(hasPermission("admin", "admin:access")).toBe(true);
    expect(hasPermission("admin", "games:join")).toBe(true);
    expect(hasPermission("user", "games:join")).toBe(true);
    expect(hasPermission("user", "admin:access")).toBe(false);
    expect(hasPermission("user", "games:manage")).toBe(false);
    expect(hasPermission(null, "games:join")).toBe(false);
  });

  it("parses ADMIN_EMAILS separated by commas or whitespace, ignoring case", () => {
    expect([...parseEmailList(" Ada@Example.com, bob@example.com\n carol@example.com,,")]).toEqual([
      "ada@example.com",
      "bob@example.com",
      "carol@example.com",
    ]);
    expect(parseEmailList(undefined).size).toBe(0);
  });

  it("treats emails from ADMIN_EMAILS as admins", () => {
    vi.stubEnv("ADMIN_EMAILS", "ada@example.com");
    expect(isEnvAdmin("ADA@example.com")).toBe(true);
    expect(isEnvAdmin("bob@example.com")).toBe(false);
  });
});
