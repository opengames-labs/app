import { apiErrorEnvelopeSchema, OpenGamesError } from "@opengames-labs/protocol";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { loadConfig } from "../config/index.ts";
import { createApp } from "./create-app.ts";

describe("createApp error handling", () => {
  const apps: Array<Awaited<ReturnType<typeof createApp>>> = [];

  afterEach(async () => {
    vi.unstubAllEnvs();
    while (apps.length > 0) {
      const instance = apps.pop();
      if (instance) {
        await instance.close();
      }
    }
  });

  async function createTestApp() {
    const app = await createApp({
      config: {
        ...loadConfig({ NODE_ENV: "test" }),
        webDistDir: "/non-existent-web-dist-for-test",
      },
    });
    apps.push(app);
    return app;
  }

  it("ignores ambient process.env when an explicit config is provided", async () => {
    vi.stubEnv("DATABASE_URL", "postgresql://opengames:opengames@127.0.0.1:1/opengames");
    vi.stubEnv("AUTO_MIGRATE", "true");
    vi.stubEnv("S3_ENDPOINT", "http://127.0.0.1:1");

    const app = await createTestApp();
    const response = await app.inject({ method: "GET", url: "/readyz" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "ok" });
  });

  it("returns the canonical 404 error envelope for unknown routes", async () => {
    const app = await createTestApp();
    const response = await app.inject({ method: "GET", url: "/api/v1/does-not-exist" });

    expect(response.statusCode).toBe(404);
    const body = apiErrorEnvelopeSchema.parse(response.json());
    expect(body.error.code).toBe("NOT_FOUND");
    expect(body.error.requestId).toMatch(/^req_/);
  });

  it("maps OpenGamesError instances into the canonical error envelope", async () => {
    const app = await createTestApp();
    app.get("/test/conflict", async () => {
      throw new OpenGamesError(
        "CONFLICT_REVISION_MISMATCH",
        "Expected revision 1 does not match current revision 2.",
        { details: { expectedRevision: 1, currentRevision: 2 } },
      );
    });

    const response = await app.inject({ method: "GET", url: "/test/conflict" });

    expect(response.statusCode).toBe(409);
    const body = apiErrorEnvelopeSchema.parse(response.json());
    expect(body.error.code).toBe("CONFLICT_REVISION_MISMATCH");
    expect(body.error.details).toEqual({ expectedRevision: 1, currentRevision: 2 });
  });

  it("maps Zod schema validation failures to 400 VALIDATION_ERROR", async () => {
    const app = await createTestApp();
    app.withTypeProvider<ZodTypeProvider>().post(
      "/test/validate",
      {
        schema: {
          body: z.object({ name: z.string().min(3) }),
        },
      },
      async () => ({ ok: true }),
    );

    const response = await app.inject({
      method: "POST",
      url: "/test/validate",
      payload: { name: "a" },
    });

    expect(response.statusCode).toBe(400);
    const body = apiErrorEnvelopeSchema.parse(response.json());
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(Array.isArray(body.error.details?.issues)).toBe(true);
  });

  it("masks unexpected 500 error details so secrets and stack traces never leak", async () => {
    const app = await createTestApp();
    app.get("/test/boom", async () => {
      throw new Error("secret_db_password_leak");
    });

    const response = await app.inject({ method: "GET", url: "/test/boom" });

    expect(response.statusCode).toBe(500);
    const body = apiErrorEnvelopeSchema.parse(response.json());
    expect(body.error.code).toBe("INTERNAL_ERROR");
    expect(body.error.message).not.toContain("secret_db_password_leak");
    expect(body.error.details).toBeUndefined();
  });

  it("maps 415 unsupported media type to UNSUPPORTED_MEDIA_TYPE instead of INTERNAL_ERROR", async () => {
    const app = await createTestApp();
    app.post("/test/json", async () => ({ ok: true }));

    const response = await app.inject({
      method: "POST",
      url: "/test/json",
      headers: { "content-type": "application/xml" },
      payload: "<root />",
    });

    expect(response.statusCode).toBe(415);
    const body = apiErrorEnvelopeSchema.parse(response.json());
    expect(body.error.code).toBe("UNSUPPORTED_MEDIA_TYPE");
  });

  it("maps malformed JSON request bodies to 400 BAD_REQUEST", async () => {
    const app = await createTestApp();
    app.post("/test/json", async () => ({ ok: true }));

    const response = await app.inject({
      method: "POST",
      url: "/test/json",
      headers: { "content-type": "application/json" },
      payload: "{invalid json",
    });

    expect(response.statusCode).toBe(400);
    const body = apiErrorEnvelopeSchema.parse(response.json());
    expect(body.error.code).toBe("BAD_REQUEST");
  });

  it("maps unmapped 4xx statuses to BAD_REQUEST instead of INTERNAL_ERROR", async () => {
    const app = await createTestApp();
    app.get("/test/unmapped-4xx", async () => {
      const error = Object.assign(new Error("Precondition required."), { statusCode: 428 });
      throw error;
    });

    const response = await app.inject({ method: "GET", url: "/test/unmapped-4xx" });

    expect(response.statusCode).toBe(428);
    const body = apiErrorEnvelopeSchema.parse(response.json());
    expect(body.error.code).toBe("BAD_REQUEST");
  });
});
