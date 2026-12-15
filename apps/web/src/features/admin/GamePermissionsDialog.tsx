import type { GamePermissionId } from "@opengames-labs/protocol";
import { Loader2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { displayNameFromEmail } from "@/features/auth";
import type { CatalogEntry } from "@/features/catalog";
import { useGamePermissions, useSetGamePermissions } from "@/features/game-permissions";
import { GameCover } from "@/features/games";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";

export interface GamePermissionsDialogProps {
  email: string;
  /** Games that declare at least one editable permission. */
  games: readonly CatalogEntry[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Grants or revokes a user's editable permissions, game by game. */
export function GamePermissionsDialog({
  email,
  games,
  open,
  onOpenChange,
}: GamePermissionsDialogProps) {
  const { t } = useTranslation();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("admin.permissions.title")}</DialogTitle>
          <DialogDescription>
            {t("admin.permissions.description", { name: displayNameFromEmail(email) })}
          </DialogDescription>
        </DialogHeader>

        {games.length === 0 ? (
          <p className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
            {t("admin.permissions.empty")}
          </p>
        ) : (
          <div className="-mx-1 flex max-h-[60svh] flex-col gap-6 overflow-y-auto px-1">
            {games.map((game) => (
              <GamePermissionList key={game.key} game={game} email={email} />
            ))}
          </div>
        )}

        <p className="text-xs text-muted-foreground">{t("admin.permissions.mockNote")}</p>

        <DialogFooter>
          <DialogClose render={<Button variant="secondary" />}>
            {t("admin.permissions.close")}
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function GamePermissionList({ game, email }: { game: CatalogEntry; email: string }) {
  const { t } = useTranslation();
  const granted = useGamePermissions(game.gameId, email);
  const save = useSetGamePermissions();
  const busy = granted.isPending || save.isPending;

  function toggle(id: GamePermissionId, checked: boolean) {
    const current = granted.data ?? [];
    const next = checked ? [...current, id] : current.filter((entry) => entry !== id);
    save.mutate({ gameId: game.gameId, email, permissions: next });
  }

  return (
    <section className="flex flex-col gap-3" data-testid="game-permissions" data-game={game.gameId}>
      <div className="flex items-center gap-3">
        <GameCover seed={game.gameId} image={game.coverImage} className="w-10 shrink-0 rounded" />
        <h3 className="truncate text-sm font-medium">{game.name}</h3>
        {busy && <Loader2 className="size-3.5 animate-spin text-muted-foreground" />}
      </div>

      {granted.isError ? (
        <p className="text-sm text-destructive">{t("admin.permissions.loadError")}</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {game.editablePermissions?.map((permission) => (
            <li key={permission.id}>
              <label
                htmlFor={`permission-${game.gameId}-${permission.id}`}
                className="flex cursor-pointer items-start gap-3 rounded-md px-2 py-2 hover:bg-muted/60 has-disabled:cursor-default"
              >
                <Checkbox
                  id={`permission-${game.gameId}-${permission.id}`}
                  className="mt-0.5"
                  checked={granted.data?.includes(permission.id) ?? false}
                  disabled={busy}
                  onCheckedChange={(checked) => toggle(permission.id, checked)}
                />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-sm leading-none font-medium">{permission.name}</span>
                  {permission.description && (
                    <span className="text-xs text-muted-foreground">{permission.description}</span>
                  )}
                  <code className="text-[11px] text-muted-foreground/80">{permission.id}</code>
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}

      {save.isError && (
        <p className="text-sm text-destructive">{t("admin.permissions.saveError")}</p>
      )}
    </section>
  );
}
