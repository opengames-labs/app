import type { QueryClient } from "@tanstack/react-query";
import {
  createRootRouteWithContext,
  type ErrorComponentProps,
  Outlet,
  useRouter,
} from "@tanstack/react-router";
import { Navbar } from "@/app/navbar";
import { ErrorPage } from "@/features/error";
import { NotFoundPage } from "@/features/not-found";

export interface RouterContext {
  queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
  notFoundComponent: NotFoundPage,
  errorComponent: RootErrorComponent,
});

function RootLayout() {
  return (
    <div className="flex min-h-svh flex-col bg-background text-foreground">
      <Navbar />
      <Outlet />
    </div>
  );
}

function RootErrorComponent({ error, reset }: ErrorComponentProps) {
  const router = useRouter();

  function handleReset() {
    reset();
    void router.invalidate();
  }

  return (
    <div className="flex min-h-svh flex-col bg-background text-foreground">
      <Navbar />
      <ErrorPage error={error} reset={handleReset} />
    </div>
  );
}
