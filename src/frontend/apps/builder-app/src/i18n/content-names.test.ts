import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { contentNames, NO_NAMES, type LanguagePackEntry } from "./content-names";

// what GET /api/elements/language/fr answers for a pack naming a few Player's Handbook classes and subclasses
const entry = (id: string, type: string, english: string, name: string, description: string | null = null): LanguagePackEntry => ({
  id, auroraId: `ID_${english.toUpperCase().replace(/\W+/g, "_")}`, type, english, name, description,
});
const PACK = [
  entry("52F0BC43-7D61-595F-A0BC-94BA334D9F85", "Class", "Druid", "Druide", "Gardien de la nature."),
  entry("00000000-0000-5000-8000-000000000002", "Class", "Rogue", "Roublard"),
  entry("00000000-0000-5000-8000-000000000003", "Class", "Fighter", "Guerrier"),
  entry("00000000-0000-5000-8000-000000000004", "SubClass", "Thief", "Voleur"),
  entry("00000000-0000-5000-8000-000000000005", "SubClass", "Path of the Totem Warrior", "Voie du guerrier totem"),
  entry("00000000-0000-5000-8000-000000000006", "SubClass", "Warrior", "Combattant"),
];

describe("the books' names from a language pack", () => {
  const names = contentNames(PACK);

  it("name an element by its id, whatever the case of the id", () => {
    expect(names.name("52f0bc43-7d61-595f-a0bc-94ba334d9f85", "Druid")).toBe("Druide");
    expect(names.description("52F0BC43-7D61-595F-A0BC-94BA334D9F85")).toBe("Gardien de la nature.");
  });

  it("name an element the pack has under another id (the same class in another printing) by its English name", () => {
    expect(names.name("ffffffff-0000-5000-8000-000000000000", "Rogue")).toBe("Roublard");
    expect(names.name(null, "Fighter")).toBe("Guerrier");
    expect(names.description("ffffffff-0000-5000-8000-000000000000")).toBeNull();
  });

  it("leave what the pack does not name in English, as the server sent it", () => {
    expect(names.name("ffffffff-0000-5000-8000-000000000001", "Blood Hunter")).toBe("Blood Hunter");
    expect(NO_NAMES.name("52F0BC43-7D61-595F-A0BC-94BA334D9F85", "Druid")).toBe("Druid");
    expect(contentNames(undefined).inText("Druid 3")).toBe("Druid 3");
  });

  it("translate the class and subclass names inside a line the server wrote, whole names only, longest first", () => {
    expect(names.inText("Fighter (3) / Rogue (2) /")).toBe("Guerrier (3) / Roublard (2) /");
    expect(names.inText("Level 5 Human Rogue, Thief")).toBe("Level 5 Human Roublard, Voleur");
    expect(names.inText("Barbarian 3, Path of the Totem Warrior")).toBe("Barbarian 3, Voie du guerrier totem");
    expect(names.inText("Rogues and Thieves' Cant")).toBe("Rogues and Thieves' Cant");
  });

  it("name a choice by the element that offers it, then by its English name alone, else leave it in English", () => {
    const withChoices = contentNames([
      ...PACK,
      { ...entry("00000000-0000-5000-8000-000000000007", "Class", "Sorcerer", "Ensorceleur"), choices: { "Skill Proficiency (Sorcerer)": "Compétences (Ensorceleur)" } },
    ]);
    expect(withChoices.choice("00000000-0000-5000-8000-000000000007", "Skill Proficiency (Sorcerer)")).toBe("Compétences (Ensorceleur)");
    expect(withChoices.choice(null, "Skill Proficiency (Sorcerer)")).toBe("Compétences (Ensorceleur)");
    expect(withChoices.choice("00000000-0000-5000-8000-000000000002", "Skill Proficiency (Rogue)")).toBe("Skill Proficiency (Rogue)");
    expect(NO_NAMES.choice("00000000-0000-5000-8000-000000000007", "Skill Proficiency (Sorcerer)")).toBe("Skill Proficiency (Sorcerer)");
  });
});

/**
 * A character built in French must open the same in English: the server stores element ids and its own English copy
 * of each name, and the web app sends ids. The pack's names are for showing only, so nothing that talks to the server
 * or computes the rules may use them.
 */
describe("the language pack is display only", () => {
  const src = fileURLToPath(new URL("..", import.meta.url));
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? files(path) : /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
    });

  it("is never used by the API calls, the rules or the stored data's models", () => {
    const users = files(join(src, "lib")).filter((f) => readFileSync(f, "utf8").includes("content-names"));
    expect(users.map((f) => f.slice(src.length))).toEqual([]);
  });
});
