import { describe, expect, it } from "vitest";
import type { SheetData } from "@/lib/api/sheet";
import { detailsValues } from "@/lib/aurora-sheet";
import { normalizeSheetLanguage } from "@/lib/sheet-language";

// the skills in the English details page's row order; each gets its own bonus so a misplaced row shows
const SKILLS = [
  "Acrobatics", "Animal Handling", "Arcana", "Athletics", "Deception", "History", "Insight", "Intimidation", "Investigation",
  "Medicine", "Nature", "Perception", "Performance", "Persuasion", "Religion", "Sleight of Hand", "Stealth", "Survival",
];
const ROWS = SKILLS.map((s) => s.toLowerCase().replace(/[^a-z]/g, ""));

function sheet(proficiency: Record<string, string> = {}): SheetData {
  return {
    story: {}, armor: {}, abilities: [], saves: [], attacks: [], attacksPerAction: 1, speeds: { walk: 30, fly: 0, climb: 0, swim: 0 }, vision: [],
    proficiencyBonus: 2,
    skills: SKILLS.map((name, i) => ({ name, calculatedBonus: i + 1, proficiency: proficiency[name] ?? "none" })),
  } as unknown as SheetData;
}

describe("the character sheet's language", () => {
  it("reads anything but French as English", () => {
    expect(normalizeSheetLanguage("fr")).toBe("fr");
    expect(normalizeSheetLanguage(null)).toBe("en");
    expect(normalizeSheetLanguage("de")).toBe("en");
  });

  it("keeps Aurora's rows in English", () => {
    const v = detailsValues(sheet());
    ROWS.forEach((row, i) => expect(v[`details_${row}_total`]).toBe(`+${i + 1}`));
  });

  it("writes each skill into the row of its French name, in French alphabetical order", () => {
    const v = detailsValues(sheet({ Arcana: "proficient", Stealth: "expertise" }), "fr");
    // every row is filled once
    expect(ROWS.map((row) => v[`details_${row}_total`]).sort()).toEqual(SKILLS.map((_, i) => `+${i + 1}`).sort());
    const bonus = (skill: string) => `+${SKILLS.indexOf(skill) + 1}`;
    // row 2 reads Arcanes, row 4 Discrétion, row 18 Tromperie
    expect(v.details_animalhandling_total).toBe(bonus("Arcana"));
    expect(v.details_animalhandling_proficiency).toBe("Yes");
    expect(v.details_athletics_total).toBe(bonus("Stealth"));
    expect(v.details_athletics_expertise).toBe("Yes");
    expect(v.details_survival_total).toBe(bonus("Deception"));
    expect(v.details_acrobatics_total).toBe(bonus("Acrobatics"));
    expect(v.details_arcana_proficiency).toBeUndefined();
  });
});
