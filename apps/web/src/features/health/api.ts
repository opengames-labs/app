import { type HealthResponse, healthResponseSchema } from "@opengames-labs/protocol";
import { queryOptions } from "@tanstack/react-query";
import { apiClient, toApiError } from "@/shared/api/client";

export const HEALTH_QUERY_KEY = ["health", "status"] as const;

export async function fetchHealthStatus(): Promise<HealthResponse> {
  const { data, error, response } = await apiClient.GET("/healthz");

  if (!response.ok) {
    throw toApiError(error, response);
  }

  return healthResponseSchema.parse(data);
}

export function healthQueryOptions() {
  return queryOptions({
    queryKey: HEALTH_QUERY_KEY,
    queryFn: fetchHealthStatus,
    retry: false,
  });
}
