import { apiErrorEnvelopeSchema } from "@opengames-labs/protocol";
import jpeg from "jpeg-js";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../../app/create-app.ts";
import { loadConfig } from "../../config/index.ts";
import { blobAvatar, normalizeEmail, seedHash } from "./blob-avatar.ts";

const EMAIL = "Player@Example.com";

describe("GET /api/v1/avatars", () => {
  const apps: Array<Awaited<ReturnType<typeof createApp>>> = [];

  afterEach(async () => {
    while (apps.length > 0) {
      await apps.pop()?.close();
    }
  });

  async function get(query: Record<string, string>) {
    const app = await createApp({
      config: { ...loadConfig({ NODE_ENV: "test" }), webDistDir: "/non-existent" },
    });
    apps.push(app);
    return app.inject({ method: "GET", url: "/api/v1/avatars", query });
  }

  it("serves a JPEG of the requested size with CORS headers by default", async () => {
    const response = await get({ email: EMAIL, size: "64" });

    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toBe("image/jpeg");
    expect(response.headers["access-control-allow-origin"]).toBe("*");
    expect(response.headers["cross-origin-resource-policy"]).toBe("cross-origin");

    const decoded = jpeg.decode(response.rawPayload);
    expect(decoded.width).toBe(64);
    expect(decoded.height).toBe(64);
  });

  it("renders the same image for an email and its hash", async () => {
    const hash = seedHash(normalizeEmail(EMAIL));
    const byEmail = await get({ email: EMAIL });
    const byHash = await get({ hash: hash.toUpperCase() });

    expect(byHash.statusCode).toBe(200);
    expect(byHash.rawPayload.equals(byEmail.rawPayload)).toBe(true);
  });

  it("serves a PNG when asked", async () => {
    const response = await get({ email: EMAIL, format: "png", size: "48" });

    expect(response.headers["content-type"]).toBe("image/png");
    const png = response.rawPayload;
    expect(png.subarray(0, 8)).toEqual(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );
    expect(png.readUInt32BE(16)).toBe(48); // IHDR width
    expect(png.readUInt32BE(20)).toBe(48); // IHDR height
  });

  it("serves the exact SVG the web app draws", async () => {
    const response = await get({ email: EMAIL, format: "svg", size: "96", variant: "squircle" });

    expect(response.headers["content-type"]).toBe("image/svg+xml");
    expect(response.body).toBe(blobAvatar(EMAIL, { size: 96, variant: "squircle" }));
  });

  it.each([
    ["neither email nor hash", {}],
    ["both email and hash", { email: EMAIL, hash: "a".repeat(64) }],
    ["a malformed hash", { hash: "not-a-hash" }],
    ["an oversized image", { email: EMAIL, size: "4096" }],
  ])("rejects %s with 400", async (_label, query) => {
    const response = await get(query);

    expect(response.statusCode).toBe(400);
    expect(apiErrorEnvelopeSchema.parse(response.json()).error.code).toBe("VALIDATION_ERROR");
  });
});
