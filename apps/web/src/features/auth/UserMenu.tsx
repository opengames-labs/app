import { Link } from "@tanstack/react-router";
import { Ellipsis, LogOut, ShieldCheck, Trophy } from "lucide-react";
import { useTranslation } from "react-i18next";
import { BackendStatusMenuItem } from "@/features/health";
import { UserAvatar } from "@/shared/components/user-avatar";
import { LanguageMenuSub } from "@/shared/i18n";
import { Button } from "@/shared/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";
import { displayNameFromEmail, type Session, signOut } from "./session";
import { useAccess } from "./use-access";

export function UserMenu({ session }: { session: Session }) {
  const { t } = useTranslation();
  const { can } = useAccess();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon" />}>
        <Ellipsis className="size-[1.2rem]" />
        <span className="sr-only">{t("userMenu.open")}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuGroup>
          <DropdownMenuItem render={<Link to="/profile" />} className="gap-3 px-2 py-2">
            <UserAvatar email={session.email} className="size-9" />
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-medium">{displayNameFromEmail(session.email)}</span>
              <span className="truncate text-xs text-muted-foreground">{session.email}</span>
            </span>
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem render={<Link to="/leaderboard" />} className="gap-2.5">
            <Trophy />
            {t("userMenu.leaderboard")}
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        {can("admin:access") && (
          <>
            <DropdownMenuGroup>
              <DropdownMenuItem render={<Link to="/admin" />} className="gap-2.5">
                <ShieldCheck />
                {t("userMenu.admin")}
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuGroup>
          <LanguageMenuSub />
          <BackendStatusMenuItem />
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={signOut} className="gap-2.5">
          <LogOut />
          {t("userMenu.logout")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
