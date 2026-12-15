import { userIdentifySchema } from "@opengames-labs/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { i18n } from "@/shared/i18n";
import { createHostBridge, type HostBridge, OPAQUE_ORIGIN } from "./host-bridge";

const GAME_ID = "example-game";
const EMAIL = "player@example.com";

describe("createHostBridge", () => {
  let iframe: HTMLIFrameElement;
  let bridge: HostBridge | undefined;

  beforeEach(() => {
    iframe = document.createElement("iframe");
    document.body.append(iframe);
  });

  afterEach(() => {
    bridge?.dispose();
    iframe.remove();
    vi.restoreAllMocks();
  });

  function serve(response: () => Promise<Response>) {
    return vi.spyOn(globalThis, "fetch").mockImplementation(response);
  }

  function wake(gameId = GAME_ID) {
    window.dispatchEvent(
      new MessageEvent("message", {
        data: { type: "ogl:game:client:wake", game_id: gameId, protocolVersion: 1 },
        origin: OPAQUE_ORIGIN,
        source: iframe.contentWindow,
      }),
    );
  }

  function spyOnGame() {
    const target = iframe.contentWindow;
    if (!target) throw new Error("iframe has no window");
    return vi.spyOn(target, "postMessage").mockImplementation(() => {});
  }

  it("fetches the user's permissions for the game and sends them as game_permissions", async () => {
    const fetchSpy = serve(async () =>
      Response.json({ gameId: GAME_ID, email: EMAIL, permissions: ["startMatch"] }),
    );
    const postMessage = spyOnGame();
    bridge = createHostBridge(iframe, GAME_ID, "player", EMAIL, () => {});

    wake();

    await vi.waitFor(() => expect(postMessage).toHaveBeenCalledOnce());
    const request = fetchSpy.mock.calls[0]?.[0] as Request;
    expect(new URL(request.url).pathname).toBe(`/api/v1/games/${GAME_ID}/permissions`);
    expect(new URL(request.url).searchParams.get("email")).toBe(EMAIL);
    expect(postMessage.mock.calls[0]?.[0]).toMatchObject({
      type: "ogl:user:identify",
      username: "player",
      game_permissions: ["startMatch"],
    });
  });

  it("sends no permissions when they can't be loaded", async () => {
    serve(async () => Response.json({ error: "down" }, { status: 503 }));
    const postMessage = spyOnGame();
    bridge = createHostBridge(iframe, GAME_ID, "player", EMAIL, () => {});

    wake();

    await vi.waitFor(() => expect(postMessage).toHaveBeenCalledOnce());
    expect(postMessage.mock.calls[0]?.[0]).toMatchObject({ game_permissions: [] });
  });

  it("sends the locale and theme the app shows when the game wakes", async () => {
    serve(async () => Response.json({ gameId: GAME_ID, email: EMAIL, permissions: [] }));
    const postMessage = spyOnGame();
    const previousLocale = i18n.language;
    bridge = createHostBridge(iframe, GAME_ID, "player", EMAIL, () => {});

    try {
      // Changed after the bridge was created: the game must get the current values.
      await i18n.changeLanguage("de");
      document.documentElement.classList.add("dark");
      wake();
      await vi.waitFor(() => expect(postMessage).toHaveBeenCalledOnce());
    } finally {
      document.documentElement.classList.remove("dark");
      await i18n.changeLanguage(previousLocale);
    }

    const message = postMessage.mock.calls[0]?.[0];
    expect(message).toMatchObject({ locale: "de", theme: "dark" });
    expect(userIdentifySchema.safeParse(message).success).toBe(true);
  });

  it("answers only the first wake from the right game, and nothing after dispose", async () => {
    serve(async () => Response.json({ gameId: GAME_ID, email: EMAIL, permissions: [] }));
    const postMessage = spyOnGame();
    bridge = createHostBridge(iframe, GAME_ID, "player", EMAIL, () => {});

    wake("another-game");
    wake();
    wake();
    await vi.waitFor(() => expect(postMessage).toHaveBeenCalledOnce());

    const second = createHostBridge(iframe, GAME_ID, "player", EMAIL, () => {});
    wake();
    second.dispose();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(postMessage).toHaveBeenCalledOnce();
  });
});
