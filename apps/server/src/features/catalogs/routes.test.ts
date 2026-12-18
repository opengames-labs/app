import { Readable } from "node:stream";
import { apiErrorEnvelopeSchema, type Catalog } from "@opengames-labs/protocol";
import Fastify, { type FastifyInstance } from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerErrorHandlers } from "../../app/error-handler.ts";
import type { Database } from "../../shared/db/client.ts";
import type { HttpRequestFn } from "../../shared/http/safe-https-fetch.ts";
import { type AuthInstance, createAuthGuards } from "../auth/index.ts";
import { catalogsFeature } from "./index.ts";

const APP_ORIGIN = "https://opengames.example.com";
const COOKIE = "better-auth.session_token=test-session";
const CATALOG_ID = "0194f2d8-0000-7000-8000-000000000010";
const NOW = new Date("2026-12-17T12:00:00.000Z");

const SAMPLE_CATALOG: Catalog = {
  catalogVersion: 1,
  name: "Community Catalog",
  games: [
    {
      id: "grid-duel",
      name: "Grid Duel",
      description: "Two players take turns placing marks on a grid.",
      releases: [
        {
          version: "1.2.0",
          package: {
            url: "https://example.com/grid-duel.tgz",
            sha256: "a".repeat(64),
            sizeBytes: 1024,
          },
        },
      ],
    },
  ],
};

const httpMock: HttpRequestFn = async () => ({
  statusCode: 200,
  headers: { etag: '"etag-1"' },
  body: Readable.from([Buffer.from(JSON.stringify(SAMPLE_CATALOG))]),
});

const errorCode = (response: { json(): unknown }) =>
  apiErrorEnvelopeSchema.parse(response.json()).error.code;

function createAuthMock(role?: "player" | "admin"): AuthInstance {
  const session = role
    ? {
        user: {
          id: "0194f2d8-0000-7000-8000-000000000099",
          email: `${role}@example.com`,
          name: role,
          role,
        },
      }
    : null;

  return { api: { getSession: vi.fn(async () => session) } } as unknown as AuthInstance;
}

function createMockDb(): Database {
  const base = {
    id: CATALOG_ID,
    name: "Community Catalog",
    url: "https://catalog.example.com/catalog.json",
    isOfficial: false,
    createdAt: NOW,
  };
  const summaryRow = { ...base, lastSyncedAt: null, lastSyncedEtag: null, gameCount: 0 };
  const syncedRow = {
    ...base,
    lastSyncedAt: NOW,
    lastSyncedEtag: '"etag-1"',
    syncedCatalogJson: SAMPLE_CATALOG,
  };

  const chain = { from: vi.fn(), where: vi.fn(), orderBy: vi.fn(), limit: vi.fn() };
  chain.from.mockReturnValue(chain);
  chain.where.mockReturnValue(chain);
  chain.orderBy.mockReturnValue({ limit: () => ({ offset: async () => [summaryRow] }) });
  chain.limit.mockResolvedValue([syncedRow]);

  const returning = (rows: unknown[]) => ({ returning: vi.fn().mockResolvedValue(rows) });

  return {
    $count: async () => 1,
    select: vi.fn(() => chain),
    insert: vi.fn(() => ({ values: vi.fn(() => returning([summaryRow])) })),
    update: vi.fn(() => ({
      set: vi.fn(() => ({
        where: vi.fn(() => Object.assign(Promise.resolve(), returning([syncedRow]))),
      })),
    })),
  } as unknown as Database;
}

describe("catalogsFeature routes and RBAC", () => {
  const apps: FastifyInstance[] = [];

  afterEach(async () => {
    while (apps.length > 0) {
      await apps.pop()?.close();
    }
  });

  async function buildTestApp(role?: "player" | "admin", options?: { db?: Database }) {
    const app = Fastify({ logger: false });
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    app.decorate("authGuards", createAuthGuards(createAuthMock(role), APP_ORIGIN));
    registerErrorHandlers(app);

    await app.register(catalogsFeature, {
      db: options && "db" in options ? options.db : createMockDb(),
      fetchTimeoutMs: 5_000,
      maxBytes: 1_048_576,
      maxRedirects: 3,
      dnsLookup: async () => [{ address: "93.184.216.34", family: 4 }],
      httpRequest: httpMock,
    });

    apps.push(app);
    return app;
  }

  const adminRoutes = [
    { method: "GET" as const, url: "/api/v1/admin/catalogs" },
    {
      method: "POST" as const,
      url: "/api/v1/admin/catalogs",
      payload: { name: "Test", url: "https://catalog.example.com/catalog.json" },
    },
    { method: "DELETE" as const, url: `/api/v1/admin/catalogs/${CATALOG_ID}` },
    { method: "POST" as const, url: `/api/v1/admin/catalogs/${CATALOG_ID}/sync` },
    { method: "GET" as const, url: `/api/v1/admin/catalogs/${CATALOG_ID}/games` },
  ];

  it.each([
    [undefined, 401, "UNAUTHORIZED"],
    ["player" as const, 403, "INSUFFICIENT_ROLE"],
  ])("rejects role %s across all admin endpoints with %i %s", async (role, status, code) => {
    const app = await buildTestApp(role);

    for (const route of adminRoutes) {
      const response = await app.inject(route);
      expect(response.statusCode).toBe(status);
      expect(errorCode(response)).toBe(code);
    }
  });

  const sameOriginReferer = `${APP_ORIGIN}/admin/catalogs`;

  it.each<[string, Record<string, string | string[]>, number]>([
    ["cross-origin Origin", { origin: "https://games.opengames.example.com" }, 403],
    ["same-site Sec-Fetch-Site", { "sec-fetch-site": "same-site" }, 403],
    [
      "same-origin Origin and Sec-Fetch-Site",
      { origin: APP_ORIGIN, "sec-fetch-site": "same-origin" },
      200,
    ],
    ["null Origin with cookie", { cookie: COOKIE, origin: "null" }, 403],
    ["missing Referer with cookie", { cookie: COOKIE }, 403],
    [
      "cross-origin Referer with cookie",
      { cookie: COOKIE, referer: "https://evil.example.com/admin" },
      403,
    ],
    ["same-origin Referer with cookie", { cookie: COOKIE, referer: sameOriginReferer }, 200],
    [
      "duplicate Origin array",
      { cookie: COOKIE, referer: sameOriginReferer, Origin: [APP_ORIGIN, APP_ORIGIN] },
      403,
    ],
  ])("enforces CSRF policy for %s", async (_, headers, status) => {
    const app = await buildTestApp("admin");
    const response = await app.inject({
      method: "POST",
      url: `/api/v1/admin/catalogs/${CATALOG_ID}/sync`,
      headers,
    });

    expect(response.statusCode).toBe(status);
    if (status === 403) {
      expect(errorCode(response)).toBe("FORBIDDEN");
    } else {
      expect(response.json()).toMatchObject({
        notModified: false,
        catalog: { id: CATALOG_ID, gameCount: 1 },
      });
    }
  });

  it("handles admin CRUD, sync, game search, Fastify validation, and 503 without DB", async () => {
    const app = await buildTestApp("admin");

    const list = await app.inject({ method: "GET", url: "/api/v1/admin/catalogs" });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toMatchObject({
      pagination: { total: 1 },
      catalogs: [{ id: CATALOG_ID, gameCount: 0 }],
    });

    const badUrl = await app.inject({
      method: "POST",
      url: "/api/v1/admin/catalogs",
      payload: { name: "HTTP", url: "http://catalog.example.com/catalog.json" },
    });
    expect(badUrl.statusCode).toBe(400);
    expect(errorCode(badUrl)).toBe("VALIDATION_ERROR");

    const nullName = await app.inject({
      method: "POST",
      url: "/api/v1/admin/catalogs",
      payload: { name: "Bad\u0000Name", url: "https://catalog.example.com/catalog.json" },
    });
    expect(nullName.statusCode).toBe(400);
    expect(errorCode(nullName)).toBe("VALIDATION_ERROR");

    const ssrf = await app.inject({
      method: "POST",
      url: "/api/v1/admin/catalogs",
      payload: { name: "Loopback", url: "https://127.0.0.1/catalog.json" },
    });
    expect(ssrf.statusCode).toBe(403);
    expect(errorCode(ssrf)).toBe("FORBIDDEN");

    const created = await app.inject({
      method: "POST",
      url: "/api/v1/admin/catalogs",
      payload: { name: "Community Catalog", url: "https://catalog.example.com/catalog.json" },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json().catalog.id).toBe(CATALOG_ID);

    const gamesUrl = `/api/v1/admin/catalogs/${CATALOG_ID}/games`;
    const allGames = await app.inject({ method: "GET", url: gamesUrl });
    expect(allGames.json()).toMatchObject({
      pagination: { total: 1 },
      catalogId: CATALOG_ID,
      games: SAMPLE_CATALOG.games,
    });

    const pagedGames = await app.inject({
      method: "GET",
      url: `${gamesUrl}?search=GRID-DUEL&page=2&pageSize=1`,
    });
    expect(pagedGames.json()).toMatchObject({
      pagination: { page: 2, pageSize: 1, total: 1 },
      games: [],
    });

    const wildcardGames = await app.inject({ method: "GET", url: `${gamesUrl}?search=%25` });
    expect(wildcardGames.json()).toMatchObject({ pagination: { total: 0 }, games: [] });

    const deleted = await app.inject({
      method: "DELETE",
      url: `/api/v1/admin/catalogs/${CATALOG_ID}`,
    });
    expect(deleted.statusCode).toBe(204);
    expect(deleted.body).toBe("");

    const noDbApp = await buildTestApp("admin", { db: undefined });
    const unavailable = await noDbApp.inject({ method: "GET", url: "/api/v1/admin/catalogs" });
    expect(unavailable.statusCode).toBe(503);
    expect(errorCode(unavailable)).toBe("SERVICE_UNAVAILABLE");
  });
});
