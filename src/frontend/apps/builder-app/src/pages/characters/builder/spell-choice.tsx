import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useContentNames } from "@/i18n/content-names";
import { toast } from "sonner";
import { SpellBrowser, SpellCard } from "@/components/spells/spell-browser";
import { Button } from "@/components/ui/button";
import { useBuilderChoices, useChoiceOptions, useClearChoice, usePickChoice, type BuilderChoice } from "@/lib/api/builder";
import { editionOf, useCharacterSources, useSources } from "@/lib/api/sources";
import { useSpellPrintings } from "@/lib/api/spell-printings";
import { groupSpellOptions, spellPrintingKey, spellComparisonIds } from "@/lib/rules/spell-options";

export function SpellChoice({ characterId, choice }: { characterId: string; choice: BuilderChoice }) {
  const { t } = useTranslation();
  const names = useContentNames();
  const [open, setOpen] = useState(false);
  const [printings, setPrintings] = useState<Record<string, string>>({});
  const options = useChoiceOptions(characterId, choice.ruleId, open);
  const sources = useSources();
  const restricted = useCharacterSources(characterId);
  const choices = useBuilderChoices(characterId);
  const pick = usePickChoice(characterId);
  const clear = useClearChoice(characterId);
  const busy = pick.isPending || clear.isPending || choices.data?.pending;
  const edition = sources.data && restricted.data ? editionOf(restricted.data.restricted, sources.data.sources) : null;
  const otherSelections = (choices.data?.choices ?? [])
    .filter((c) => c.type === "Spell" && c.ruleId !== choice.ruleId && c.registrationId === choice.registrationId && c.selected)
    .map((c) => c.selected!);
  const comparisonIds = spellComparisonIds([...(options.data?.options ?? []), ...otherSelections]);
  const printingFacts = useSpellPrintings(comparisonIds, open);
  const identity = { sources: sources.data?.sources ?? [], facts: printingFacts.data ?? new Map() };
  const groups = groupSpellOptions(options.data?.options ?? [], edition, choice.selected?.elementId, identity);
  // Block equivalent printings only within this feature; other classes and distinct versions keep their choices.
  const learned = new Set(otherSelections.map((selected) => spellPrintingKey(selected, identity)));
  const fail = (e: Error) => toast.error(t("builder.spell.updateFailed"), { description: e.message });
  return (
    <section className="surface spell-browser p-3 sm:p-4" data-open-choice={(!choice.optional && !choice.selected) || undefined}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="font-semibold">{names.choice(choice.parentElementId, choice.name)}</h4>
          <p className="text-sm text-muted-foreground">
            {names.name(choice.parentElementId, choice.parentName)} · {t("builder.spell.level", { level: choice.level || 1 })} · {t("builder.spell.selection", { slot: choice.slot, slots: choice.slots })}
            {choice.optional ? ` · ${t("builder.spell.optional")}` : ""}
          </p>
        </div>
        <Button variant={choice.selected ? "outline" : "default"} aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? t("builder.spell.closeList") : choice.selected ? t("builder.spell.replace") : t("builder.spell.choose")}
        </Button>
      </div>
      {choice.selected ? (
        <div className="mt-3">
          <SpellCard
            entry={{
              id: choice.selected.elementId,
              name: choice.selected.name,
              source: choice.selected.source,
              status: t("builder.spell.learned"),
              action: (
                <Button
                  variant="outline"
                  disabled={!!busy}
                  onClick={() =>
                    clear.mutate(choice, { onError: fail, onSuccess: () => toast.success(t("builder.spell.removed", { spell: choice.selected!.name })) })
                  }
                >
                  {t("builder.spell.remove")}
                </Button>
              ),
            }}
          />
        </div>
      ) : (
        <p className="mt-2 text-sm text-[var(--warning)]">
          {choice.optional ? t("builder.spell.mayChoose") : t("builder.spell.mustChoose")}
        </p>
      )}
      {open && (
        <div className="mt-4 space-y-3">
          <p className="text-sm text-muted-foreground">
            {choice.selected ? t("builder.spell.replacesSelection") : ""}
            {t("builder.spell.fromBooks")}
          </p>
          {options.isLoading || printingFacts.isLoading ? (
            <p role="status">{t("builder.spell.loading")}</p>
          ) : options.error ? (
            <div role="alert">
              {t("builder.spell.loadFailed")}{" "}
              <Button variant="outline" onClick={() => options.refetch()}>
                {t("builder.spell.retry")}
              </Button>
            </div>
          ) : (
            <>
              {printingFacts.error && <p role="status">{t("builder.spell.compareFailed")}</p>}
              <SpellBrowser
                label={t("builder.spell.available")}
                entries={groups.map(({ key, option, printings: versions }) => {
                  const o = versions.find((v) => v.elementId === printings[key]) ?? option;
                  const selected = choice.selected?.elementId === o.elementId;
                  const duplicate = learned.has(spellPrintingKey(o, identity));
                  const reason = duplicate
                    ? t("builder.spell.alreadyLearned")
                    : o.eligible === false
                      ? t("builder.spell.requires", { requirement: o.prerequisite || t("builder.spell.unmetRequirement") })
                      : o.prerequisite;
                  return {
                    id: o.elementId,
                    name: o.name,
                    source: o.source,
                    sources: versions.flatMap((v) => (v.source ? [v.source] : [])),
                    figures: o.spell,
                    requirement: reason,
                    status: selected ? t("builder.spell.learned") : undefined,
                    action: (
                      <Button
                        disabled={!!busy || selected || duplicate || o.eligible === false}
                        onClick={() =>
                          pick.mutate(
                            { choice, elementId: o.elementId },
                            {
                              onError: fail,
                              onSuccess: () => {
                                toast.success(t("builder.spell.selected", { spell: o.name }), { description: t("builder.spell.useSave") });
                                setOpen(false);
                              },
                            },
                          )
                        }
                      >
                        {busy ? t("builder.spell.updating") : selected ? t("builder.spell.learned") : t("builder.spell.learn")}
                      </Button>
                    ),
                    details:
                      versions.length > 1 ? (
                        <label className="block text-sm">
                          {t("builder.spell.printing")}
                          <select value={o.elementId} onChange={(e) => setPrintings({ ...printings, [key]: e.target.value })}>
                            {versions.map((v) => (
                              <option key={v.elementId} value={v.elementId}>
                                {v.source || t("builder.spell.unspecifiedSource")}
                                {v.eligible === false ? t("builder.spell.requirementsNotMet") : ""}
                              </option>
                            ))}
                          </select>
                          <span className="text-muted-foreground">
                            {t("builder.spell.printings", { count: versions.length })}
                          </span>
                        </label>
                      ) : undefined,
                  };
                })}
              />
            </>
          )}
        </div>
      )}
    </section>
  );
}
