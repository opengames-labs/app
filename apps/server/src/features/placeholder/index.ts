import type { FastifyPluginAsync } from "fastify";

/**
 * Placeholder feature showing how domain modules plug into `createApp`.
 *
 * Each feature under `src/features/<name>/` owns one vertical slice of the
 * modular monolith (routes, schemas, services, repositories, and co-located
 * `*.test.ts` files) and exposes only its Fastify plugin from `index.ts`.
 * Features should receive shared dependencies via plugin options rather than
 * importing internals from sibling features.
 *
 * TODO: Replace or remove this folder once the first domain features (`data`, `auth`,
 * `plugins`, `jobs`, `proxy`, `community`, `assets`) are added.
 */
export const placeholderFeature: FastifyPluginAsync = async () => {
  // Register feature-scoped routes and hooks here via `app.withTypeProvider<ZodTypeProvider>()`.
};
