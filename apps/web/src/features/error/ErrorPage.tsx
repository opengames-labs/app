import { Link } from "@tanstack/react-router";
import { AlertTriangle, ArrowLeft, RotateCcw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/shared/ui/button";

export interface ErrorPageProps {
  error?: unknown;
  reset?: () => void;
}

export function ErrorPage({ error, reset }: ErrorPageProps) {
  const { t } = useTranslation();
  const detail = import.meta.env.DEV && error instanceof Error ? error.message : null;

  return (
    <main
      role="alert"
      className="flex flex-1 flex-col items-center justify-center px-6 pb-14 text-center"
    >
      <div
        aria-hidden
        className="flex size-12 items-center justify-center rounded-full bg-destructive/10 text-destructive"
      >
        <AlertTriangle className="size-6" />
      </div>

      <h1 className="mt-6 font-heading text-3xl font-semibold tracking-tight sm:text-4xl">
        {t("error.title")}
      </h1>
      <p className="mt-3 max-w-md text-balance text-muted-foreground">{t("error.description")}</p>

      {detail ? (
        <p className="mt-4 max-w-md rounded-md border bg-muted/50 px-3 py-2 font-mono text-xs text-muted-foreground">
          {detail}
        </p>
      ) : null}

      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <Button
          size="lg"
          className="h-10 px-4"
          onClick={() => (reset ? reset() : window.location.reload())}
        >
          <RotateCcw data-icon="inline-start" />
          {t("error.retry")}
        </Button>
        <Button
          variant="outline"
          size="lg"
          className="h-10 px-4"
          nativeButton={false}
          render={<Link to="/" onClick={() => reset?.()} />}
        >
          <ArrowLeft data-icon="inline-start" />
          {t("error.home")}
        </Button>
      </div>
    </main>
  );
}
