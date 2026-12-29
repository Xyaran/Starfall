import { BrainIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { concentrationAdvantage, pendingConcentrationSaves, resolveConcentrationSave, rollSave, type Advantage, type CombatState } from "@/lib/rules/battle";
import { useTranslation } from "react-i18next";

const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

/**
 * The concentration saves a character still has to make (a hit while concentrating, from the DM or the player's own
 * damage), oldest first: roll it here (d20 + the Constitution save, with advantage or disadvantage as the player says)
 * or say how it went after rolling at the table. Kept, it goes; failed, concentration ends with what the spell does.
 * War Caster and Eldritch Mind start it on advantage. Shown in the Battle view and the play sheet.
 */
export function ConcentrationPrompt({ state, conSave, features, update }: { state: CombatState; conSave: number; features: readonly { title: string }[]; update: (change: (c: CombatState) => CombatState) => void }) {
  const { t } = useTranslation();
  const pending = pendingConcentrationSaves(state);
  const from = concentrationAdvantage(features);
  const [chosen, setChosen] = useState<Advantage | null>(null);
  const [rolled, setRolled] = useState<{ dice: number[]; d20: number; total: number } | null>(null);
  if (pending.length === 0) return null;
  const save = pending[0];
  const advantage = chosen ?? (from ? "advantage" : "normal");
  const resolve = (kept: boolean) => {
    setRolled(null);
    setChosen(null);
    update((c) => resolveConcentrationSave(c, kept));
  };
  return (
    <section role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-violet-400/60 bg-violet-500/10 p-3 text-sm">
      <BrainIcon className="size-4 text-violet-600 dark:text-violet-300" />
      <span className="font-medium">
        {t("concentration.prompt", { name: state.concentration, dc: save.dc })}
        {pending.length > 1 ? t("concentration.pending", { count: pending.length }) : ""}
      </span>
      <span className="text-muted-foreground">{t("concentration.yourSave", { bonus: signed(conSave) })}</span>
      <span className="flex-1" />
      {rolled ? (
        <>
          <span className="font-mono">
            d20 {rolled.dice.length > 1 ? `${rolled.dice.join(" / ")}, ${rolled.d20}` : rolled.d20} {signed(conSave)} = <span className="font-semibold">{rolled.total}</span>: {rolled.total >= save.dc ? t("concentration.kept") : t("concentration.lost")}
          </span>
          <Button size="sm" onClick={() => resolve(rolled.total >= save.dc)}>
            OK
          </Button>
        </>
      ) : (
        <>
          <select
            aria-label={t("concentration.how")}
            title={from && !chosen ? t("concentration.from", { from }) : undefined}
            value={advantage}
            onChange={(e) => setChosen(e.target.value as Advantage)}
            className="h-9 rounded-md border bg-transparent px-1 text-xs sm:h-8"
          >
            <option value="normal">{t("concentration.normal")}</option>
            <option value="advantage">{t("concentration.advantage")}{from ? ` (${from})` : ""}</option>
            <option value="disadvantage">{t("concentration.disadvantage")}</option>
          </select>
          <Button size="sm" variant="outline" onClick={() => setRolled(rollSave(conSave, advantage))}>
            {t("concentration.roll")}
          </Button>
          <Button size="sm" variant="outline" onClick={() => resolve(true)}>
            {t("concentration.keptIt")}
          </Button>
          <Button size="sm" variant="outline" onClick={() => resolve(false)}>
            {t("concentration.lostIt")}
          </Button>
        </>
      )}
    </section>
  );
}
