import { KeyRound, Lock, Search } from "lucide-react";
import { useDeferredValue, useState } from "react";
import { useTranslation } from "react-i18next";
import { type Account, displayNameFromEmail, isRole, ROLES } from "@/features/auth";
import type { CatalogEntry } from "@/features/catalog";
import { UserAvatar } from "@/shared/components/user-avatar";
import { useFormatDate } from "@/shared/i18n";
import { cn } from "@/shared/lib/utils";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";
import { useSetAccountRole } from "./api";
import { GamePermissionsDialog } from "./GamePermissionsDialog";
import { cellClass, headCellClass, rowClass } from "./table-styles";

export interface UsersTabProps {
  accounts: Account[];
  currentEmail: string;
  /** Games that declare editable permissions, for the per-user permissions dialog. */
  permissionGames: readonly CatalogEntry[];
}

export function UsersTab({ accounts, currentEmail, permissionGames }: UsersTabProps) {
  const { t } = useTranslation();
  const formatDate = useFormatDate();
  const [query, setQuery] = useState("");
  const [permissionsFor, setPermissionsFor] = useState<string | null>(null);
  const deferredQuery = useDeferredValue(query.trim().toLowerCase());
  const visible = deferredQuery
    ? accounts.filter((account) => account.email.includes(deferredQuery))
    : accounts;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-4">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("admin.users.search")}
            aria-label={t("admin.users.search")}
            className="pl-8"
          />
        </div>
        <p className="shrink-0 text-sm text-muted-foreground">
          {t("admin.users.count", { count: accounts.length })}
        </p>
      </div>

      <Table>
        <TableHeader>
          <TableRow className={rowClass}>
            <TableHead className={headCellClass}>{t("admin.users.columnPerson")}</TableHead>
            <TableHead className={cn(headCellClass, "hidden sm:table-cell")}>
              {t("admin.users.columnJoined")}
            </TableHead>
            <TableHead className={cn(headCellClass, "w-32 text-right")}>
              {t("admin.users.columnRole")}
            </TableHead>
            <TableHead className={cn(headCellClass, "w-px")}>
              <span className="sr-only">{t("admin.games.columnActions")}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {visible.map((account) => (
            <TableRow key={account.email} className={rowClass}>
              <TableCell className={cellClass}>
                <div className="flex min-w-0 items-center gap-3">
                  <UserAvatar email={account.email} className="size-8" />
                  <div className="flex min-w-0 flex-col">
                    <span className="flex items-center gap-2 truncate font-medium">
                      {displayNameFromEmail(account.email)}
                      {account.email === currentEmail && (
                        <Badge variant="secondary">{t("admin.users.you")}</Badge>
                      )}
                    </span>
                    <span className="truncate text-xs text-muted-foreground">{account.email}</span>
                  </div>
                </div>
              </TableCell>
              <TableCell className={cn(cellClass, "hidden text-muted-foreground sm:table-cell")}>
                {formatDate(account.registeredAt)}
              </TableCell>
              <TableCell className={cn(cellClass, "text-right")}>
                <RoleControl account={account} isSelf={account.email === currentEmail} />
              </TableCell>
              <TableCell className={cn(cellClass, "pl-2 text-right")}>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="text-muted-foreground"
                  aria-label={t("admin.users.permissionsFor", {
                    name: displayNameFromEmail(account.email),
                  })}
                  title={t("admin.users.permissionsFor", {
                    name: displayNameFromEmail(account.email),
                  })}
                  onClick={() => setPermissionsFor(account.email)}
                >
                  <KeyRound />
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      {visible.length === 0 && (
        <p className="py-8 text-center text-sm text-muted-foreground">
          {accounts.length === 0
            ? t("admin.users.empty")
            : t("admin.users.noMatch", { query: query.trim() })}
        </p>
      )}

      <p className="max-w-prose text-xs leading-relaxed text-muted-foreground">
        {t("admin.users.rolesNote")}
      </p>

      <GamePermissionsDialog
        email={permissionsFor ?? ""}
        games={permissionGames}
        open={permissionsFor !== null}
        onOpenChange={(open) => {
          if (!open) setPermissionsFor(null);
        }}
      />
    </div>
  );
}

function RoleControl({ account, isSelf }: { account: Account; isSelf: boolean }) {
  const { t } = useTranslation();
  const setRole = useSetAccountRole();
  const roleLabel = (role: string) => (isRole(role) ? t(`admin.roles.${role}`) : role);

  if (account.managedByEnv || isSelf) {
    return (
      <Tooltip>
        <TooltipTrigger className="inline-flex h-7 items-center gap-1.5 rounded-md pr-0 pl-2 text-sm text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <Lock className="size-3.5" />
          {roleLabel(account.role)}
        </TooltipTrigger>
        <TooltipContent side="left">
          {account.managedByEnv ? t("admin.users.lockedByEnv") : t("admin.users.lockedSelf")}
        </TooltipContent>
      </Tooltip>
    );
  }

  return (
    <Select
      value={account.role}
      items={ROLES.map((role) => ({ value: role, label: roleLabel(role) }))}
      onValueChange={(role) => {
        if (isRole(role) && role !== account.role) {
          setRole.mutate({ email: account.email, role });
        }
      }}
      disabled={setRole.isPending}
    >
      <SelectTrigger
        size="sm"
        className="ml-auto w-28"
        aria-label={t("admin.users.roleFor", { name: displayNameFromEmail(account.email) })}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end">
        {ROLES.map((role) => (
          <SelectItem key={role} value={role}>
            {roleLabel(role)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
