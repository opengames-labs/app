import { Link } from "@tanstack/react-router";
import { ArrowRight, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useAccess } from "@/features/auth";
import { useGames } from "@/features/games";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { WavyGrid } from "./WavyGrid";

export function HomePage() {
  const { t } = useTranslation();
  const installedCount = useGames().data?.installed.length ?? 0;
  const { can } = useAccess();

  return (
    <main className="relative isolate flex flex-1 flex-col items-center justify-center overflow-hidden px-6 pb-14 text-center">
      <WavyGrid />
      <Badge variant="outline" className="mb-6 h-6 px-3 text-muted-foreground">
        {t("home.pluginsInstalled", { count: installedCount })}
      </Badge>
      <h1 className="font-heading text-5xl font-semibold tracking-tighter sm:text-7xl">
        {t("app.name")}
      </h1>
      <p className="mt-4 max-w-md text-balance text-muted-foreground sm:text-lg">
        {t("app.tagline")}
      </p>
      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <Button
          size="lg"
          className="h-10 px-4"
          nativeButton={false}
          render={<Link to="/catalog" />}
        >
          {t("home.openCatalog")}
          <ArrowRight data-icon="inline-end" />
        </Button>
        {can("games:manage") && (
          <Button
            size="lg"
            variant="secondary"
            className="h-10 px-4"
            nativeButton={false}
            render={<Link to="/admin" search={{ tab: "games" }} />}
          >
            <Plus data-icon="inline-start" />
            {t("home.addGames")}
          </Button>
        )}
      </div>
    </main>
  );
}
