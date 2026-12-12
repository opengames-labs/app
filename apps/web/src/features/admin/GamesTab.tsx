import { Loader2, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  GameCover,
  type GameRelease,
  type GamesOverview,
  type InstalledGame,
  type InstallJob,
  linkLabel,
  useDismissInstall,
  useRetryInstall,
  useUninstallGame,
} from "@/features/games";
import { useFormatDate } from "@/shared/i18n";
import { cn } from "@/shared/lib/utils";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/ui/alert-dialog";
import { Button } from "@/shared/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { CatalogCheckForm } from "./CatalogCheckForm";
import { cellClass, headCellClass, rowClass } from "./table-styles";

export function GamesTab({ games }: { games: GamesOverview }) {
  const { t } = useTranslation();
  const total = games.installed.length;
  const isEmpty = total === 0 && games.jobs.length === 0;

  return (
    <div className="flex flex-col gap-10">
      <CatalogCheckForm />

      <section className="flex flex-col gap-4">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-sm font-medium">{t("admin.games.installedHeading")}</h2>
          <p className="text-sm text-muted-foreground">
            {t("admin.games.count", { count: total })}
          </p>
        </div>

        {isEmpty ? (
          <p className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">
            {t("admin.games.empty")}
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className={rowClass}>
                <TableHead className={headCellClass}>{t("admin.games.columnGame")}</TableHead>
                <TableHead className={cn(headCellClass, "hidden sm:table-cell")}>
                  {t("admin.games.columnStatus")}
                </TableHead>
                <TableHead className={cn(headCellClass, "w-px")}>
                  <span className="sr-only">{t("admin.games.columnActions")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {games.jobs.map((job) => (
                <JobRow key={job.id} job={job} />
              ))}
              {games.installed.map((game) => (
                <GameRow key={game.id} game={game} />
              ))}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}

function GameIdentity({ game, dimmed }: { game: GameRelease; dimmed?: boolean }) {
  const href = game.homepage ?? game.source;
  return (
    <div className={cn("flex min-w-0 items-center gap-3", dimmed && "opacity-60")}>
      <GameCover seed={game.gameId} image={game.coverImage} className="w-14 shrink-0 rounded-md" />
      <div className="flex min-w-0 flex-col">
        <span className="truncate font-medium">{game.name}</span>
        <span className="flex min-w-0 gap-1.5 text-xs text-muted-foreground">
          <span className="shrink-0 tabular-nums">v{game.version}</span>
          <span aria-hidden>·</span>
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            className="truncate font-mono underline-offset-4 hover:text-foreground hover:underline"
          >
            {game.homepage ? linkLabel(game.homepage) : game.sourceLabel}
          </a>
        </span>
      </div>
    </div>
  );
}

function JobRow({ job }: { job: InstallJob }) {
  const { t } = useTranslation();
  const retry = useRetryInstall();
  const dismiss = useDismissInstall();
  const failed = job.state === "failed";

  return (
    <TableRow className={rowClass} data-testid="install-job" data-state={job.state}>
      <TableCell className={cellClass}>
        <GameIdentity game={job} dimmed={!failed} />
      </TableCell>
      <TableCell className={cn(cellClass, "hidden sm:table-cell")}>
        {failed ? (
          <span className="text-destructive">{job.error ?? t("admin.games.state.failed")}</span>
        ) : (
          <span className="inline-flex items-center gap-2 text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" />
            {t(`admin.games.state.${job.state}`)}
          </span>
        )}
      </TableCell>
      <TableCell className={cn(cellClass, "text-right")}>
        {failed && (
          <div className="flex justify-end gap-1">
            <Button
              variant="ghost"
              size="sm"
              disabled={retry.isPending}
              onClick={() => retry.mutate(job.id)}
            >
              {t("admin.games.retry")}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={dismiss.isPending}
              onClick={() => dismiss.mutate(job.id)}
            >
              {t("admin.games.dismiss")}
            </Button>
          </div>
        )}
      </TableCell>
    </TableRow>
  );
}

function GameRow({ game }: { game: InstalledGame }) {
  const { t } = useTranslation();
  const formatDate = useFormatDate();
  const uninstall = useUninstallGame();
  const [confirming, setConfirming] = useState(false);

  return (
    <TableRow className={rowClass}>
      <TableCell className={cellClass}>
        <GameIdentity game={game} />
      </TableCell>
      <TableCell className={cn(cellClass, "hidden text-muted-foreground sm:table-cell")}>
        {t("admin.games.installedOn", { date: formatDate(game.installedAt) })}
      </TableCell>
      <TableCell className={cn(cellClass, "text-right")}>
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground hover:text-destructive"
          aria-label={t("admin.games.uninstallNamed", { name: game.name })}
          onClick={() => setConfirming(true)}
        >
          <Trash2 />
        </Button>
        <AlertDialog open={confirming} onOpenChange={setConfirming}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {t("admin.games.uninstallTitle", { name: game.name })}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {t("admin.games.uninstallDescription", { source: game.sourceLabel })}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("admin.games.cancel")}</AlertDialogCancel>
              <Button
                variant="destructive"
                disabled={uninstall.isPending}
                onClick={() => uninstall.mutate(game.id, { onSuccess: () => setConfirming(false) })}
              >
                {t("admin.games.uninstall")}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </TableCell>
    </TableRow>
  );
}
