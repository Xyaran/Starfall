import { useTranslation } from "react-i18next";
import { ordinal } from "@/lib/rules/magic";

/** "1st", "2nd"… in English; "1er", "2e"… in French (for "niveau", masculine). */
export function useOrdinal() {
  const { i18n } = useTranslation();
  return (n: number) => (i18n.language.startsWith("fr") ? (n === 1 ? "1er" : `${n}e`) : ordinal(n));
}

const SCHOOLS = ["abjuration", "conjuration", "divination", "enchantment", "evocation", "illusion", "necromancy", "transmutation"] as const;
type School = (typeof SCHOOLS)[number];

/** A school of magic in the interface language (an unknown one as it is). */
export function useSchoolName() {
  const { t } = useTranslation();
  return (school: string) => {
    const key = SCHOOLS.find((s) => s === school.trim().toLowerCase()) as School | undefined;
    return key ? t(`schools.${key}`) : school;
  };
}
