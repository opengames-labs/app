import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { apiErrorEnvelopeSchema } from "@opengames-labs/protocol";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../../app/create-app.ts";
import { loadConfig } from "../../config/index.ts";

describe("frontend static hosting and SPA fallback", () => {
  const apps: Array<Awaited<ReturnType<typeof createApp>>> = [];
  const tempDirs: string[] = [];

  afterEach(async () => {
    while (apps.length > 0) {
      const instance = apps.pop();
      if (instance) {
        await instance.close();
      }
    }

    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) {
        await rm(dir, { recursive: true, force: true });
      }
    }
  });

  async function createSpaTestApp() {
    const baseDir = await mkdtemp(join(tmpdir(), "opengames-frontend-test-"));
    tempDirs.push(baseDir);

    const distDir = join(baseDir, "dist");
    const assetsDir = join(distDir, "assets");
    await mkdir(assetsDir, { recursive: true });

    await writeFile(join(baseDir, "secret.txt"), "top-secret-outside-dist", "utf8");
    await writeFile(join(distDir, "index.html"), "<!doctype html><html><body>SPA</body></html>");
    await writeFile(join(assetsDir, "app-abc123.js"), "console.log('ok');", "utf8");

    const app = await createApp({
      config: {
        ...loadConfig({ NODE_ENV: "test" }),
        webDistDir: distDir,
      },
    });
    apps.push(app);
    return app;
  }

  it("serves index.html for / and deep client-side routes", async () => {
    const app = await createSpaTestApp();

    const rootResponse = await app.inject({ method: "GET", url: "/" });
    expect(rootResponse.statusCode).toBe(200);
    expect(rootResponse.headers["content-type"]).toContain("text/html");
    expect(rootResponse.headers["cache-control"]).toBe("no-cache");
    expect(rootResponse.body).toContain("SPA");

    const deepResponse = await app.inject({ method: "GET", url: "/rooms/lobby/settings" });
    expect(deepResponse.statusCode).toBe(200);
    expect(deepResponse.headers["content-type"]).toContain("text/html");
    expect(deepResponse.headers["cache-control"]).toBe("no-cache");
    expect(deepResponse.body).toContain("SPA");
  });

  it("serves hashed assets under /assets/ with immutable caching", async () => {
    const app = await createSpaTestApp();

    const response = await app.inject({ method: "GET", url: "/assets/app-abc123.js" });
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain("console.log('ok')");
    expect(response.headers["cache-control"]).toBe("public, max-age=31536000, immutable");
  });

  it("returns the canonical JSON 404 for unknown /api routes", async () => {
    const app = await createSpaTestApp();

    const response = await app.inject({ method: "GET", url: "/api/x" });
    expect(response.statusCode).toBe(404);
    const body = apiErrorEnvelopeSchema.parse(response.json());
    expect(body.error.code).toBe("NOT_FOUND");
  });

  it("returns 404 for missing static asset files instead of index.html", async () => {
    const app = await createSpaTestApp();

    const response = await app.inject({ method: "GET", url: "/missing.js" });
    expect(response.statusCode).toBe(404);
    const body = apiErrorEnvelopeSchema.parse(response.json());
    expect(body.error.code).toBe("NOT_FOUND");
  });

  it("rejects path-traversal attempts outside webDistDir", async () => {
    const app = await createSpaTestApp();

    for (const url of ["/../secret.txt", "/%2e%2e/secret.txt", "/assets/../../secret.txt"]) {
      const response = await app.inject({ method: "GET", url });
      expect(response.statusCode).toBeGreaterThanOrEqual(400);
      expect(response.body).not.toContain("top-secret-outside-dist");
    }
  });

  it("throws on startup in production when webDistDir is missing", async () => {
    await expect(
      createApp({
        config: {
          ...loadConfig({ NODE_ENV: "test" }),
          nodeEnv: "production",
          logLevel: "silent",
          webDistDir: "/non-existent-web-dist-for-prod-test",
        },
      }),
    ).rejects.toThrow("Frontend dist bundle not found");
  });
});
