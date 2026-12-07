/**
 * The app's language. Interface texts live in locales/<language>/<namespace>.json, never in the components:
 * a component calls `useTranslation("common")` and `t("nav.characters")`.
 *
 * - English is the source language: every key exists in locales/en first, and any key a translation lacks is shown
 *   in English instead (fallbackLng), so a half-translated page still works.
 * - APP_LANGUAGE picks the language shown. Starfall shows French for now; a language switcher (saved per browser,
 *   like the theme) comes when a second language is wanted.
 * - Adding a language: copy locales/en to locales/<code>, translate it, add it to LANGUAGES and RESOURCES.
 *
 * Rules content (spells, classes, items) comes from the server and is not translated here.
 */
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import enCommon from "./locales/en/common.json";
import frCommon from "./locales/fr/common.json";

export const LANGUAGES = ["en", "fr"] as const;
export type Language = (typeof LANGUAGES)[number];
export const SOURCE_LANGUAGE: Language = "en";
export const APP_LANGUAGE: Language = "fr";

export const DEFAULT_NS = "common";
export const RESOURCES = {
  en: { common: enCommon },
  fr: { common: frCommon },
} as const;

i18n.use(initReactI18next).init({
  resources: RESOURCES,
  lng: APP_LANGUAGE,
  fallbackLng: SOURCE_LANGUAGE,
  supportedLngs: LANGUAGES,
  ns: Object.keys(RESOURCES.en),
  defaultNS: DEFAULT_NS,
  // React already escapes what it renders
  interpolation: { escapeValue: false },
  returnNull: false,
});

// screen readers, spell checking and hyphenation follow the language shown
if (typeof document !== "undefined") {
  document.documentElement.lang = i18n.language;
  i18n.on("languageChanged", (language) => (document.documentElement.lang = language));
}

export default i18n;
