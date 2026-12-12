import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppProviders, createQueryClient } from "@/app/providers";
import { signIn, signOut } from "@/features/auth";
import { routeTree } from "@/routeTree.gen";

function renderProfile() {
  const queryClient = createQueryClient();
  const history = createMemoryHistory({ initialEntries: ["/profile"] });
  const router = createRouter({ routeTree, context: { queryClient }, history });

  render(
    <AppProviders queryClient={queryClient}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return { router };
}

describe("ProfilePage", () => {
  beforeEach(() => {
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

  it("shows the avatar and name next to achievements and played games", async () => {
    signIn("ada@example.com");
    renderProfile();

    expect(await screen.findByRole("heading", { level: 1, name: "ada" })).toBeInTheDocument();

    const achievements = screen.getByRole("region", { name: "Achievements" });
    expect(within(achievements).getByText("3 of 6 unlocked")).toBeInTheDocument();
    expect(within(achievements).getByRole("progressbar", { name: "Marathon" })).toBeInTheDocument();

    const games = screen.getByRole("region", { name: "Games played" });
    const [first, second, ...rest] = within(games).getAllByRole("listitem");
    expect(rest).toHaveLength(3);
    // Most recently played first.
    expect(within(first as HTMLElement).getByText("Debug game")).toBeInTheDocument();
    expect(within(second as HTMLElement).getByText("3 h 32 min")).toBeInTheDocument();
  });

  it("sends visitors who aren't signed in to the login page", async () => {
    const { router } = renderProfile();

    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/auth"));
  });
});
