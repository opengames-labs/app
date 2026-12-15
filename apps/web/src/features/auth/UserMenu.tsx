import { Ellipsis, LogOut } from "lucide-react";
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

export function UserMenu({ session }: { session: Session }) {
  const { t } = useTranslation();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon" />}>
        <Ellipsis className="size-[1.2rem]" />
        <span className="sr-only">{t("userMenu.open")}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <div className="flex items-center gap-3 px-2 py-2 text-sm">
          <UserAvatar email={session.email} className="size-9" />
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-medium">{displayNameFromEmail(session.email)}</span>
            <span className="truncate text-xs text-muted-foreground">{session.email}</span>
          </span>
        </div>
        <DropdownMenuSeparator />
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
