import { type HealthResponse, healthResponseSchema } from "@opengames-labs/protocol";
import { queryOptions } from "@tanstack/react-query";
import { apiClient, toApiError } from "@/shared/api/client";

export const HEALTH_QUERY_KEY = ["health", "status"] as const;
export const HEALTH_REFETCH_INTERVAL_MS = 30_000;

export interface HealthStatus extends HealthResponse {
  /** Round-trip time of the `/healthz` request, rounded to whole milliseconds. */
  latencyMs: number;
}

export async function fetchHealthStatus(): Promise<HealthStatus> {
  const startedAt = performance.now();
  const { data, error, response } = await apiClient.GET("/healthz");
  const latencyMs = Math.round(performance.now() - startedAt);

  if (!response.ok) {
    throw toApiError(error, response);
  }

  return { ...healthResponseSchema.parse(data), latencyMs };
}

export function healthQueryOptions() {
  return queryOptions({
    queryKey: HEALTH_QUERY_KEY,
    queryFn: fetchHealthStatus,
    retry: false,
    staleTime: 0,
    refetchInterval: HEALTH_REFETCH_INTERVAL_MS,
  });
}
