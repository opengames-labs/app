import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppProviders, createQueryClient } from "@/app/providers";
import { signIn, signOut } from "@/features/auth";
import {
  configureMockGamesApi,
  INSTALLED_GAMES_STORAGE_KEY,
  type InstalledGame,
  resetMockGamesApi,
} from "@/features/games";
import { routeTree } from "@/routeTree.gen";
import { CATALOG_VIEW_STORAGE_KEY } from "./catalog-view";

const GAMES: InstalledGame[] = [
  {
    id: "1",
    gameId: "space-duel",
    name: "Space Duel",
    version: "1.0.0",
    source: "https://github.com/owner/space-duel.git",
    sourceLabel: "github.com/owner/space-duel",
    installedAt: "2026-12-01T10:00:00.000Z",
  },
  {
    id: "2",
    gameId: "tile-tumble",
    name: "Tile Tumble",
    version: "0.3.1",
    source: "https://github.com/owner/tile-tumble.git",
    sourceLabel: "github.com/owner/tile-tumble",
    installedAt: "2026-12-05T10:00:00.000Z",
  },
];

function renderCatalog() {
  const queryClient = createQueryClient();
  const history = createMemoryHistory({ initialEntries: ["/catalog"] });
  const router = createRouter({ routeTree, context: { queryClient }, history });

  render(
    <AppProviders queryClient={queryClient}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
}

describe("CatalogPage", () => {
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
    configureMockGamesApi({ latencyMs: 0 });
  });

  afterEach(() => {
    signOut();
    resetMockGamesApi();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("shows installed games as cards with a cover each", async () => {
    window.localStorage.setItem(INSTALLED_GAMES_STORAGE_KEY, JSON.stringify(GAMES));
    renderCatalog();

    expect(await screen.findByText("Space Duel")).toBeInTheDocument();
    expect(screen.getByText("Tile Tumble")).toBeInTheDocument();
    // The built-in debug game comes first, then the two installed ones.
    expect(screen.getAllByTestId("game-cover")).toHaveLength(3);
    expect(screen.getByRole("list")).toHaveAttribute("data-view", "cards");
  });

  it("switches between cards and list with one button and remembers the choice", async () => {
    window.localStorage.setItem(INSTALLED_GAMES_STORAGE_KEY, JSON.stringify(GAMES));
    const user = userEvent.setup();
    renderCatalog();

    await user.click(await screen.findByRole("button", { name: "Show as list" }));

    const list = screen.getByRole("list");
    expect(list).toHaveAttribute("data-view", "list");
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);
    expect(within(list).getAllByText(/^Installed /)).toHaveLength(2);
    expect(window.localStorage.getItem(CATALOG_VIEW_STORAGE_KEY)).toBe('"list"');

    await user.click(screen.getByRole("button", { name: "Show as cards" }));
    expect(screen.getByRole("list")).toHaveAttribute("data-view", "cards");
  });

  it("always lists the built-in debug game, linked to its player", async () => {
    renderCatalog();

    const link = await screen.findByRole("link", { name: /Debug game/ });
    expect(link).toHaveAttribute("href", "/play/debug");
    expect(within(link).getByText("Built-in")).toBeInTheDocument();
  });

  it("points admins to the games tab of the admin page when none are installed", async () => {
    vi.stubEnv("ADMIN_EMAILS", "root@example.com");
    signIn("root@example.com");
    renderCatalog();

    expect(await screen.findByText("No games installed yet.")).toBeInTheDocument();
    // Base UI's Button gives the rendered link a button role.
    expect(screen.getByRole("button", { name: "Add games" })).toHaveAttribute(
      "href",
      "/admin?tab=games",
    );
  });

  it("offers no way to add games to people who can't manage them", async () => {
    signIn("player@example.com");
    renderCatalog();

    expect(await screen.findByText("No games installed yet.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add games" })).not.toBeInTheDocument();
  });
});
