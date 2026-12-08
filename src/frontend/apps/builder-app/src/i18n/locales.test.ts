import { describe, expect, it } from "vitest";
import i18n, { LANGUAGES, RESOURCES, SOURCE_LANGUAGE } from "./index";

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

/** a key that holds the data's own names (looked up by code) or a term itself: written out, never a reference */
const OWN_TEXT = /^(abilities|skills|conditions|rarities|coins|coinAbbr|schools|terms)\./;
/** wordings that must not come back in French: the site says it another way */
const FRENCH_VARIANTS: [RegExp, string][] = [
  [/contenu maison/i, "« Homebrew », comme le menu"],
  [/jets? de protection/i, "« jet de sauvegarde »"],
  [/points? de coups?/i, "« points de vie »"],
  [/classe d[’']Armure/, "« classe d’armure »"],
  [/simulateurs? d[’']actions de combat/i, "« simulateur de combat », toujours par $t(terms.battleSimulator)"],
  [/calculateurs? de rencontres/i, "« calculateur de rencontre » au singulier, par $t(terms.encounterCalculator)"],
  [/\bMD\b|ma[iî]tre du donjon/i, "« MJ » (maître de jeu), toujours par $t(terms.dm)"],
  [/'/, "l’apostrophe typographique ’"],
];

describe.each(LANGUAGES)("the %s recurring terms", (language) => {
  const catalogue = (RESOURCES[language] as Record<string, Record<string, unknown>>).common;
  const terms = catalogue.terms as Record<string, string>;
  const all = keys(catalogue).map((k) => [k, lookup(catalogue, k)] as const);

  it("point only at terms that exist", () => {
    const broken = all.flatMap(([k, text]) => [...text.matchAll(/\$t\(terms\.(\w+)[,)]/g)].filter((m) => !(m[1] in terms)).map(() => k));
    expect(broken).toEqual([]);
  });

  it("are written once: a text equal to a term, whatever its case, points at it ($t(terms.x, lower))", () => {
    const texts = new Set(Object.values(terms).map((text) => text.toLowerCase()));
    expect(all.filter(([k, text]) => !OWN_TEXT.test(k) && texts.has(text.toLowerCase())).map(([k]) => k)).toEqual([]);
  });

  if (language === "fr") {
    it.each(FRENCH_VARIANTS)("never say %s (use %s)", (pattern) => {
      expect(all.filter(([, text]) => !text.startsWith("$t(") && pattern.test(text)).map(([k]) => k)).toEqual([]);
    });

    it("write MJ only in its term: everywhere else $t(terms.dm)", () => {
      expect(all.filter(([k, text]) => k !== "terms.dm" && /\bMJ\b/.test(text)).map(([k]) => k)).toEqual([]);
    });

    it("name the two tools only by their terms", () => {
      const named = /simulateur de combat|calculateur de rencontre/i;
      expect(all.filter(([k, text]) => !k.startsWith("terms.") && named.test(text)).map(([k]) => k)).toEqual([]);
    });
  }
});

describe("a reference to a term", () => {
  it("shows the term's text", () => {
    expect(i18n.t("vitals.ac", { lng: "fr" })).toBe("Classe d’armure");
    expect(i18n.t("nav.homebrew", { lng: "en" })).toBe("Homebrew");
  });

  it("shows a term in lower case where a sentence needs it", () => {
    expect(i18n.t("battle.effects.concentration", { lng: "fr" })).toBe("concentration");
    expect(i18n.t("battle.companions.hitPoints", { lng: "fr" })).toBe("points de vie");
    expect(i18n.t("builder.magic.saveDc", { lng: "en" })).toBe("Save DC");
    expect(i18n.t("campaign.fight.openCalculator", { lng: "fr" })).toBe("Ouvrir ce combat dans le calculateur de rencontre");
  });

  it("writes the language menu's label without a space before the colon", () => {
    expect(i18n.t("language.current", { lng: "fr", name: "Français" })).toBe("Langue: Français");
    expect(i18n.t("language.current", { lng: "en", name: "English" })).toBe("Language: English");
  });

  it("shows the term's text inside a sentence too", () => {
    expect(i18n.t("campaign.becomeDm.title", { lng: "fr" })).toBe("Le côté MJ est verrouillé");
  });
});
