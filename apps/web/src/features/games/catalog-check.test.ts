import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CatalogCheckError,
  checkCatalog,
  latestRelease,
  normalizeCatalogUrl,
} from "./catalog-check";

const CATALOG_URL = "https://raw.githubusercontent.com/owner/game/main/catalog.json";

const release = (version: string) => ({
  version,
  sdkApiMajor: 1,
  url: `https://example.com/game-${version}.tgz`,
  sha256: "b".repeat(64),
  sizeBytes: 2048,
});

const VALID_CATALOG = {
  schemaVersion: 1,
  games: [{ id: "game", name: "Game", versions: [release("1.0.0")] }],
};

function respondWith(body: string, init: ResponseInit = {}) {
  return vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(body, init));
}

async function checkError(input: string): Promise<CatalogCheckError> {
  const error = await checkCatalog(input).catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(CatalogCheckError);
  return error as CatalogCheckError;
}

describe("normalizeCatalogUrl", () => {
  it("keeps https links and rewrites GitHub file pages to the raw file", () => {
    expect(normalizeCatalogUrl(` ${CATALOG_URL} `)).toBe(CATALOG_URL);
    expect(normalizeCatalogUrl("https://github.com/owner/game/blob/main/catalog.json")).toBe(
      CATALOG_URL,
    );
  });

  it.each([
    "catalog.json",
    "http://example.com/catalog.json",
    "https://user:token@example.com/catalog.json",
  ])("rejects %s", (input) => {
    expect(normalizeCatalogUrl(input)).toBeNull();
  });
});

describe("checkCatalog", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns the parsed catalog when it matches the schema", async () => {
    const fetchSpy = respondWith(JSON.stringify(VALID_CATALOG));

    await expect(checkCatalog(CATALOG_URL)).resolves.toEqual({
      url: CATALOG_URL,
      label: "raw.githubusercontent.com/owner/game/main/catalog.json",
      catalog: VALID_CATALOG,
    });
    expect(fetchSpy).toHaveBeenCalledWith(CATALOG_URL, expect.anything());
  });

  it("lists every schema problem with its location", async () => {
    respondWith(
      JSON.stringify({
        schemaVersion: 1,
        games: [{ id: "Bad Id", name: "Game", versions: [{ ...release("1.0"), sha256: "x" }] }],
      }),
    );

    const error = await checkError(CATALOG_URL);
    expect(error.code).toBe("INVALID_SCHEMA");
    expect(error.issues.map((issue) => issue.path)).toEqual([
      "games[0].id",
      "games[0].versions[0].version",
      "games[0].versions[0].sha256",
    ]);
  });

  it("reports links that aren't https, fail, or don't return JSON", async () => {
    expect((await checkError("ftp://example.com/catalog.json")).code).toBe("INVALID_URL");

    respondWith("missing", { status: 404 });
    const notFound = await checkError(CATALOG_URL);
    expect(notFound).toMatchObject({ code: "HTTP_ERROR", status: 404 });

    respondWith("<html></html>");
    expect((await checkError(CATALOG_URL)).code).toBe("NOT_JSON");

    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));
    expect((await checkError(CATALOG_URL)).code).toBe("UNREACHABLE");
  });
});

describe("latestRelease", () => {
  it("prefers the newest stable release over newer pre-releases", () => {
    const game = {
      id: "game",
      name: "Game",
      versions: [release("1.2.0"), release("1.10.0"), release("2.0.0-rc.1")],
    };
    expect(latestRelease(game)?.version).toBe("1.10.0");
  });

  it("falls back to a pre-release and to nothing", () => {
    expect(
      latestRelease({ id: "game", name: "Game", versions: [release("1.0.0-beta.1")] })?.version,
    ).toBe("1.0.0-beta.1");
    expect(latestRelease({ id: "game", name: "Game", versions: [] })).toBeUndefined();
  });
});
