import { existsSync } from "node:fs";
import { extname, join } from "node:path";
import fastifyStatic from "@fastify/static";
import { createErrorEnvelope } from "@opengames-labs/protocol";
import type { FastifyPluginAsync } from "fastify";

export interface FrontendFeatureOptions {
  /** Absolute path to the pre-built React SPA bundle (`apps/web/dist`). */
  webDistDir: string;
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
 * Maps to `app.frontend` in `architecture/ARCHITECTURE.md`.
 *
 * When the build directory does not exist (for example, during backend-only
 * development before running `pnpm build`), the plugin logs and skips mounting
 * static routes cleanly.
 */
export const frontendFeature: FastifyPluginAsync<FrontendFeatureOptions> = async (app, options) => {
  const indexHtmlPath = join(options.webDistDir, "index.html");
  if (!existsSync(indexHtmlPath)) {
    app.log.debug(
      { webDistDir: options.webDistDir },
      "Frontend dist directory not found; skipping static SPA hosting",
    );
    return;
  }

  await app.register(fastifyStatic, {
    root: options.webDistDir,
    prefix: "/",
    wildcard: false,
  });

  app.get("/*", { schema: { hide: true } }, async (request, reply) => {
    const pathname = request.url.split("?")[0] ?? "/";

    // Never serve index.html for backend route namespaces or missing static files.
    if (isNonSpaPath(pathname) || extname(pathname) !== "") {
      return reply.status(404).send(
        createErrorEnvelope({
          code: "NOT_FOUND",
          message: `Route ${request.method} ${request.url} not found.`,
          requestId: request.id,
        }),
      );
    }

    return reply.sendFile("index.html");
  });
};
