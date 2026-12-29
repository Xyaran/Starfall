import { useTranslation } from "react-i18next";
import i18n from "@/i18n";
import { COIN_KINDS, formatCoins, type CoinKind, type Coins } from "@/lib/rules/ledger";
import type { Defenses } from "@/lib/rules/defenses";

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

const RARITY_KEYS = { common: "common", uncommon: "uncommon", rare: "rare", "very rare": "veryRare", legendary: "legendary", artifact: "artifact" } as const;

/** A magic item's rarity in the interface language (an unknown one as it is). */
export function useRarityName() {
  const { t } = useTranslation();
  return (rarity: string) => {
    const r = rarity.trim().toLowerCase();
    return r in RARITY_KEYS ? t(`rarities.${RARITY_KEYS[r as keyof typeof RARITY_KEYS]}`) : rarity;
  };
}

/** Coins written in the interface language: "12 po 5 pa" in French, "12 gp 5 sp" in English. */
export function useCoinFormat() {
  const { t, i18n } = useTranslation();
  const abbr = Object.fromEntries(COIN_KINDS.map((k) => [k, t(`coinAbbr.${k}`)])) as Record<CoinKind, string>;
  return { format: (c: Coins, signed = false) => formatCoins(c, signed, abbr, i18n.language), abbr: (k: CoinKind) => abbr[k] };
}

/** A creature's defenses in words, as a sheet lists them (lib/rules/defenses), in the interface language. */
export function useDefenseWords() {
  const { t } = useTranslation();
  return ({ resistances, immunities, vulnerabilities }: Defenses) => [
    ...(resistances.length ? [t("battle.header.resists", { list: resistances.join(", ") })] : []),
    ...(immunities.length ? [t("battle.header.immune", { list: immunities.join(", ") })] : []),
    ...(vulnerabilities.length ? [t("battle.header.vulnerable", { list: vulnerabilities.join(", ") })] : []),
  ];
}

/** A condition's name in the interface language, outside a component (messages and the fight's history). */
export function conditionName(name: string): string {
  const key = conditionKeyOf(name);
  return key ? i18n.t(`conditions.${key}.name`) : name;
}
