import type { CatalogGame, CatalogVersion } from "@opengames-labs/protocol";
import { SDK_API_MAJOR } from "@opengames-labs/protocol";
import { Download, Loader2, X } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  type CheckedCatalog,
  GameCover,
  type GamesOverview,
  InstallError,
  isCompatible,
  latestRelease,
  linkLabel,
  useGames,
  useInstallGame,
} from "@/features/games";
import { useFormatDate } from "@/shared/i18n";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";

export interface CatalogDialogProps {
  checked: CheckedCatalog | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called once a download has been queued. */
  onDownloaded: () => void;
}

type Blocker = "noRelease" | "incompatible" | "installed" | "installing";

function blockerFor(
  game: CatalogGame,
  release: CatalogVersion | undefined,
  overview: GamesOverview | undefined,
): Blocker | null {
  if (!release) return "noRelease";
  if (!isCompatible(release)) return "incompatible";
  if (overview?.installed.some((installed) => installed.gameId === game.id)) return "installed";
  if (overview?.jobs.some((job) => job.gameId === game.id && job.state !== "failed")) {
    return "installing";
  }
  return null;
}

/** Shows what a validated catalog offers and lets the admin download a game from it. */
export function CatalogDialog({ checked, open, onOpenChange, onDownloaded }: CatalogDialogProps) {
  const { t } = useTranslation();
  const games = checked?.catalog.games ?? [];

  return (
    <Dialog open={open && checked !== undefined} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-lg" showCloseButton={false}>
        <DialogClose
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              className="absolute top-2.5 right-2.5 z-10 bg-background/80 backdrop-blur-sm hover:bg-background"
            />
          }
        >
          <X />
          <span className="sr-only">{t("admin.games.dialog.close")}</span>
        </DialogClose>
        {checked && games.length === 1 && games[0] ? (
          <SingleGame checked={checked} game={games[0]} onDownloaded={onDownloaded} />
        ) : checked ? (
          <ManyGames checked={checked} games={games} onDownloaded={onDownloaded} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

interface GameProps {
  checked: CheckedCatalog;
  game: CatalogGame;
  onDownloaded: () => void;
}

function SingleGame({ checked, game, onDownloaded }: GameProps) {
  const { t } = useTranslation();
  const { data: overview } = useGames();
  const release = latestRelease(game);
  const blocker = blockerFor(game, release, overview);
  const install = useInstallGame();

  return (
    <>
      <GameCover seed={game.id} image={game.coverImage} className="border-b" />
      <div className="flex flex-col gap-5 p-5">
        <DialogHeader className="gap-1.5">
          <DialogTitle className="text-lg">{game.name}</DialogTitle>
          {game.description && (
            <DialogDescription className="leading-relaxed">{game.description}</DialogDescription>
          )}
        </DialogHeader>
        <ReleaseFacts game={game} release={release} />
        <Notice blocker={blocker} release={release} install={install} />
      </div>
      <DialogFooter className="mx-0 mb-0 rounded-none">
        <DialogClose render={<Button variant="outline" />}>
          {t("admin.games.dialog.cancel")}
        </DialogClose>
        <DownloadButton
          checked={checked}
          game={game}
          release={release}
          blocker={blocker}
          install={install}
          onDownloaded={onDownloaded}
        />
      </DialogFooter>
    </>
  );
}

function ManyGames({
  checked,
  games,
  onDownloaded,
}: Omit<GameProps, "game"> & { games: CatalogGame[] }) {
  const { t } = useTranslation();

  return (
    <>
      <DialogHeader className="gap-1 p-5 pb-3">
        <DialogTitle className="text-lg">
          {games.length === 0
            ? t("admin.games.dialog.noGames")
            : t("admin.games.dialog.gameCount", { count: games.length })}
        </DialogTitle>
        <DialogDescription className="truncate font-mono text-xs">
          {checked.label}
        </DialogDescription>
      </DialogHeader>
      {games.length > 0 && (
        <ul className="max-h-[60vh] divide-y overflow-y-auto border-t px-5">
          {games.map((game) => (
            <GameListItem key={game.id} checked={checked} game={game} onDownloaded={onDownloaded} />
          ))}
        </ul>
      )}
      <DialogFooter className="mx-0 mb-0 rounded-none">
        <DialogClose render={<Button variant="outline" />}>
          {t("admin.games.dialog.close")}
        </DialogClose>
      </DialogFooter>
    </>
  );
}

function GameListItem({ checked, game, onDownloaded }: GameProps) {
  const { data: overview } = useGames();
  const release = latestRelease(game);
  const blocker = blockerFor(game, release, overview);
  const install = useInstallGame();

  return (
    <li className="flex gap-4 py-4">
      <GameCover
        seed={game.id}
        image={game.coverImage}
        className="w-24 shrink-0 self-start rounded-md"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate font-medium">{game.name}</p>
            {release && <p className="text-xs text-muted-foreground">v{release.version}</p>}
          </div>
          <DownloadButton
            size="sm"
            checked={checked}
            game={game}
            release={release}
            blocker={blocker}
            install={install}
            onDownloaded={onDownloaded}
          />
        </div>
        {game.description && (
          <p className="line-clamp-2 text-sm text-muted-foreground">{game.description}</p>
        )}
        <Notice blocker={blocker} release={release} install={install} />
      </div>
    </li>
  );
}

function ReleaseFacts({
  game,
  release,
}: {
  game: CatalogGame;
  release: CatalogVersion | undefined;
}) {
  const { t, i18n } = useTranslation();
  const formatDate = useFormatDate();
  const facts: { label: string; value: ReactNode; wide?: boolean }[] = [];

  if (release) {
    facts.push({
      label: t("admin.games.dialog.version"),
      value: (
        <>
          {release.version}
          {release.version.includes("-") && (
            <span className="ml-1.5 text-muted-foreground">
              {t("admin.games.dialog.preRelease")}
            </span>
          )}
        </>
      ),
    });
    if (release.publishedAt) {
      facts.push({
        label: t("admin.games.dialog.released"),
        value: formatDate(release.publishedAt),
      });
    }
    facts.push({
      label: t("admin.games.dialog.size"),
      value: formatBytes(release.sizeBytes, i18n.language),
    });
    facts.push({ label: t("admin.games.dialog.sdk"), value: `v${release.sdkApiMajor}` });
  }
  if (game.license) facts.push({ label: t("admin.games.dialog.license"), value: game.license });
  if (game.homepage) {
    facts.push({
      label: t("admin.games.dialog.homepage"),
      value: (
        <a
          href={game.homepage}
          target="_blank"
          rel="noreferrer"
          className="truncate underline-offset-4 hover:underline"
        >
          {linkLabel(game.homepage)}
        </a>
      ),
      // Its own row, so the link isn't cut off.
      wide: true,
    });
  }

  if (facts.length === 0) return null;
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
      {facts.map(({ label, value, wide }) => (
        <div key={label} className={cn("flex min-w-0 flex-col gap-0.5", wide && "col-span-full")}>
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="flex min-w-0 truncate">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

type InstallMutation = ReturnType<typeof useInstallGame>;

function Notice({
  blocker,
  release,
  install,
}: {
  blocker: Blocker | null;
  release: CatalogVersion | undefined;
  install: InstallMutation;
}) {
  const { t } = useTranslation();
  const error = install.error;

  if (error) {
    const code = error instanceof InstallError ? error.code : "unknown";
    return <p className="text-sm text-destructive">{t(`admin.games.installErrors.${code}`)}</p>;
  }
  if (!blocker) return null;
  return (
    <p
      className={cn(
        "text-sm text-muted-foreground",
        blocker === "incompatible" && "text-destructive",
      )}
    >
      {t(`admin.games.dialog.blocked.${blocker}`, {
        major: release?.sdkApiMajor,
        supported: SDK_API_MAJOR,
      })}
    </p>
  );
}

function DownloadButton({
  checked,
  game,
  release,
  blocker,
  install,
  onDownloaded,
  size,
}: GameProps & {
  release: CatalogVersion | undefined;
  blocker: Blocker | null;
  install: InstallMutation;
  size?: "sm";
}) {
  const { t } = useTranslation();

  return (
    <Button
      size={size ?? "default"}
      className="shrink-0"
      disabled={blocker !== null || install.isPending || !release}
      onClick={() => {
        if (!release) return;
        install.mutate(
          { source: checked.url, sourceLabel: checked.label, game, release },
          { onSuccess: onDownloaded },
        );
      }}
    >
      {install.isPending ? (
        <Loader2 data-icon="inline-start" className="animate-spin" />
      ) : (
        <Download data-icon="inline-start" />
      )}
      {t("admin.games.dialog.download")}
    </Button>
  );
}

const BYTE_UNITS = ["byte", "kilobyte", "megabyte", "gigabyte"] as const;

function formatBytes(bytes: number, locale: string): string {
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < BYTE_UNITS.length - 1) {
    value /= 1000;
    unit++;
  }
  return new Intl.NumberFormat(locale, {
    style: "unit",
    unit: BYTE_UNITS[unit],
    unitDisplay: "short",
    maximumFractionDigits: unit === 0 ? 0 : 1,
  }).format(value);
}
