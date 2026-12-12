import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signIn, signOut } from "@/features/auth";
import { routeTree } from "@/routeTree.gen";
import { AppProviders, createQueryClient } from "./providers";

function renderAt(path: string) {
  const queryClient = createQueryClient();
  const router = createRouter({
    routeTree,
    context: { queryClient },
    history: createMemoryHistory({ initialEntries: [path] }),
  });

  return render(
    <AppProviders queryClient={queryClient}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
}

describe("Navbar", () => {
  beforeEach(() => {
    // jsdom has no matchMedia; the theme provider queries it for the "system" theme.
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ status: "ok" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
  });

  afterEach(() => {
    signOut();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("shows language, theme, login and backend status when logged out", async () => {
    renderAt("/");

    expect(await screen.findByRole("link", { name: "Log in / Sign up" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Change language" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Toggle theme" })).toBeInTheDocument();
    expect(screen.getByTestId("backend-status")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open menu" })).not.toBeInTheDocument();
  });

  it("collapses everything but the theme toggle into the menu when logged in", async () => {
    signIn("Player@Example.com");
    renderAt("/");

    expect(await screen.findByRole("button", { name: "Open menu" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Toggle theme" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Log in / Sign up" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Change language" })).not.toBeInTheDocument();
    expect(screen.queryByTestId("backend-status")).not.toBeInTheDocument();

    act(() => signOut());
    await waitFor(() => {
      expect(screen.getByRole("link", { name: "Log in / Sign up" })).toBeInTheDocument();
    });
  });

  it("shows the squircle avatar on the profile page", async () => {
    signIn("player@example.com");
    renderAt("/profile");

    const avatar = await screen.findByTestId("user-avatar");
    expect(avatar).toHaveAttribute("data-variant", "squircle");
    expect(screen.getByRole("heading", { name: "player" })).toBeInTheDocument();
  });
});
