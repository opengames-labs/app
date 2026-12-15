import { apiErrorEnvelopeSchema } from "@opengames-labs/protocol";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../../app/create-app.ts";
import { loadConfig } from "../../config/index.ts";

const URL = "/api/v1/games/example-game/permissions";

describe("game permissions (mock)", () => {
  const apps: Array<Awaited<ReturnType<typeof createApp>>> = [];

  afterEach(async () => {
    while (apps.length > 0) {
      await apps.pop()?.close();
    }
  });

  async function createTestApp() {
    const app = await createApp({
      config: { ...loadConfig({ NODE_ENV: "test" }), webDistDir: "/non-existent" },
    });
    apps.push(app);
    return app;
  }

  it("returns no permissions for a user who was never granted any", async () => {
    const app = await createTestApp();
    const response = await app.inject({ url: URL, query: { email: "player@example.com" } });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      gameId: "example-game",
      email: "player@example.com",
      permissions: [],
    });
  });

  it("returns what was granted, per game and with the email normalized", async () => {
    const app = await createTestApp();
    const put = await app.inject({
      method: "PUT",
      url: URL,
      payload: {
        email: " Player@Example.com ",
        permissions: ["startMatch", "modifyMaxLobbySize", "startMatch"],
      },
    });
    expect(put.statusCode).toBe(200);
    expect(put.json().permissions).toEqual(["startMatch", "modifyMaxLobbySize"]);

    const get = await app.inject({ url: URL, query: { email: "player@example.com" } });
    expect(get.json().permissions).toEqual(["startMatch", "modifyMaxLobbySize"]);

    const otherGame = await app.inject({
      url: "/api/v1/games/other-game/permissions",
      query: { email: "player@example.com" },
    });
    expect(otherGame.json().permissions).toEqual([]);
  });

  it("revokes everything when given an empty list", async () => {
    const app = await createTestApp();
    const email = "player@example.com";
    await app.inject({ method: "PUT", url: URL, payload: { email, permissions: ["startMatch"] } });
    await app.inject({ method: "PUT", url: URL, payload: { email, permissions: [] } });

    const get = await app.inject({ url: URL, query: { email } });
    expect(get.json().permissions).toEqual([]);
  });

  it.each([
    ["a missing email", { method: "GET" as const, url: URL }],
    [
      "a malformed permission id",
      {
        method: "PUT" as const,
        url: URL,
        payload: { email: "player@example.com", permissions: ["start-match"] },
      },
    ],
    [
      "an invalid game id",
      { method: "GET" as const, url: "/api/v1/games/Bad_Game/permissions?email=a@b.c" },
    ],
  ])("rejects %s with 400", async (_label, request) => {
    const app = await createTestApp();
    const response = await app.inject(request);

    expect(response.statusCode).toBe(400);
    expect(apiErrorEnvelopeSchema.parse(response.json()).error.code).toBe("VALIDATION_ERROR");
  });
});
