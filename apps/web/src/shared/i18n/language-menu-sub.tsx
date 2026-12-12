import { Languages } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/shared/ui/dropdown-menu";
import { SUPPORTED_LOCALES, type SupportedLocale, setLocale } from "./i18n";

/** Language picker as a submenu, for use inside another dropdown menu. */
export function LanguageMenuSub() {
  const { t, i18n } = useTranslation();

  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger className="gap-2.5">
        <Languages />
        {t("language.label")}
        <span className="ml-auto text-xs text-muted-foreground">
          {t(`language.${(i18n.resolvedLanguage ?? "en") as SupportedLocale}`)}
        </span>
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <DropdownMenuRadioGroup
          value={i18n.resolvedLanguage}
          onValueChange={(locale) => void setLocale(locale as SupportedLocale)}
        >
          {SUPPORTED_LOCALES.map((locale) => (
            <DropdownMenuRadioItem key={locale} value={locale}>
              {t(`language.${locale}`)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}
