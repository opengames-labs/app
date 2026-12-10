import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import commonDe from "./locales/de/common.json";
import commonEn from "./locales/en/common.json";

export const SUPPORTED_LOCALES = ["en", "de"] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

export const DEFAULT_LOCALE: SupportedLocale = "en";
export const LANGUAGE_STORAGE_KEY = "opengames-language";

export const resources = {
  en: {
    common: commonEn,
  },
  de: {
    common: commonDe,
  },
} as const;

function normalizeLocale(value: string | null | undefined): SupportedLocale | undefined {
  if (!value) {
    return undefined;
  }
  const base = value.toLowerCase().split("-")[0];
  return (SUPPORTED_LOCALES as readonly string[]).includes(base ?? "")
    ? (base as SupportedLocale)
    : undefined;
}

function resolveInitialLocale(): SupportedLocale {
  if (typeof window === "undefined") {
    return DEFAULT_LOCALE;
  }

  try {
    const stored = normalizeLocale(window.localStorage.getItem(LANGUAGE_STORAGE_KEY));
    if (stored) {
      return stored;
    }
  } catch {
    // Ignore storage failures in restricted browsing contexts.
  }

  return normalizeLocale(window.navigator.language) ?? DEFAULT_LOCALE;
}

function syncDocumentLang(locale: string): void {
  if (typeof document !== "undefined") {
    document.documentElement.lang = locale;
  }
}

export async function setLocale(locale: SupportedLocale): Promise<void> {
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, locale);
  } catch {
    // Ignore storage failures in restricted browsing contexts.
  }
  await i18n.changeLanguage(locale);
}

if (!i18n.isInitialized) {
  const initialLocale = resolveInitialLocale();

  void i18n.use(initReactI18next).init({
    resources,
    lng: initialLocale,
    fallbackLng: DEFAULT_LOCALE,
    supportedLngs: [...SUPPORTED_LOCALES],
    defaultNS: "common",
    interpolation: {
      // React already escapes rendered values.
      escapeValue: false,
    },
  });

  syncDocumentLang(initialLocale);
  i18n.on("languageChanged", syncDocumentLang);
}

export { i18n };
