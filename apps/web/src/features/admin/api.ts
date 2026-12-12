import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { listAccounts, type Role, setAccountRole } from "@/features/auth";

// TODO: Swap for `apiClient` calls once the server exposes the accounts endpoints.

export const ACCOUNTS_QUERY_KEY = ["admin", "accounts"] as const;

export function accountsQueryOptions() {
  return queryOptions({
    queryKey: ACCOUNTS_QUERY_KEY,
    queryFn: async () => listAccounts(),
  });
}

export function useAccounts() {
  return useQuery(accountsQueryOptions());
}

export function useSetAccountRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ email, role }: { email: string; role: Role }) =>
      setAccountRole(email, role),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ACCOUNTS_QUERY_KEY }),
  });
}
