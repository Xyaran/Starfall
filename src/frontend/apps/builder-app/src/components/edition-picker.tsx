import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import type { RulesEdition } from "@/lib/api/sources";

// each edition's title and text: edition.<value>.title / .text
const EDITIONS: RulesEdition[] = ["2014", "2024", "mixed"];

/**
 * Which rules the character uses; a shortcut for the Sources below it (which stay adjustable).
 */
export function EditionPicker({ value, onChange }: { value: RulesEdition | null; onChange: (edition: RulesEdition) => void }) {
  const { t } = useTranslation();
  return (
    <div role="radiogroup" className="grid gap-2 sm:grid-cols-3">
      {EDITIONS.map((e) => (
        <button
          key={e}
          type="button"
          role="radio"
          aria-checked={value === e}
          onClick={() => onChange(e)}
          className={cn(
            "rounded-lg border p-3 text-left transition-colors hover:bg-muted/60",
            value === e && "border-primary bg-muted ring-2 ring-primary/40",
          )}
        >
          <div className="font-medium">{t(`edition.${e}.title`)}</div>
          <div className="text-xs text-muted-foreground">{t(`edition.${e}.text`)}</div>
        </button>
      ))}
    </div>
  );
}
