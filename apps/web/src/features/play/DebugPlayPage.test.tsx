import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AppProviders, createQueryClient } from "@/app/providers";
import { i18n } from "@/shared/i18n";
import { DebugPlayPage } from "./DebugPlayPage";

function renderPage() {
  return render(
    <AppProviders queryClient={createQueryClient()}>
      <DebugPlayPage />
    </AppProviders>,
  );
}

describe("DebugPlayPage", () => {
  beforeAll(async () => {
    // jsdom has no layout, so the scroll-to-latest call needs a stand-in.
    Element.prototype.scrollIntoView ??= () => {};
    await i18n.changeLanguage("en");
  });

  beforeEach(() => {
    // jsdom has no matchMedia; the theme provider queries it for the "system" theme.
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows the stage, player controls and chat", () => {
    renderPage();

    expect(screen.getByTestId("game-stage")).toBeInTheDocument();
    expect(screen.getByLabelText("Volume")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Fullscreen" })).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "Chat" })).toBeInTheDocument();
  });

  it("mutes and unmutes", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole("button", { name: "Mute" }));
    expect(screen.getByText("0%")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Unmute" }));
    expect(screen.getByText("20%")).toBeInTheDocument();
  });

  it("snaps the volume to steps of 5", async () => {
    const user = userEvent.setup();
    renderPage();
    const slider = screen.getByLabelText("Volume");

    expect(slider).toHaveAttribute("step", "5");
    slider.focus();
    await user.keyboard("{ArrowLeft}");
    expect(screen.getByText("15%")).toBeInTheDocument();
  });

  it("opens the console with the log output", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole("button", { name: "Open console" }));

    const dialog = await screen.findByRole("dialog", { name: "Console" });
    expect(within(dialog).getByText("[host] Debug player mounted")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Clear" }));
    expect(within(dialog).getByText("No log output yet.")).toBeInTheDocument();
  });

  it("adds a sent message to the chat", async () => {
    const user = userEvent.setup();
    renderPage();
    const chat = screen.getByRole("complementary", { name: "Chat" });

    await user.type(within(chat).getByRole("textbox"), "  hello there  ");
    await user.click(within(chat).getByRole("button", { name: "Send" }));

    expect(within(chat).getByText("hello there")).toBeInTheDocument();
    expect(within(chat).getByRole("textbox")).toHaveValue("");
  });
});
