import { describe, expect, it } from "vitest";
import { characterIdOf, characterLanguageOf } from "./character-language";
import { normalizeLanguage } from "./index";
import { characterSheetLanguage } from "@/lib/sheet-language";

const ID = "3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90";

describe("the character a page belongs to", () => {
  it.each([`/characters/${ID}`, `/characters/${ID}/sheet`, `/characters/${ID}/play`, `/characters/${ID}/builder`, `/battle/${ID}`])("%s", (path) => {
    expect(characterIdOf(path)).toBe(ID);
  });

  it.each(["/", "/characters", "/characters/create", "/battle", `/campaigns/${ID}`, `/characters/${ID}x`])("none on %s", (path) => {
    expect(characterIdOf(path)).toBeNull();
  });
});

describe("a character's language", () => {
  it("is the one saved in its story", () => {
    expect(characterLanguageOf({ fields: { interfaceLanguage: "en" } })).toBe("en");
  });

  it("follows the app when none or an unknown one is saved", () => {
    expect(characterLanguageOf({ fields: {} })).toBeNull();
    expect(characterLanguageOf({ fields: { interfaceLanguage: "klingon" } })).toBeNull();
    expect(characterLanguageOf(undefined)).toBeNull();
    expect(normalizeLanguage(null)).toBeNull();
  });

  it("chooses its PDF sheet's language", () => {
    expect(characterSheetLanguage({ interfaceLanguage: "fr" })).toBe("fr");
    expect(characterSheetLanguage({ interfaceLanguage: "en" })).toBe("en");
    expect(characterSheetLanguage({})).toBeNull();
  });
});
