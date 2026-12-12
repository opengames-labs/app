import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";

/** Formats ISO timestamps as a medium date (e.g. "Dec 11, 2026") in the current language. */
export function useFormatDate(): (iso: string) => string {
  const { i18n } = useTranslation();
  const formatter = useMemo(
    () => new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium" }),
    [i18n.language],
  );
  return useCallback((iso: string) => formatter.format(new Date(iso)), [formatter]);
}
