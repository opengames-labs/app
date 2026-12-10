import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { afterEach, describe, expect, it, vi } from "vitest";
import { i18n } from "@/shared/i18n";
import { ThemeProvider } from "@/shared/theme";
import { HealthPage } from "./HealthPage";

function renderHealthPage() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });

  return render(
    <ThemeProvider defaultTheme="light">
      <I18nextProvider i18n={i18n}>
        <QueryClientProvider client={queryClient}>
          <HealthPage />
        </QueryClientProvider>
      </I18nextProvider>
    </ThemeProvider>,
  );
}

describe("HealthPage", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("displays healthy backend status when /healthz succeeds", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ status: "ok" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    renderHealthPage();

    await waitFor(() => {
      expect(screen.getByTestId("health-status")).toHaveTextContent("Healthy (ok)");
    });
  });

  it("displays unavailable state when /healthz fails", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ status: "error" }), {
        status: 503,
        headers: { "Content-Type": "application/json" },
      }),
    );

    renderHealthPage();

    await waitFor(() => {
      expect(screen.getByTestId("health-status")).toHaveTextContent("Unavailable");
    });
  });
});
