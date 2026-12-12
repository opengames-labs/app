import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { afterEach, describe, expect, it, vi } from "vitest";
import { i18n } from "@/shared/i18n";
import { TooltipProvider } from "@/shared/ui/tooltip";
import { BackendStatusIndicator } from "./BackendStatusIndicator";

function renderIndicator() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });

  return render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <BackendStatusIndicator />
        </TooltipProvider>
      </QueryClientProvider>
    </I18nextProvider>,
  );
}

describe("BackendStatusIndicator", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows a healthy dot with the rounded response time when /healthz succeeds", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ status: "ok" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    renderIndicator();

    await waitFor(() => {
      expect(screen.getByTestId("backend-status")).toHaveAttribute("data-state", "healthy");
    });
    expect(screen.getByRole("button")).toHaveAccessibleName(/^Backend reachable · \d+ ms$/);
  });

  it("shows an unavailable dot when /healthz fails", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ status: "error" }), {
        status: 503,
        headers: { "Content-Type": "application/json" },
      }),
    );

    renderIndicator();

    await waitFor(() => {
      expect(screen.getByTestId("backend-status")).toHaveAttribute("data-state", "unavailable");
    });
    expect(screen.getByRole("button")).toHaveAccessibleName("Backend unreachable");
  });
});
