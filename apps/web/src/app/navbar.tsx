import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { LanguageToggle } from "@/shared/i18n";
import { ModeToggle } from "@/shared/theme";

export function Navbar() {
  const { t } = useTranslation();

  return (
    <header data-testid="navbar" className="sticky top-0 z-40">
      <nav className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link
          to="/"
          className="flex items-center gap-2 rounded-md text-sm font-semibold tracking-tight outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <img
            src="/favicon-light.svg"
            alt=""
            width={24}
            height={24}
            className="size-6 dark:hidden"
          />
          <img
            src="/favicon-dark.svg"
            alt=""
            width={24}
            height={24}
            className="hidden size-6 dark:block"
          />
          {t("app.name")}
        </Link>
        <div className="flex items-center gap-1">
          <LanguageToggle />
          <ModeToggle />
        </div>
      </nav>
    </header>
  );
}
