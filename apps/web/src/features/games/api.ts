import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { checkCatalog } from "./catalog-check";
import {
  dismissInstallJob,
  fetchGamesOverview,
  type GamesOverview,
  requestInstall,
  retryInstallJob,
  uninstallGame,
} from "./mock-games-api";

export const GAMES_QUERY_KEY = ["games", "overview"] as const;
const JOB_POLL_INTERVAL_MS = 500;

function hasRunningJobs(data: GamesOverview | undefined): boolean {
  return data?.jobs.some((job) => job.state !== "failed") ?? false;
}

export function gamesQueryOptions() {
  return queryOptions({
    queryKey: GAMES_QUERY_KEY,
    queryFn: fetchGamesOverview,
    // Poll only while an install job is moving, like watching a BullMQ job's progress.
    refetchInterval: (query) => (hasRunningJobs(query.state.data) ? JOB_POLL_INTERVAL_MS : false),
  });
}

export function useGames() {
  return useQuery(gamesQueryOptions());
}

function useGamesMutation<TVariables>(mutationFn: (variables: TVariables) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSettled: () => queryClient.invalidateQueries({ queryKey: GAMES_QUERY_KEY }),
  });
}

export function useInstallGame() {
  return useGamesMutation(requestInstall);
}

export function useUninstallGame() {
  return useGamesMutation(uninstallGame);
}

export function useRetryInstall() {
  return useGamesMutation(retryInstallJob);
}

export function useDismissInstall() {
  return useGamesMutation(dismissInstallJob);
}

/** Fetches a catalog link and validates it; nothing is installed. */
export function useCheckCatalog() {
  return useMutation({ mutationFn: (url: string) => checkCatalog(url) });
}
