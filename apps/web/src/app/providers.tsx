import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { i18n } from "@/shared/i18n";
import { ThemeProvider } from "@/shared/theme";

export interface AppProvidersProps {
  children: ReactNode;
  queryClient: QueryClient;
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        retry: 1,
      },
    },
  });
}

export function AppProviders({ children, queryClient }: AppProvidersProps) {
  return (
    <ThemeProvider defaultTheme="system" storageKey="opengames-theme">
      <I18nextProvider i18n={i18n}>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </I18nextProvider>
    </ThemeProvider>
  );
}
