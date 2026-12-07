import { useTranslation } from "react-i18next";

const ABILITY_KEYS = ["STR", "DEX", "CON", "INT", "WIS", "CHA"] as const;
type AbilityKey = (typeof ABILITY_KEYS)[number];
const SKILL_KEYS = [
  "acrobatics", "animal-handling", "arcana", "athletics", "deception", "history", "insight", "intimidation", "investigation",
  "medicine", "nature", "perception", "performance", "persuasion", "religion", "sleight-of-hand", "stealth", "survival",
] as const;
type SkillKey = (typeof SKILL_KEYS)[number];

const abilityKeyOf = (abbreviation: string): AbilityKey | null => ABILITY_KEYS.find((k) => k === abbreviation.toUpperCase()) ?? null;
const skillKeyOf = (name: string): SkillKey | null => {
  const slug = name.trim().toLowerCase().replace(/[^a-z]+/g, "-");
  return SKILL_KEYS.find((k) => k === slug) ?? null;
};

/**
 * The rules' fixed terms (abilities, skills) in the interface language. Names come from the server in English;
 * an unknown one (homebrew) is shown as it came.
 */
export function useGameTerms() {
  const { t } = useTranslation();
  return {
    ability: (abbreviation: string, fallback: string) => {
      const key = abilityKeyOf(abbreviation);
      return key ? t(`abilities.${key}.name`) : fallback;
    },
    abilityAbbr: (abbreviation: string) => {
      const key = abilityKeyOf(abbreviation);
      return key ? t(`abilities.${key}.abbr`) : abbreviation;
    },
    skill: (name: string) => {
      const key = skillKeyOf(name);
      return key ? t(`skills.${key}`) : name;
    },
  };
}

const CONDITION_KEYS = [
  "blinded", "charmed", "deafened", "frightened", "grappled", "incapacitated", "invisible", "paralyzed", "petrified",
  "poisoned", "prone", "restrained", "stunned", "unconscious",
] as const;
type ConditionKey = (typeof CONDITION_KEYS)[number];
const conditionKeyOf = (name: string): ConditionKey | null => CONDITION_KEYS.find((k) => k === name.trim().toLowerCase()) ?? null;

/** The conditions (Blinded, Prone…) in the interface language; the rules keep their English names as keys. */
export function useConditionTerms() {
  const { t } = useTranslation();
  return {
    name: (name: string) => {
      const key = conditionKeyOf(name);
      return key ? t(`conditions.${key}.name`) : name;
    },
    effect: (name: string, fallback: string) => {
      const key = conditionKeyOf(name);
      return key ? t(`conditions.${key}.effect`) : fallback;
    },
  };
}
