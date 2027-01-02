import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getAppliedTheme, ThemeProvider, useTheme } from "./theme-provider";

function ThemeProbe() {
  const { theme, setTheme } = useTheme();
  return (
    <div>
      <span data-testid="current-theme">{theme}</span>
      <button type="button" onClick={() => setTheme("dark")}>
        Set dark
      </button>
    </div>
  );
}

describe("ThemeProvider", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    window.localStorage.clear();
    document.documentElement.classList.remove("light", "dark");
    document.documentElement.style.colorScheme = "";
  });

  it("reads a valid stored theme from the default opengames-theme key", () => {
    window.localStorage.setItem("opengames-theme", "dark");

    render(
      <ThemeProvider defaultTheme="light">
        <ThemeProbe />
      </ThemeProvider>,
    );

    expect(screen.getByTestId("current-theme")).toHaveTextContent("dark");
    expect(document.documentElement).toHaveClass("dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");
  });

  it("falls back to defaultTheme when localStorage contains an invalid value", () => {
    window.localStorage.setItem("opengames-theme", "neon-invalid");

    render(
      <ThemeProvider defaultTheme="light">
        <ThemeProbe />
      </ThemeProvider>,
    );

    expect(screen.getByTestId("current-theme")).toHaveTextContent("light");
    expect(document.documentElement).toHaveClass("light");
  });

  it.each([
    [true, "dark"],
    [false, "light"],
  ])("resolves the system theme when the OS prefers dark: %s", (matches, expected) => {
    vi.stubGlobal("matchMedia", () => ({ matches }));

    render(
      <ThemeProvider defaultTheme="system">
        <ThemeProbe />
      </ThemeProvider>,
    );

    expect(screen.getByTestId("current-theme")).toHaveTextContent("system");
    expect(getAppliedTheme()).toBe(expected);
  });

  it("handles throwing localStorage on read and write without crashing", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("Storage blocked", "SecurityError");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Storage blocked", "SecurityError");
    });

    const user = userEvent.setup();
    render(
      <ThemeProvider defaultTheme="light">
        <ThemeProbe />
      </ThemeProvider>,
    );

    expect(screen.getByTestId("current-theme")).toHaveTextContent("light");

    await user.click(screen.getByRole("button", { name: "Set dark" }));
    expect(screen.getByTestId("current-theme")).toHaveTextContent("dark");
    expect(document.documentElement).toHaveClass("dark");
  });
});
