/**
 * The language of the PDF character sheet's printed labels: English (Aurora's own templates) or French (translated
 * copies in assets/sheet/fr/, D&D 2014 terms of the French SRD 5.1). Only the sheet's labels change; the app, the
 * rules content and the character's own texts stay as they are. Saved per browser, like the measurement units.
 */
import { useEffect, useState } from "react";

export type SheetLanguage = "en" | "fr";
export const SHEET_LANGUAGES = ["en", "fr"] as const;
export const SHEET_LANGUAGE_STORAGE_KEY = "starfall-sheet-language";
// this tab's own changes (a "storage" event only reaches the other tabs)
const CHANGED = "starfall-sheet-language-changed";

/** the sheet language of a character that has its own interface language (i18n/character-language), else null */
export function characterSheetLanguage(story: Record<string, string> | undefined): SheetLanguage | null {
  const language = story?.interfaceLanguage;
  return language === "fr" || language === "en" ? language : null;
}

export function normalizeSheetLanguage(value: string | null | undefined): SheetLanguage {
  return value === "fr" ? "fr" : "en";
}

function read(): SheetLanguage {
  try {
    return normalizeSheetLanguage(localStorage.getItem(SHEET_LANGUAGE_STORAGE_KEY));
  } catch {
    return "en";
  }
}

export function useSheetLanguage(): [SheetLanguage, (language: SheetLanguage) => void] {
  const [language, update] = useState<SheetLanguage>(read);
  useEffect(() => {
    const storage = (event: StorageEvent) => {
      if (event.key === SHEET_LANGUAGE_STORAGE_KEY) update(normalizeSheetLanguage(event.newValue));
    };
    const local = (event: Event) => update((event as CustomEvent<SheetLanguage>).detail);
    window.addEventListener("storage", storage);
    window.addEventListener(CHANGED, local);
    return () => {
      window.removeEventListener("storage", storage);
      window.removeEventListener(CHANGED, local);
    };
  }, []);
  function set(next: SheetLanguage) {
    try {
      localStorage.setItem(SHEET_LANGUAGE_STORAGE_KEY, next);
    } catch {
      /* still applies for this visit when storage is unavailable */
    }
    window.dispatchEvent(new CustomEvent(CHANGED, { detail: next }));
  }
  return [language, set];
}
