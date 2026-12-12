import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { DropdownMenuItem } from "@/shared/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";
import { healthQueryOptions } from "./api";

export type BackendState = "checking" | "healthy" | "unavailable";

const dotClassNames: Record<BackendState, string> = {
  checking: "bg-muted-foreground/50 ring-transparent animate-pulse",
  healthy: "bg-emerald-500 ring-emerald-500/20",
  unavailable: "bg-orange-500 ring-orange-500/25",
};

export function useBackendStatus() {
  const { t } = useTranslation();
  const healthQuery = useQuery(healthQueryOptions());

  const state: BackendState = healthQuery.isPending
    ? "checking"
    : healthQuery.isError
      ? "unavailable"
      : "healthy";

  const label =
    state === "healthy"
      ? t("health.statusHealthy", { latency: healthQuery.data?.latencyMs ?? 0 })
      : state === "unavailable"
        ? t("health.statusUnavailable")
        : t("health.statusChecking");

  return { state, label, recheck: () => void healthQuery.refetch() };
}

export function BackendStatusDot({
  state,
  className,
}: {
  state: BackendState;
  className?: string;
}) {
  return (
    <span
      data-testid="backend-status"
      data-state={state}
      className={cn(
        "size-2.5 shrink-0 rounded-full ring-4 transition-colors",
        dotClassNames[state],
        className,
      )}
    />
  );
}

/** Standalone navbar dot with the status and response time in a tooltip. Click to re-check. */
export function BackendStatusIndicator() {
  const { state, label, recheck } = useBackendStatus();

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button type="button" variant="ghost" size="icon" aria-label={label} onClick={recheck} />
        }
      >
        <BackendStatusDot state={state} />
      </TooltipTrigger>
      <TooltipContent side="bottom" align="end">
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

/** Status row for dropdown menus. Selecting it re-checks without closing the menu. */
export function BackendStatusMenuItem() {
  const { state, label, recheck } = useBackendStatus();

  return (
    <DropdownMenuItem closeOnClick={false} onClick={recheck} className="gap-2.5">
      <span className="flex size-4 items-center justify-center">
        <BackendStatusDot state={state} className="size-2 ring-[3px]" />
      </span>
      {label}
    </DropdownMenuItem>
  );
}
