import { apiErrorEnvelopeSchema, OpenGamesError } from "@opengames-labs/protocol";
import createClient from "openapi-fetch";
import type { paths } from "./schema.gen";

/**
 * Shared typed `openapi-fetch` transport targeting the same-origin platform API.
 * Types are generated from Fastify + Zod via `pnpm run openapi:generate`.
 * Feature-specific requests and TanStack Query options belong inside each
 * feature (`src/features/<feature>/api.ts`).
 */
export const apiClient = createClient<paths>({
  baseUrl: typeof window !== "undefined" ? window.location.origin : "",
  credentials: "same-origin",
  // Delegate dynamically so test spies on `globalThis.fetch` intercept requests.
  fetch: (request: Request) => globalThis.fetch(request),
});

/**
 * Converts a failed `openapi-fetch` response payload into a canonical `OpenGamesError`.
 */
export function toApiError(payload: unknown, response: Response): OpenGamesError {
  const parsed = apiErrorEnvelopeSchema.safeParse(payload);
  if (parsed.success) {
    return OpenGamesError.fromEnvelope(parsed.data, response.status);
  }

  return new OpenGamesError(
    response.status === 503 ? "SERVICE_UNAVAILABLE" : "INTERNAL_ERROR",
    `Request failed with status ${response.status}.`,
    { statusCode: response.status },
  );
}
