import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { AuthButton, UserMenu, useSession } from "@/features/auth";
import { BackendStatusIndicator } from "@/features/health";
import { LanguageToggle } from "@/shared/i18n";
import { ModeToggle } from "@/shared/theme";

export function Navbar() {
  const { t } = useTranslation();
  const session = useSession();

  return (
    <header data-testid="navbar" className="sticky top-0 z-40">
      <nav className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link
          to="/"
          className="flex items-center gap-2 rounded-md text-sm font-semibold tracking-tight outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <img src="/logo.png" alt="" width={24} height={24} className="size-6" />
          {t("app.name")}
        </Link>
        <div className="flex items-center gap-1">
          {session ? (
            <>
              <ModeToggle />
              <UserMenu session={session} />
            </>
          ) : (
            <>
              <LanguageToggle />
              <ModeToggle />
              <AuthButton />
              <BackendStatusIndicator />
            </>
          )}
        </div>
      </nav>
    </header>
  );
}
