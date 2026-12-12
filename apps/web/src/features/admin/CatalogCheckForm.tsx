import { CircleCheck, FileCheck2, Loader2 } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { CatalogCheckError, normalizeCatalogUrl, useCheckCatalog } from "@/features/games";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { CatalogDialog } from "./CatalogDialog";

const MAX_LISTED_ISSUES = 6;

/** Paste a catalog link, check it against the catalog schema, then pick a game to download. */
export function CatalogCheckForm() {
  const { t } = useTranslation();
  const inputId = useId();
  const messageId = useId();
  const check = useCheckCatalog();
  const [link, setLink] = useState("");
  const [invalidLink, setInvalidLink] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);

  const error = invalidLink
    ? new CatalogCheckError("INVALID_URL")
    : check.error instanceof CatalogCheckError
      ? check.error
      : check.error
        ? new CatalogCheckError("UNREACHABLE")
        : null;
  const gameCount = check.data?.catalog.games.length ?? 0;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!normalizeCatalogUrl(link)) {
      setInvalidLink(true);
      return;
    }
    check.mutate(link, { onSuccess: () => setDialogOpen(true) });
  }

  return (
    <>
      <form className="flex flex-col gap-2" onSubmit={handleSubmit} noValidate>
        <Label htmlFor={inputId}>{t("admin.games.sourceLabel")}</Label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            id={inputId}
            value={link}
            onChange={(event) => {
              setLink(event.target.value);
              setInvalidLink(false);
              check.reset();
            }}
            placeholder={t("admin.games.sourcePlaceholder")}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={error !== null}
            aria-describedby={messageId}
            className="h-9 font-mono text-[13px] md:text-[13px]"
          />
          <Button
            type="submit"
            size="lg"
            variant="secondary"
            className="px-3.5"
            disabled={link.trim() === "" || check.isPending}
          >
            {check.isPending ? (
              <Loader2 data-icon="inline-start" className="animate-spin" />
            ) : (
              <FileCheck2 data-icon="inline-start" />
            )}
            {t("admin.games.check")}
          </Button>
        </div>

        <div id={messageId} aria-live="polite" className="text-xs">
          {error ? (
            <CheckErrorMessage error={error} />
          ) : check.isSuccess && link.trim() !== "" ? (
            <p className="flex items-center gap-1.5 text-muted-foreground">
              <CircleCheck className="size-3.5 text-emerald-600 dark:text-emerald-400" />
              {t("admin.games.valid", { count: gameCount })}
              <Button
                type="button"
                variant="link"
                className="h-auto p-0 text-xs"
                onClick={() => setDialogOpen(true)}
              >
                {t("admin.games.showDetails")}
              </Button>
            </p>
          ) : (
            <p className="text-muted-foreground">{t("admin.games.sourceHint")}</p>
          )}
        </div>
      </form>
      <CatalogDialog
        checked={check.data}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        onDownloaded={() => {
          setDialogOpen(false);
          setLink("");
        }}
      />
    </>
  );
}

function CheckErrorMessage({ error }: { error: CatalogCheckError }) {
  const { t } = useTranslation();
  const listed = error.issues.slice(0, MAX_LISTED_ISSUES);
  const hidden = error.issues.length - listed.length;

  return (
    <div className="flex flex-col gap-2">
      <p className="text-destructive">
        {t(`admin.games.checkErrors.${error.code}`, { status: error.status })}
      </p>
      {listed.length > 0 && (
        <ul
          data-testid="catalog-issues"
          className="flex flex-col gap-1.5 rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2.5 font-mono"
        >
          {listed.map((issue, index) => (
            // Issues have no identity; the list is rebuilt from scratch on every check.
            // biome-ignore lint/suspicious/noArrayIndexKey: static list
            <li key={index} className="flex flex-col gap-0.5 sm:flex-row sm:gap-2">
              <span className="shrink-0 text-destructive">{issue.path || "catalog"}</span>
              <span className="text-muted-foreground">{issue.message}</span>
            </li>
          ))}
          {hidden > 0 && (
            <li className="text-muted-foreground">
              {t("admin.games.moreIssues", { count: hidden })}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
