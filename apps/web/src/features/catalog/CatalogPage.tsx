import { Link } from "@tanstack/react-router";
import { LayoutGrid, List, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useAccess } from "@/features/auth";
import { GameCover, useGames } from "@/features/games";
import { useFormatDate } from "@/shared/i18n";
import { cn } from "@/shared/lib/utils";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { BUILT_IN_GAMES, type CatalogEntry, toCatalogEntry } from "./built-in-games";
import { useCatalogView } from "./catalog-view";

export function CatalogPage() {
  const { t } = useTranslation();
  const { data, isPending } = useGames();
  const [view, toggleView] = useCatalogView();
  const installed = data?.installed ?? [];
  const entries = [...BUILT_IN_GAMES, ...installed.map(toCatalogEntry)];
  const nextViewLabel = view === "cards" ? t("catalog.showList") : t("catalog.showCards");

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6">
      <div className="mb-6 flex items-center justify-between gap-4">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">{t("catalog.title")}</h1>
        <Button
          variant="ghost"
          size="icon"
          title={nextViewLabel}
          aria-label={nextViewLabel}
          onClick={toggleView}
        >
          {view === "cards" ? <List /> : <LayoutGrid />}
        </Button>
      </div>

      {view === "cards" ? <GameCards entries={entries} /> : <GameList entries={entries} />}
      {!isPending && installed.length === 0 && <EmptyCatalog />}
    </main>
  );
}

/** Wraps an entry in a link to its player when it has one. */
function PlayLink({
  entry,
  className,
  children,
}: {
  entry: CatalogEntry;
  className?: string;
  children: ReactNode;
}) {
  if (!entry.playPath) return <div className={className}>{children}</div>;
  return (
    <Link
      to={entry.playPath}
      className={cn(
        "rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        className,
      )}
    >
      {children}
    </Link>
  );
}

function BuiltInBadge() {
  const { t } = useTranslation();
  return <Badge variant="secondary">{t("catalog.builtIn")}</Badge>;
}

function GameCards({ entries }: { entries: CatalogEntry[] }) {
  return (
    <ul data-view="cards" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {entries.map((entry) => (
        <li key={entry.key}>
          <PlayLink entry={entry} className="block h-full">
            <Card
              className={cn(
                "h-full",
                entry.playPath && "transition-shadow hover:ring-foreground/25",
              )}
            >
              <GameCover seed={entry.gameId} image={entry.coverImage} />
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <span className="truncate">{entry.name}</span>
                  {entry.builtIn && <BuiltInBadge />}
                </CardTitle>
                <CardDescription className="truncate font-mono text-xs">
                  {entry.sourceLabel}
                </CardDescription>
              </CardHeader>
            </Card>
          </PlayLink>
        </li>
      ))}
    </ul>
  );
}

function GameList({ entries }: { entries: CatalogEntry[] }) {
  const { t } = useTranslation();
  const formatDate = useFormatDate();

  return (
    <ul data-view="list" className="divide-y border-y">
      {entries.map((entry) => (
        <li key={entry.key}>
          <PlayLink
            entry={entry}
            className={cn(
              "flex items-center gap-4 rounded-none py-3",
              entry.playPath && "hover:bg-muted/50",
            )}
          >
            <GameCover
              seed={entry.gameId}
              image={entry.coverImage}
              className="w-16 shrink-0 rounded-md"
            />
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="flex items-center gap-2 text-sm font-medium">
                <span className="truncate">{entry.name}</span>
                {entry.builtIn && <BuiltInBadge />}
              </span>
              <span className="truncate font-mono text-xs text-muted-foreground">
                {entry.sourceLabel}
              </span>
            </div>
            {entry.installedAt && (
              <span className="hidden shrink-0 text-sm text-muted-foreground sm:block">
                {t("catalog.installedOn", { date: formatDate(entry.installedAt) })}
              </span>
            )}
          </PlayLink>
        </li>
      ))}
    </ul>
  );
}

function EmptyCatalog() {
  const { t } = useTranslation();
  const { can } = useAccess();

  return (
    <div className="mt-6 flex flex-col items-center gap-4 rounded-lg border border-dashed py-14 text-center">
      <p className="text-sm text-muted-foreground">{t("catalog.empty")}</p>
      {can("games:manage") && (
        <Button
          variant="secondary"
          nativeButton={false}
          render={<Link to="/admin" search={{ tab: "games" }} />}
        >
          <Plus data-icon="inline-start" />
          {t("home.addGames")}
        </Button>
      )}
    </div>
  );
}
