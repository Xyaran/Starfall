/**
 * The app's language. Interface texts live in locales/<language>/<namespace>.json, never in the components:
 * a component calls `useTranslation("common")` and `t("nav.characters")`.
 *
 * - English is the source language: every key exists in locales/en first, and any key a translation lacks is shown
 *   in English instead (fallbackLng), so a half-translated page still works.
 * - The language shown is the app language (chosen in the top bar's language menu, saved per browser;
 *   French until someone picks another), unless the page belongs to a character that has its own language:
 *   then the character's wins (character-language.ts).
 * - Adding a language: copy locales/en to locales/<code>, translate it, add it to LANGUAGES, LANGUAGE_NAMES and
 *   RESOURCES.
 *
 * Rules content (spells, classes, items) comes from the server in English and is not translated here: its names in
 * another language come from the server's language pack, for display only (content-names.ts).
 */
import i18n from "i18next";
import { useSyncExternalStore } from "react";
import { initReactI18next } from "react-i18next";
import enCommon from "./locales/en/common.json";
import frCommon from "./locales/fr/common.json";

export const LANGUAGES = ["fr", "en"] as const;
export type Language = (typeof LANGUAGES)[number];
/** each language by its own name, so anyone finds theirs whatever language is shown */
export const LANGUAGE_NAMES: Record<Language, string> = { fr: "Français", en: "English" };
export const SOURCE_LANGUAGE: Language = "en";
/** the app language until someone picks one */
export const DEFAULT_LANGUAGE: Language = "fr";
export const LANGUAGE_STORAGE_KEY = "starfall-language";

export const DEFAULT_NS = "common";
export const RESOURCES = {
  en: { common: enCommon },
  fr: { common: frCommon },
} as const;

export function normalizeLanguage(value: string | null | undefined): Language | null {
  return LANGUAGES.find((l) => l === value) ?? null;
}

function readSaved(): Language {
  try {
    return normalizeLanguage(localStorage.getItem(LANGUAGE_STORAGE_KEY)) ?? DEFAULT_LANGUAGE;
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

let appLanguage = readSaved();
let characterLanguage: Language | null = null;
const listeners = new Set<() => void>();

/** shows the character's language on its pages, else the app language */
function apply() {
  const shown = characterLanguage ?? appLanguage;
  if (i18n.language !== shown) i18n.changeLanguage(shown);
  listeners.forEach((listener) => listener());
}

i18n.use(initReactI18next).init({
  resources: RESOURCES,
  lng: appLanguage,
  fallbackLng: SOURCE_LANGUAGE,
  supportedLngs: LANGUAGES,
  ns: Object.keys(RESOURCES.en),
  defaultNS: DEFAULT_NS,
  // React already escapes what it renders
  interpolation: { escapeValue: false },
  returnNull: false,
});

// a term inside a sentence or a label, in the case it needs there: "$t(terms.concentration, lower)" (« concentration »),
// "$t(terms.saveDc, capital)" (« Save DC »), so the term is still written once
i18n.services.formatter?.add("lower", (value: string, lng) => value.toLocaleLowerCase(lng));
i18n.services.formatter?.add("capital", (value: string, lng) => value.charAt(0).toLocaleUpperCase(lng) + value.slice(1));
i18n.services.formatter?.add("title", (value: string, lng) => value.replace(/(^|\s)\p{Ll}/gu, (c) => c.toLocaleUpperCase(lng)));

/** the app language: saved for this browser, shown everywhere except on a character with its own language */
export function setAppLanguage(language: Language) {
  appLanguage = language;
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    /* still applies for this visit when storage is unavailable */
  }
  apply();
}

/** the language of the character whose page is open (null: none, or it follows the app) */
export function setCharacterLanguage(language: Language | null) {
  characterLanguage = language;
  apply();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** the app language and its setter, for the language pickers */
export function useAppLanguage(): [Language, (language: Language) => void] {
  return [useSyncExternalStore(subscribe, () => appLanguage), setAppLanguage];
}

if (typeof window !== "undefined") {
  // another tab picked a language
  window.addEventListener("storage", (event) => {
    if (event.key !== LANGUAGE_STORAGE_KEY) return;
    appLanguage = normalizeLanguage(event.newValue) ?? DEFAULT_LANGUAGE;
    apply();
  });
}

// screen readers, spell checking and hyphenation follow the language shown
if (typeof document !== "undefined") {
  document.documentElement.lang = i18n.language;
  i18n.on("languageChanged", (language) => (document.documentElement.lang = language));
}

export default i18n;
