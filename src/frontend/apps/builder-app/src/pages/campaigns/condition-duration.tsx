import { Input } from "@/components/ui/input";
import { isConcentrating, type Combatant, type DurationChoice } from "@/lib/rules/encounter";
import { useTranslation } from "react-i18next";

const SELECT = "h-9 rounded-md border bg-transparent px-1 text-xs text-muted-foreground sm:h-7";

/**
 * How long the condition the DM is about to put on a creature lasts: until taken off, a number of rounds, the start or
 * end of a creature's next turn (its own, or whoever caused it), or while a creature concentrates; and whether a save
 * at the end of its turns ends it, so the page reminds the DM.
 */
export function ConditionDuration({ on, creatures, value, onChange }: { on: Combatant; creatures: Combatant[]; value: DurationChoice; onChange: (d: DurationChoice) => void }) {
  const { t } = useTranslation();
  const turns = value.kind === "rounds" || value.kind === "start" || value.kind === "end";
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <select aria-label={t("duration.howLong", { name: on.name })} value={value.kind} onChange={(e) => onChange({ ...value, kind: e.target.value as DurationChoice["kind"] })} className={SELECT}>
        <option value="">{t("duration.untilTaken")}</option>
        <option value="rounds">{t("duration.rounds")}</option>
        <option value="start">{t("duration.start")}</option>
        <option value="end">{t("duration.end")}</option>
        {creatures.filter((c) => isConcentrating(c)).map((c) => (
          <option key={c.id} value={`conc:${c.id}`}>
            {t("duration.while", { name: c.name })}
          </option>
        ))}
      </select>
      {value.kind === "rounds" && (
        <Input
          aria-label={t("duration.roundsOf", { name: on.name })}
          title={t("duration.minute")}
          inputMode="numeric"
          value={value.rounds || ""}
          onChange={(e) => onChange({ ...value, rounds: Number(e.target.value.replace(/\D/g, "").slice(0, 4)) || 0 })}
          className="h-9 w-14 text-center text-xs sm:h-7"
        />
      )}
      {turns && (
        <select aria-label={t("duration.whose", { name: on.name })} value={value.of} onChange={(e) => onChange({ ...value, of: e.target.value })} className={SELECT}>
          <option value="">{t("duration.own")}</option>
          {creatures.filter((c) => c.id !== on.id).map((c) => (
            <option key={c.id} value={c.id}>
              {t("duration.turnsOf", { name: c.name })}
            </option>
          ))}
        </select>
      )}
      <label className="inline-flex h-9 items-center gap-1 text-xs text-muted-foreground sm:h-7" title={t("duration.saveHint")}>
        <input type="checkbox" checked={value.save} onChange={(e) => onChange({ ...value, save: e.target.checked })} className="size-4 accent-violet-500" /> {t("duration.save")}
      </label>
    </span>
  );
}
