import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppProviders, createQueryClient } from "@/app/providers";
import { getAccountRole, registerAccount, signIn, signOut } from "@/features/auth";
import { configureMockGamesApi, resetMockGamesApi } from "@/features/games";
import { routeTree } from "@/routeTree.gen";

const CATALOG_URL = "https://raw.githubusercontent.com/owner/space-duel/main/catalog.json";
const BROKEN_URL = "https://raw.githubusercontent.com/owner/broken/main/catalog.json";

const CATALOG = {
  schemaVersion: 1,
  games: [
    {
      id: "space-duel",
      name: "Space Duel",
      description: "Two ships, one arena.",
      homepage: "https://github.com/owner/space-duel",
      versions: [
        {
          version: "1.2.0",
          sdkApiMajor: 1,
          url: "https://github.com/owner/space-duel/releases/download/v1.2.0/space-duel-1.2.0.tgz",
          sha256: "c".repeat(64),
          sizeBytes: 4_200_000,
        },
      ],
    },
  ],
};

/** Serves the given catalogs and answers everything else like a healthy backend. */
function serveCatalogs(catalogs: Record<string, unknown>) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = input instanceof Request ? input.url : String(input);
    const catalog = catalogs[url];
    return catalog
      ? new Response(JSON.stringify(catalog))
      : new Response(JSON.stringify({ status: "ok" }), {
          headers: { "Content-Type": "application/json" },
        });
  });
}

function renderAt(path: string) {
  const queryClient = createQueryClient();
  const history = createMemoryHistory({ initialEntries: [path] });
  const router = createRouter({ routeTree, context: { queryClient }, history });

  render(
    <AppProviders queryClient={queryClient}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return { router };
}

describe("AdminPage", () => {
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
    vi.stubEnv("ADMIN_EMAILS", "root@example.com");
    configureMockGamesApi({ latencyMs: 0, stepMs: 20 });
  });

  afterEach(() => {
    signOut();
    resetMockGamesApi();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("sends logged-out visitors to the login page", async () => {
    const { router } = renderAt("/admin");
    await waitFor(() => expect(router.state.location.pathname).toBe("/auth"));
  });

  it("keeps users without admin access out", async () => {
    signIn("player@example.com");
    renderAt("/admin");

    expect(await screen.findByRole("heading", { name: "Admins only" })).toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
  });

  it("lists everyone registered and lets admins change roles", async () => {
    registerAccount("player@example.com");
    signIn("root@example.com");
    renderAt("/admin");

    const table = await screen.findByRole("table");
    expect(within(table).getByText("player@example.com")).toBeInTheDocument();
    expect(within(table).getByText("root@example.com")).toBeInTheDocument();
    expect(screen.getByText("2 people registered")).toBeInTheDocument();

    // ADMIN_EMAILS admins (here also the current user) can't be changed from the UI.
    expect(screen.queryByRole("combobox", { name: "Role for root" })).not.toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole("combobox", { name: "Role for player" }));
    await user.click(await screen.findByRole("option", { name: "Admin" }));

    await waitFor(() => expect(getAccountRole("player@example.com")).toBe("admin"));
  });

  it("grants a user a game's editable permission from the permissions dialog", async () => {
    const requests: { method: string; url: string; body: unknown }[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const request = input as Request;
      const url = new URL(request.url);
      const body = request.method === "PUT" ? await request.json() : undefined;
      requests.push({ method: request.method, url: url.pathname, body });
      if (url.pathname === "/api/v1/games/opengames-debug/permissions") {
        const permissions = (body as { permissions?: string[] } | undefined)?.permissions ?? [];
        return Response.json({
          gameId: "opengames-debug",
          email: "player@example.com",
          permissions,
        });
      }
      return Response.json({ status: "ok" });
    });
    registerAccount("player@example.com");
    signIn("root@example.com");
    renderAt("/admin");

    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Game permissions for player" }));

    const dialog = await screen.findByRole("dialog", { name: "Game permissions" });
    expect(within(dialog).getByText("Debug game")).toBeInTheDocument();
    const startMatch = await within(dialog).findByRole("checkbox", { name: /Start matches/ });
    await waitFor(() => expect(startMatch).not.toHaveAttribute("aria-disabled", "true"));
    expect(startMatch).not.toBeChecked();

    await user.click(startMatch);

    await waitFor(() => expect(startMatch).toBeChecked());
    expect(requests).toContainEqual({
      method: "PUT",
      url: "/api/v1/games/opengames-debug/permissions",
      body: { email: "player@example.com", permissions: ["startMatch"] },
    });
  });

  it("filters people by email", async () => {
    registerAccount("player@example.com");
    signIn("root@example.com");
    renderAt("/admin");

    const user = userEvent.setup();
    await user.type(await screen.findByRole("searchbox"), "nobody");

    expect(await screen.findByText("No one matches “nobody”.")).toBeInTheDocument();
  });

  it("checks a catalog link, shows the game and downloads it", async () => {
    serveCatalogs({
      [CATALOG_URL]: CATALOG,
      [BROKEN_URL]: { schemaVersion: 2, games: [{ id: "x" }] },
    });
    signIn("root@example.com");
    const { router } = renderAt("/admin?tab=games");

    expect(await screen.findByText(/No games installed yet/)).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Games/ })).toHaveAttribute("aria-selected", "true");

    const user = userEvent.setup();
    const input = screen.getByLabelText("Catalog link");
    const checkButton = screen.getByRole("button", { name: "Check link" });

    await user.type(input, "catalog.json");
    await user.click(checkButton);
    expect(screen.getByText("Paste an https:// link to a catalog.json file.")).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, BROKEN_URL);
    await user.click(checkButton);
    expect(await screen.findByText("This isn't a valid OpenGames catalog:")).toBeInTheDocument();
    const issues = screen.getByTestId("catalog-issues");
    expect(within(issues).getByText("schemaVersion")).toBeInTheDocument();
    expect(within(issues).getByText("games[0].name")).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, CATALOG_URL);
    await user.click(checkButton);

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "Space Duel" })).toBeInTheDocument();
    expect(within(dialog).getByText("Two ships, one arena.")).toBeInTheDocument();
    expect(within(dialog).getByText("1.2.0")).toBeInTheDocument();
    expect(within(dialog).getByText("v1")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Download" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(input).toHaveValue("");

    expect(await screen.findByTestId("install-job")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTestId("install-job")).not.toBeInTheDocument());
    expect(screen.getByText("Space Duel")).toBeInTheDocument();
    expect(screen.getByText("v1.2.0")).toBeInTheDocument();

    // Checking the same catalog again shows the game as installed.
    await user.type(input, CATALOG_URL);
    await user.click(checkButton);
    const again = await screen.findByRole("dialog");
    expect(within(again).getByText("Already installed.")).toBeInTheDocument();
    expect(within(again).getByRole("button", { name: "Download" })).toBeDisabled();
    await user.click(within(again).getByRole("button", { name: "Cancel" }));

    await user.click(screen.getByRole("tab", { name: /Users/ }));
    await waitFor(() => expect(router.state.location.search).toEqual({}));
  });

  it("can't download a game that has no releases yet", async () => {
    serveCatalogs({
      [CATALOG_URL]: {
        schemaVersion: 1,
        games: [{ id: "space-duel", name: "Space Duel", versions: [] }],
      },
    });
    signIn("root@example.com");
    renderAt("/admin?tab=games");

    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Catalog link"), CATALOG_URL);
    await user.click(screen.getByRole("button", { name: "Check link" }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/No releases published yet/)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Download" })).toBeDisabled();
  });

  it("shows the admin entry in the user menu only to admins", async () => {
    signIn("root@example.com");
    renderAt("/");

    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Open menu" }));
    expect(await screen.findByRole("menuitem", { name: "Admin" })).toBeInTheDocument();
  });

  it("hides the admin entry from regular users", async () => {
    signIn("player@example.com");
    renderAt("/");

    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Open menu" }));
    expect(await screen.findByRole("menuitem", { name: "Log out" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Admin" })).not.toBeInTheDocument();
  });
});
