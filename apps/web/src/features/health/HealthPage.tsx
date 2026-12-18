import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button } from "@/shared/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/shared/ui/card";
import { healthQueryOptions } from "./api";

export function HealthPage() {
  const { t } = useTranslation();
  const healthQuery = useQuery(healthQueryOptions());

  const statusText = healthQuery.isPending
    ? t("health.statusChecking")
    : healthQuery.isError
      ? t("health.statusUnavailable")
      : t("health.statusHealthy");

  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            {t("app.name")}
          </p>
          <CardTitle>{t("health.title")}</CardTitle>
          <CardDescription>{t("health.description")}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between rounded-lg border bg-muted/40 px-3 py-2 text-sm">
            <span className="text-muted-foreground">{t("health.statusLabel")}</span>
            <span className="font-medium" data-testid="health-status">
              {statusText}
            </span>
          </div>
        </CardContent>
        <CardFooter className="justify-end">
          <Button
            type="button"
            variant="outline"
            onClick={() => void healthQuery.refetch()}
            disabled={healthQuery.isFetching}
          >
            {t("health.refresh")}
          </Button>
        </CardFooter>
      </Card>
    </main>
  );
}
