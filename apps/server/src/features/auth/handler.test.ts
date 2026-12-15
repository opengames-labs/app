import Fastify, { type FastifyInstance } from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type AuthInstance, authFeature } from "./index.ts";

describe("authFeature request forwarding", () => {
  const apps: FastifyInstance[] = [];

  afterEach(async () => {
    while (apps.length > 0) {
      const instance = apps.pop();
      if (instance) {
        await instance.close();
      }
    }
  });

  async function createAuthTestApp(handler: (request: Request) => Promise<Response>) {
    const app = Fastify({ logger: false });
    const mockAuth = { handler } as unknown as AuthInstance;
    await app.register(authFeature, {
      auth: mockAuth,
      appOrigin: "http://localhost:5173",
    });
    app.post("/api/v1/echo", async (request) => ({ received: request.body }));
    apps.push(app);
    return app;
  }

  it("forwards POST /api/auth/sign-out with application/json and empty body", async () => {
    const captured: { method?: string; hasBody?: boolean; contentType?: string | null } = {};
    const handler = vi.fn(async (request: Request) => {
      captured.method = request.method;
      captured.hasBody = request.body !== null;
      captured.contentType = request.headers.get("content-type");
      return Response.json({ success: true });
    });

    const app = await createAuthTestApp(handler);
    const response = await app.inject({
      method: "POST",
      url: "/api/auth/sign-out",
      headers: { "content-type": "application/json" },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ success: true });
    expect(handler).toHaveBeenCalledOnce();
    expect(captured).toEqual({
      method: "POST",
      hasBody: false,
      contentType: "application/json",
    });
  });

  it("forwards form-urlencoded auth requests without 415 errors", async () => {
    let forwardedBody = "";
    const handler = vi.fn(async (request: Request) => {
      forwardedBody = await request.text();
      return new Response(null, { status: 204 });
    });

    const app = await createAuthTestApp(handler);
    const response = await app.inject({
      method: "POST",
      url: "/api/auth/callback/oidc",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      payload: "code=abc&state=xyz",
    });

    expect(response.statusCode).toBe(204);
    expect(forwardedBody).toBe("code=abc&state=xyz");
  });

  it("keeps JSON parsing intact for sibling routes outside authFeature", async () => {
    const app = await createAuthTestApp(async () => Response.json({ ok: true }));
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/echo",
      payload: { hello: "world" },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ received: { hello: "world" } });
  });
});
