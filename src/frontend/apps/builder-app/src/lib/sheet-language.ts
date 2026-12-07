/**
 * The language of the PDF character sheet's printed labels: English (Aurora's own templates) or French (translated
 * copies in assets/sheet/fr/, D&D 2014 terms of the French SRD 5.1). The sheet is printed in the language the
 * interface shows: the character's own language when it has one, else the app language (i18n/). A language without
 * translated templates prints Aurora's English sheet. Only the sheet's labels change; the rules content and the
 * character's own texts stay as they are.
 */
export type SheetLanguage = "en" | "fr";

export function normalizeSheetLanguage(value: string | null | undefined): SheetLanguage {
  return value === "fr" ? "fr" : "en";
}
