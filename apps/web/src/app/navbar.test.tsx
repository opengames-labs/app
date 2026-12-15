import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("shows the language and theme toggles and the backend status", async () => {
    renderAt("/");

    expect(await screen.findByRole("button", { name: "Change language" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Toggle theme" })).toBeInTheDocument();
    expect(screen.getByTestId("backend-status")).toBeInTheDocument();
  });

  it("opens the debug player from the home page", async () => {
    renderAt("/");

    // Base UI's Button gives the rendered link a button role.
    const button = await screen.findByRole("button", { name: "Open debug game" });
    expect(button).toHaveAttribute("href", "/play/debug");
    await userEvent.click(button);
    expect(await screen.findByTestId("game-stage")).toBeInTheDocument();
  });
});
