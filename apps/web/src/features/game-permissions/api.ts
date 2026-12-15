import type { GamePermissionId } from "@opengames-labs/protocol";
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient, toApiError } from "@/shared/api/client";
import { normalizeEmail } from "@/shared/lib/blob-avatar";

// The endpoints behind these calls are a server-side mock (in memory, unauthenticated).

export const GAME_PERMISSIONS_QUERY_KEY = ["game-permissions"] as const;

/** Ids from the game's `editablePermissions` that the user has been granted. */
export async function fetchGamePermissions(
  gameId: string,
  email: string,
  signal?: AbortSignal,
): Promise<GamePermissionId[]> {
  const { data, error, response } = await apiClient.GET("/api/v1/games/{gameId}/permissions", {
    params: { path: { gameId }, query: { email } },
    signal,
  });
  if (!data) throw toApiError(error, response);
  return data.permissions;
}

export async function setGamePermissions(
  gameId: string,
  email: string,
  permissions: readonly GamePermissionId[],
): Promise<GamePermissionId[]> {
  const { data, error, response } = await apiClient.PUT("/api/v1/games/{gameId}/permissions", {
    params: { path: { gameId } },
    body: { email, permissions: [...permissions] },
  });
  if (!data) throw toApiError(error, response);
  return data.permissions;
}

export function gamePermissionsQueryOptions(gameId: string, email: string) {
  return queryOptions({
    queryKey: [...GAME_PERMISSIONS_QUERY_KEY, gameId, normalizeEmail(email)],
    queryFn: ({ signal }) => fetchGamePermissions(gameId, email, signal),
  });
}

export function useGamePermissions(gameId: string, email: string) {
  return useQuery(gamePermissionsQueryOptions(gameId, email));
}

export function useSetGamePermissions() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      gameId,
      email,
      permissions,
    }: {
      gameId: string;
      email: string;
      permissions: readonly GamePermissionId[];
    }) => setGamePermissions(gameId, email, permissions),
    onSuccess: (permissions, { gameId, email }) => {
      queryClient.setQueryData(gamePermissionsQueryOptions(gameId, email).queryKey, permissions);
    },
  });
}
