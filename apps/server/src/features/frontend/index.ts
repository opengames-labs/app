import { existsSync } from "node:fs";
import { extname, join, sep } from "node:path";
import fastifyStatic from "@fastify/static";
import type { FastifyPluginAsync } from "fastify";
import type { AppConfig } from "../../config/index.ts";

export interface FrontendFeatureOptions {
  /** Absolute path to the pre-built React SPA bundle (`apps/web/dist`). */
  webDistDir: string;
  /** Runtime environment; missing bundles throw in `production` and warn otherwise. */
  nodeEnv?: AppConfig["nodeEnv"];
}

/**
 * Backend route prefixes that must never fall back to the React SPA `index.html`.
 */
const NON_SPA_PREFIXES = ["/api", "/internal", "/ws", "/socket.io"];

function isNonSpaPath(pathname: string): boolean {
  return NON_SPA_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/**
 * Serves the pre-built React platform shell SPA from `apps/web/dist`.
 *
 * When the build directory does not exist, startup fails fast in `production`
 * (preventing a broken container from passing health checks) and skips static
 * hosting cleanly in `development`/`test`.
 */
export const frontendFeature: FastifyPluginAsync<FrontendFeatureOptions> = async (app, options) => {
  const indexHtmlPath = join(options.webDistDir, "index.html");
  if (!existsSync(indexHtmlPath)) {
    if (options.nodeEnv === "production") {
      throw new Error(
        `Frontend dist bundle not found at "${indexHtmlPath}". Build apps/web or configure WEB_DIST_DIR.`,
      );
    }
    app.log.warn(
      { webDistDir: options.webDistDir },
      "Frontend dist directory not found; skipping static SPA hosting",
    );
    return;
  }

  const assetsDirPrefix = `${join(options.webDistDir, "assets")}${sep}`;

  await app.register(fastifyStatic, {
    root: options.webDistDir,
    prefix: "/",
    wildcard: false,
    setHeaders(reply, filePath) {
      if (filePath.startsWith(assetsDirPrefix)) {
        // Vite content-hashes files under `assets/`, so they can be cached immutably.
        reply.header("Cache-Control", "public, max-age=31536000, immutable");
      } else if (filePath === indexHtmlPath) {
        reply.header("Cache-Control", "no-cache");
      }
    },
  });

  app.get("/*", { schema: { hide: true } }, async (request, reply) => {
    const pathname = request.url.split("?")[0] ?? "/";

    // Never serve index.html for backend route namespaces or missing static files.
    // Note: checking `extname(pathname)` means client-side routes containing a dot
    // (for example `/games/foo.bar`) will also 404 rather than falling back to the SPA.
    if (isNonSpaPath(pathname) || extname(pathname) !== "") {
      return reply.callNotFound();
    }

    return reply.sendFile("index.html");
  });
};
