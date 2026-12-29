/**
 * The books' elements (classes, subclasses…) in the language shown, from the server's language pack
 * (GET /api/elements/language/<code>: a file in the content folder, by Aurora id, never in git).
 *
 * Display only. The server and the stored character keep element ids and the English names, so a character built in
 * French opens the same in English: never send a name from here back to the server, and never key saved data by it
 * (prepared spells are saved under the spellcasting's English name). An element the pack does not name is shown in
 * English, as the server sent it.
 */
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { apiClient } from "@/lib/api-client";
import { SOURCE_LANGUAGE } from "./index";

export interface LanguagePackEntry {
  id: string;
  auroraId: string;
  type: string;
  /** the element's name as imported (English) */
  english: string;
  name: string;
  /** a short description, plain text */
  description: string | null;
  /** the choices the element offers (Aurora's <select>s, which have no id), by their English name */
  choices?: Record<string, string> | null;
}

export interface LanguagePack {
  language: string;
  attribution: string | null;
  elements: LanguagePackEntry[];
  missing: string[];
}

/** element types whose names may appear inside a line the server wrote ("Wizard (3) / Rogue (2)", "Rogue, Thief") */
const LINE_TYPES = new Set(["Class", "SubClass", "Archetype", "Race"]);

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export interface ContentNames {
  /** an element's name: by its id, else by its English name; as it came when the pack does not have it */
  name: (id: string | null | undefined, english: string) => string;
  /** an element's short description in the language, if the pack has one */
  description: (id: string | null | undefined) => string | null;
  /** a choice's name ("Skill Proficiency (Sorcerer)"): by the element offering it, else by its English name alone */
  choice: (parentId: string | null | undefined, english: string) => string;
  /** the class, subclass and species names inside a line the server wrote in English */
  inText: (text: string) => string;
}

export const NO_NAMES: ContentNames = { name: (_id, english) => english, description: () => null, choice: (_id, english) => english, inText: (text) => text };

export function contentNames(entries: LanguagePackEntry[] | undefined): ContentNames {
  if (!entries?.length) return NO_NAMES;
  const byId = new Map(entries.map((e) => [e.id.toLowerCase(), e]));
  const byEnglish = new Map(entries.map((e) => [e.english, e]));
  // the same choice in another printing of the element (2024, a reprint) has the same English name
  const choicesByEnglish = new Map(entries.flatMap((e) => Object.entries(e.choices ?? {})));
  // longest first, so "Path of the Totem Warrior" wins over a shorter name inside it; whole words only
  const lineNames = [...new Set(entries.filter((e) => LINE_TYPES.has(e.type)).map((e) => e.english))].sort((a, b) => b.length - a.length);
  const words = lineNames.length ? new RegExp(`(?<![\\w'’])(${lineNames.map(escape).join("|")})(?![\\w'’])`, "g") : null;
  return {
    name: (id, english) => (id && byId.get(id.toLowerCase())?.name) || byEnglish.get(english)?.name || english,
    description: (id) => (id && byId.get(id.toLowerCase())?.description) || null,
    choice: (parentId, english) => (parentId && byId.get(parentId.toLowerCase())?.choices?.[english]) || choicesByEnglish.get(english) || english,
    inText: (text) => (words && text ? text.replace(words, (word) => byEnglish.get(word)?.name ?? word) : text),
  };
}

export const languagePackKey = (language: string) => ["language-pack", language] as const;

export function useLanguagePack(language: string) {
  return useQuery({
    queryKey: languagePackKey(language),
    queryFn: () => apiClient.get<LanguagePack>(`/api/elements/language/${encodeURIComponent(language)}`),
    // English is the data's own language: no pack to fetch
    enabled: language !== SOURCE_LANGUAGE,
    staleTime: Infinity,
    retry: false,
  });
}

/** An element's full description in the language shown (plain text), or null: then the English one is shown. */
export function useContentText(id: string | null): string | null {
  const { i18n } = useTranslation();
  const lng = i18n.language;
  const text = useQuery({
    queryKey: ["language-text", lng, id],
    queryFn: () => apiClient.get<{ text: string | null }>(`/api/elements/language/${encodeURIComponent(lng)}/text/${encodeURIComponent(id ?? "")}`),
    enabled: !!id && lng !== SOURCE_LANGUAGE,
    staleTime: Infinity,
    retry: false,
  });
  return lng === SOURCE_LANGUAGE ? null : (text.data?.text ?? null);
}

/** The books' names in a language (by default the one shown: the character's own on its pages, else the app's). */
export function useContentNames(language?: string): ContentNames {
  const { i18n } = useTranslation();
  const lng = language ?? i18n.language;
  const pack = useLanguagePack(lng);
  const entries = lng === SOURCE_LANGUAGE ? undefined : pack.data?.elements;
  return useMemo(() => contentNames(entries), [entries]);
}
