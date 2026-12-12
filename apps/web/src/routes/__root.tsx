import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, Outlet } from "@tanstack/react-router";
import { Navbar } from "@/app/navbar";
import { NotFoundPage } from "@/features/not-found";
import { TooltipProvider } from "@/shared/ui/tooltip";

export interface RouterContext {
  queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
  notFoundComponent: NotFoundPage,
});

function RootLayout() {
  return (
    <TooltipProvider>
      <div className="flex min-h-svh flex-col bg-background text-foreground">
        <Navbar />
        <Outlet />
      </div>
    </TooltipProvider>
  );
}
