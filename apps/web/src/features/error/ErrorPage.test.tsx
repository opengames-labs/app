import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppProviders, createQueryClient } from "@/app/providers";
import { ErrorPage } from "./ErrorPage";

describe("ErrorPage", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("catches unexpected route errors and recovers on retry", async () => {
    // Silence expected React error boundary console noise during test.
    vi.spyOn(console, "error").mockImplementation(() => {});

    let shouldThrow = true;

    const rootRoute = createRootRoute({
      component: () => <Outlet />,
      errorComponent: ({ error, reset }) => <ErrorPage error={error} reset={reset} />,
    });

    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/",
      component: () => <div>Home</div>,
    });

    const crashRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/crash",
      component: () => {
        if (shouldThrow) {
          throw new Error("boom");
        }
        return <div>Recovered</div>;
      },
    });

    const router = createRouter({
      routeTree: rootRoute.addChildren([indexRoute, crashRoute]),
      history: createMemoryHistory({ initialEntries: ["/crash"] }),
    });

    render(
      <AppProviders queryClient={createQueryClient()}>
        <RouterProvider router={router} />
      </AppProviders>,
    );

    expect(
      await screen.findByRole("heading", { name: "Something went wrong" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back to start" })).toHaveAttribute("href", "/");

    shouldThrow = false;
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Recovered")).toBeInTheDocument();
  });
});
