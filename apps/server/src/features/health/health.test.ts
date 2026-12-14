import { healthResponseSchema, readinessResponseSchema } from "@opengames-labs/protocol";
import Fastify, { type FastifyInstance } from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../../app/create-app.ts";
import { loadConfig } from "../../config/index.ts";
import { healthFeature } from "./index.ts";

describe("health feature", () => {
  const apps: FastifyInstance[] = [];

  afterEach(async () => {
    while (apps.length > 0) {
      const instance = apps.pop();
      if (instance) {
        await instance.close();
      }
    }
  });

  it("serves GET /healthz and GET /readyz with 200 ok through createApp", async () => {
    const app = await createApp({
      config: {
        ...loadConfig({ NODE_ENV: "test" }),
        webDistDir: "/non-existent",
      },
    });
    apps.push(app);

    const healthResponse = await app.inject({ method: "GET", url: "/healthz" });
    expect(healthResponse.statusCode).toBe(200);
    expect(healthResponseSchema.parse(healthResponse.json())).toEqual({ status: "ok" });

    const readyResponse = await app.inject({ method: "GET", url: "/readyz" });
    expect(readyResponse.statusCode).toBe(200);
    expect(readinessResponseSchema.parse(readyResponse.json())).toEqual({ status: "ok" });
  });

  it("serves GET /readyz with 200 when ready and 503 when a dependency is unavailable", async () => {
    let postgresReady = true;
    const app = Fastify({ logger: false });
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(healthFeature, {
      checkReadiness: async () => ({
        ready: postgresReady,
        checks: { postgres: postgresReady ? "ok" : "unavailable" },
      }),
    });
    apps.push(app);

    const readyResponse = await app.inject({ method: "GET", url: "/readyz" });
    expect(readyResponse.statusCode).toBe(200);
    expect(readinessResponseSchema.parse(readyResponse.json())).toEqual({
      status: "ok",
      checks: { postgres: "ok" },
    });

    postgresReady = false;
    const degradedResponse = await app.inject({ method: "GET", url: "/readyz" });
    expect(degradedResponse.statusCode).toBe(503);
    expect(readinessResponseSchema.parse(degradedResponse.json())).toEqual({
      status: "not_ready",
      checks: { postgres: "unavailable" },
    });
  });
});
