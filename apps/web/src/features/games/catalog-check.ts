import {
  type Catalog,
  type CatalogGame,
  type CatalogVersion,
  catalogSchema,
  compareCatalogVersions,
  SDK_API_MAJOR,
} from "@opengames-labs/protocol";

// TODO: The browser fetches and validates the catalog for now, which only works for hosts that
// allow cross-origin reads (raw.githubusercontent.com does). Move the check behind a server
// endpoint once the games API exists; the server validates again before installing anyway.

export type CatalogCheckErrorCode =
  | "INVALID_URL"
  | "UNREACHABLE"
  | "HTTP_ERROR"
  | "NOT_JSON"
  | "INVALID_SCHEMA";

export interface CatalogIssue {
  /** Where in the document, e.g. `games[0].versions[1].sha256`. Empty for the document itself. */
  path: string;
  message: string;
}

export class CatalogCheckError extends Error {
  readonly code: CatalogCheckErrorCode;
  readonly status: number | undefined;
  readonly issues: readonly CatalogIssue[];

  constructor(
    code: CatalogCheckErrorCode,
    details: { status?: number; issues?: readonly CatalogIssue[] } = {},
  ) {
    super(`Catalog check failed: ${code}`);
    this.name = "CatalogCheckError";
    this.code = code;
    this.status = details.status;
    this.issues = details.issues ?? [];
  }
}

export interface CheckedCatalog {
  /** The URL that was fetched. */
  url: string;
  /** Short form of `url` for display. */
  label: string;
  catalog: Catalog;
}

/** `https://example.com/a/` → `example.com/a` */
export function linkLabel(url: string): string {
  return url.replace(/^https:\/\//, "").replace(/\/$/, "");
}

/**
 * Accepts https:// links without credentials. GitHub file pages (`github.com/…/blob/…`) render
 * HTML, so they are rewritten to the raw file on raw.githubusercontent.com.
 */
export function normalizeCatalogUrl(input: string): string | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password) return null;

  const blob = /^\/([^/]+)\/([^/]+)\/blob\/(.+)$/.exec(url.pathname);
  if (url.hostname === "github.com" && blob) {
    const [, owner, repo, rest] = blob;
    return `https://raw.githubusercontent.com/${owner}/${repo}/${rest}`;
  }
  return url.href;
}

function formatPath(path: readonly PropertyKey[]): string {
  return path
    .map((key, index) =>
      typeof key === "number" ? `[${key}]` : `${index === 0 ? "" : "."}${String(key)}`,
    )
    .join("");
}

/** Fetches the catalog at `input` and validates it against the OpenGames catalog schema. */
export async function checkCatalog(input: string, signal?: AbortSignal): Promise<CheckedCatalog> {
  const url = normalizeCatalogUrl(input);
  if (!url) throw new CatalogCheckError("INVALID_URL");

  let response: Response;
  try {
    response = await globalThis.fetch(url, {
      headers: { Accept: "application/json" },
      credentials: "omit",
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new CatalogCheckError("UNREACHABLE");
  }
  if (!response.ok) throw new CatalogCheckError("HTTP_ERROR", { status: response.status });

  let json: unknown;
  try {
    json = await response.json();
  } catch {
    throw new CatalogCheckError("NOT_JSON");
  }

  const result = catalogSchema.safeParse(json);
  if (!result.success) {
    throw new CatalogCheckError("INVALID_SCHEMA", {
      issues: result.error.issues.map((issue) => ({
        path: formatPath(issue.path),
        message: issue.message,
      })),
    });
  }
  return { url, label: linkLabel(url), catalog: result.data };
}

/** The newest stable release, or the newest pre-release when there is no stable one. */
export function latestRelease(game: CatalogGame): CatalogVersion | undefined {
  const newestFirst = [...game.versions].sort((a, b) =>
    compareCatalogVersions(b.version, a.version),
  );
  return newestFirst.find((entry) => !entry.version.includes("-")) ?? newestFirst[0];
}

/** Whether this instance can run a release built against `release.sdkApiMajor`. */
export function isCompatible(release: CatalogVersion): boolean {
  return release.sdkApiMajor === SDK_API_MAJOR;
}
