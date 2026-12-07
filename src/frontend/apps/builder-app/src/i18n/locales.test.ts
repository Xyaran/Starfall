import { describe, expect, it } from "vitest";
import { LANGUAGES, RESOURCES, SOURCE_LANGUAGE } from "./index";

/** every key of a catalogue, as "nav.characters" */
function keys(value: unknown, prefix = ""): string[] {
  if (typeof value !== "object" || value === null) return [prefix];
  return Object.entries(value).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}
/** a plural form's key without its suffix (each language has its own forms: French adds _many) */
const PLURAL = /_(zero|one|two|few|many|other)$/;
const base = (key: string) => key.replace(PLURAL, "");
/** the text at "nav.characters" */
function lookup(catalogue: unknown, key: string): string {
  const value = key.split(".").reduce<unknown>((o, p) => (o as Record<string, unknown>)[p], catalogue);
  return typeof value === "string" ? value : "";
}

const source = RESOURCES[SOURCE_LANGUAGE] as Record<string, unknown>;

describe.each(LANGUAGES.filter((l) => l !== SOURCE_LANGUAGE))("the %s catalogues", (language) => {
  const catalogue = RESOURCES[language] as Record<string, unknown>;

  it("have every namespace of the English ones", () => {
    expect(Object.keys(catalogue).sort()).toEqual(Object.keys(source).sort());
  });

  it.each(Object.keys(source))("translate every English key of %s, and no other", (ns) => {
    const expected = [...new Set(keys(source[ns]).map(base))].sort();
    const actual = [...new Set(keys(catalogue[ns]).map(base))].sort();
    expect({ missing: expected.filter((k) => !actual.includes(k)), unknown: actual.filter((k) => !expected.includes(k)) }).toEqual({ missing: [], unknown: [] });
  });

  it.each(Object.keys(source))("keep the {{placeholders}} of every key of %s", (ns) => {
    const english = new Map(keys(source[ns]).map((k) => [k, lookup(source[ns], k)]));
    for (const k of keys(catalogue[ns])) {
      const text = lookup(catalogue[ns], k);
      const placeholders = (s: string) => [...s.matchAll(/\{\{\s*(\w+)/g)].map((m) => m[1]).sort();
      const original = english.get(k) ?? english.get(`${base(k)}_other`) ?? english.get(base(k)) ?? "";
      expect(placeholders(text), `${ns}:${k}`).toEqual(placeholders(original));
    }
  });
});
