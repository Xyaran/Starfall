import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { SpellBrowser } from "@/components/spells/spell-browser";
import { Button } from "@/components/ui/button";
import { useSpellIndex } from "@/lib/api/magic";
import { isPrepared, prepareProblem, preparedCount, togglePrepared, type Caster, type MagicState } from "@/lib/rules/magic";

/** Same cards and filters as the builder; retain the simulator's explicit DM override. */
export function PrepareSpells({ casters, magic, onChange }: { casters: Caster[]; magic: MagicState; onChange: (fn: (m: MagicState) => MagicState) => void }) {
  const { t } = useTranslation();
  const index = useSpellIndex();
  const preparing = casters.filter((c) => c.prepares);
  if (!preparing.length) return <p className="text-sm text-muted-foreground">{t("battle.prepare.notNeeded")}</p>;
  if (index.isLoading) return <p role="status">{t("battle.prepare.loading")}</p>;
  if (index.error) return <p role="alert">{t("battle.prepare.loadFailed")}</p>;
  return (
    <div className="space-y-5">
      {preparing.map((c) => {
        const { count, max } = preparedCount(c, magic);
        const always = c.spells.filter((s) => s.kind === "always").map((s) => s.elementId);
        const ids = [...new Set([...always, ...c.preparable, ...c.spells.filter((s) => s.kind === "spellbook").map((s) => s.elementId)])];
        return (
          <section key={c.name} className="space-y-3">
            <h3 className="section-heading">
              {c.name} · {c.edition}
            </h3>
            <p role="status" className="text-sm">
              {max !== null ? t("battle.prepare.countMax", { count, max, left: Math.max(0, max - count) }) : t("battle.prepare.count", { count })}
            </p>
            <SpellBrowser
              label={t("battle.prepare.preparation", { name: c.name })}
              rules={{ edition: c.edition }}
              entries={ids.flatMap((id) => {
                const known = c.spells.find((s) => s.elementId === id);
                const f = index.byId?.get(id);
                if ((known?.level ?? f?.level ?? 0) === 0) return [];
                const on = isPrepared(c, magic, id);
                const name = known?.name ?? f?.name ?? t("battle.prepare.unknown");
                const automatic = always.includes(id);
                const problem = on ? null : prepareProblem(c, magic, id);
                return [
                  {
                    id,
                    name,
                    source: f?.source,
                    figures: f,
                    status: automatic ? t("battle.prepare.always") : on ? t("battle.prepare.prepared") : t("battle.prepare.notPrepared"),
                    picked: automatic || on,
                    requirement: problem,
                    action: (
                      <Button
                        variant={on ? "outline" : "default"}
                        disabled={automatic}
                        onClick={() => {
                          if (!problem) {
                            onChange((m) => togglePrepared(c, m, id));
                            return;
                          }
                          if (max !== null && count >= max && window.confirm(`${problem}\n\n${t("battle.prepare.overConfirm", { name })}`)) {
                            onChange((m) => ({ ...m, prepared: { ...m.prepared, [c.name]: [...new Set([...(m.prepared[c.name] ?? []), id])] } }));
                            toast(t("battle.prepare.over", { name }), { description: t("battle.prepare.overHint") });
                          } else if (!(max !== null && count >= max)) toast.error(problem);
                        }}
                      >
                        {automatic ? t("battle.prepare.always") : on ? t("battle.prepare.unprepare") : problem && max !== null && count >= max ? t("battle.prepare.override") : t("battle.prepare.prepare")}
                      </Button>
                    ),
                  },
                ];
              })}
            />
          </section>
        );
      })}
    </div>
  );
}
