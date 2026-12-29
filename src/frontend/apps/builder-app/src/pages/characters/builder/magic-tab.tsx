import { AlertTriangleIcon, BookOpenIcon, CheckIcon, MoonIcon, SparklesIcon, SunriseIcon, WandSparklesIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useOrdinal } from "@/i18n/ordinal";
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { SpellBrowser, SpellCard } from "@/components/spells/spell-browser";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import type { BuilderChoice } from "@/lib/api/builder";
import { useMagic, useSaveMagic, useSpellcasting, useSpellIndex, type SpellFigures } from "@/lib/api/magic";
import { spellChoiceGroups } from "@/lib/rules/wizard-steps";
import {
  casterLevelShare,
  expended,
  isPrepared,
  longRest,
  nextLevelSummary,
  pactSlots,
  prepareProblem,
  preparedCount,
  setPactSpent,
  setSpent,
  shortRest,
  spellSlots,
  stalePrepared,
  togglePrepared,
  usesMulticlassTable,
  type Caster,
  type KnownSpell,
  type MagicState,
} from "@/lib/rules/magic";
import { cn } from "@/lib/utils";

const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);



/**
 * The character's spellcasting, like Aurora's Magic tab: first the spells to choose (the builder's spell choices,
 * from the class, the species, the background and feats), then for each spellcasting class its ability, spell attack
 * and save DC, the spells it has by level and, for classes that prepare, which are prepared today (always-prepared
 * spells do not count). Spell slots are ticked off as they are spent and come back on a rest.
 */
export function MagicTab({ characterId, spellChoices = [], renderChoice }: { characterId: string; spellChoices?: BuilderChoice[]; renderChoice?: (choice: BuilderChoice) => ReactNode }) {
  const { t } = useTranslation();
  const ord = useOrdinal();
  const { data: casting, isLoading, error: castingError } = useSpellcasting(characterId);
  const { data: magic, error: magicError } = useMagic(characterId);
  const { byId: figures } = useSpellIndex();
  const save = useSaveMagic(characterId);
  const failed = (e: Error) => toast.error(t("builder.magic.saveFailed"), { description: e.message });
  const picks = renderChoice ? <SpellPicks choices={spellChoices} renderChoice={renderChoice} /> : null;

  if (castingError || magicError) return <div className="space-y-4">{picks}<p role="alert">{t("builder.magic.loadFailed")}</p></div>;

  if (isLoading || !casting || !magic)
    return (
      <div className="spell-browser max-w-6xl space-y-5">
        {picks}
        <Spinner className="mx-auto my-8 size-5" />
      </div>
    );

  const casters = casting.casters;
  const slots = spellSlots(casters);
  const pact = pactSlots(casters);
  const change = (fn: (m: MagicState) => MagicState) => save.update(fn, failed);

  if (casters.length === 0 && casting.otherSpells.length === 0) {
    return (
      <div className="spell-browser max-w-6xl space-y-5">
        {picks}
        {spellChoices.length === 0 && (
          <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">{t("builder.magic.none")}</div>
        )}
      </div>
    );
  }

  return (
    <div className="spell-browser max-w-6xl space-y-5">
      {picks}
      {(Object.keys(slots).length > 0 || pact) && (
        <section className="surface">
          <h3 className="flex flex-wrap items-center gap-x-2 gap-y-2 border-b bg-muted/30 px-3 py-2 font-heading">
            <SparklesIcon className="size-4 text-muted-foreground" />
            {t("builder.magic.slots")}
            {usesMulticlassTable(casters) && (
              <span className="text-xs font-normal normal-case tracking-normal text-muted-foreground">
                {t("builder.magic.shared", { level: Math.min(20, casters.reduce((n, c) => n + casterLevelShare(c), 0)) })}
              </span>
            )}
            <span className="ms-auto flex gap-2">
              {pact && (
                <Button size="sm" variant="outline" onClick={() => change(shortRest)} title={t("builder.magic.pactBack")} disabled={save.isPending}>
                  <SunriseIcon /> {t("builder.magic.restorePact")}
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                disabled={save.isPending}
                onClick={() => {
                  change(longRest);
                  toast(t("builder.magic.restoring"));
                }}
              >
                <MoonIcon /> {t("builder.magic.restoreAll")}
              </Button>
            </span>
          </h3>
          <div className="divide-y">
            {Object.entries(slots).map(([level, total]) => (
              <SlotRow
                key={level}
                label={t("builder.magic.slotLevel", { ord: ord(Number(level)) })}
                busy={save.isPending}
                total={total}
                spent={expended(magic, Number(level))}
                onSpent={(n) => change((m) => setSpent(m, Number(level), n, total))}
              />
            ))}
            {pact && (
              <SlotRow
                label={t("builder.magic.pactLabel", { ord: ord(pact.level) })}
                busy={save.isPending}
                note={t("builder.magic.pactNote")}
                total={pact.count}
                spent={magic.expendedPactSlots}
                onSpent={(n) => change((m) => setPactSpent(m, n, pact.count))}
              />
            )}
          </div>
        </section>
      )}

      {casters.map((c) => (
        <CasterCard key={c.name} caster={c} magic={magic} figures={figures} proficiency={casting.proficiencyBonus} busy={save.isPending} onChange={change} />
      ))}

      {casting.otherSpells.length > 0 && (
        <section className="surface">
          <h3 className="flex flex-wrap items-baseline gap-x-2 border-b bg-muted/30 px-3 py-2 font-heading">
            <WandSparklesIcon className="size-4 self-center text-muted-foreground" />
            {t("builder.magic.other")}
            <span className="text-xs font-normal normal-case tracking-normal text-muted-foreground">{t("builder.magic.otherHint")}</span>
          </h3>
          <div className="divide-y">
            {casting.otherSpells.map((s) => (
              <SpellRow key={s.registrationId} spell={s} figures={figures?.get(s.elementId)} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

/**
 * The spells to choose, grouped by what gives them (class, species, background and feats), each a pick like the
 * Build tab's: open the list, point at (or tap ⓘ next to) a spell to read what it does, pick it.
 */
function SpellPicks({ choices, renderChoice }: { choices: BuilderChoice[]; renderChoice: (choice: BuilderChoice) => ReactNode }) {
  const { t } = useTranslation();
  const [level, setLevel] = useState("all");
  const levels = [...new Set(choices.map((c) => c.level || 1))].sort((a, b) => a - b);
  const groups = spellChoiceGroups(choices);
  const visible = spellChoiceGroups(choices.filter((c) => level === "all" || String(c.level || 1) === level));
  if (groups.length === 0) return null;
  const open = groups.reduce((n, g) => n + g.open, 0);
  return (
    <section className="surface" aria-labelledby="spell-picks">
      <h3 id="spell-picks" className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b bg-muted/30 px-3 py-2 font-heading">
        <BookOpenIcon className="size-4 text-muted-foreground" />
        {t("builder.magic.choose")}
        <span className={cn("ms-auto rounded-full px-2 py-0.5 font-sans text-xs", open > 0 ? "bg-amber-500/90 text-black" : "bg-muted text-muted-foreground")}>
          {open > 0 ? t("builder.magic.toChoose", { count: open }) : t("builder.magic.allChosen")}
        </span>
      </h3>
      <div className="space-y-4 p-3">
        <p className="text-sm text-muted-foreground" role="status">{t("builder.magic.filled", { filled: choices.filter((c) => c.selected).length, total: choices.length, open })}</p>
        <nav className="flex flex-wrap gap-2" aria-label={t("builder.magic.levelsLabel")}>
          <Button variant={level === "all" ? "default" : "outline"} aria-pressed={level === "all"} onClick={() => setLevel("all")}>{t("builder.magic.allLevels")}</Button>
          {levels.map((n) => { const remaining = choices.filter((c) => (c.level || 1) === n && !c.optional && !c.selected).length; return <Button key={n} variant={level === String(n) ? "default" : "outline"} aria-pressed={level === String(n)} onClick={() => setLevel(String(n))}>{remaining ? t("builder.magic.levelLeft", { level: n, count: remaining }) : t("builder.magic.levelDone", { level: n })}</Button>; })}
        </nav>
        {visible.map((g) => (
          <div key={g.title} className="space-y-2">
            <h4 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              {g.title}
              {g.open > 0 && <span className="text-xs text-[var(--warning)]">{t("builder.magic.open", { count: g.open })}</span>}
            </h4>
            {g.choices.map((c) => renderChoice(c))}
          </div>
        ))}
      </div>
    </section>
  );
}

/** One level's slots as boxes to tick, like on the paper sheet: ticking the third box spends three slots. */
function SlotRow({ label, note, total, spent, busy, onSpent }: { label: string; note?: string; total: number; spent: number; busy: boolean; onSpent: (spent: number) => void }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
      <span className="w-24 text-sm sm:w-36">
        {label}
        {note && <span className="block text-xs text-muted-foreground">{note}</span>}
      </span>
      <span className="flex flex-wrap gap-1.5" role="group" aria-label={t("builder.magic.slotsOf", { label })}>
        {Array.from({ length: total }, (_, i) => {
          const isSpent = i < spent;
          return (
            <button
              key={i}
              type="button"
              disabled={busy}
              aria-pressed={isSpent}
              aria-label={t(isSpent ? "builder.magic.slotSpent" : "builder.magic.slotN", { label, n: i + 1, total })}
              onClick={() => onSpent(isSpent ? i : i + 1)}
              className={cn(
                "flex size-11 items-center justify-center rounded-md border transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                isSpent ? "border-muted-foreground/40 bg-muted text-muted-foreground" : "border-primary/60 bg-primary/10 hover:bg-primary/20",
              )}
            >
              {isSpent && <CheckIcon className="size-4" />}
            </button>
          );
        })}
      </span>
      <span className="text-xs text-muted-foreground tabular-nums">
        {t("builder.magic.left", { left: total - spent, total })}
      </span>
    </div>
  );
}

function Figure({ label, value, children, warn }: { label: string; value: ReactNode; children?: ReactNode; warn?: boolean }) {
  const body = (
    <span className={cn("inline-block rounded-md border px-2 py-1 text-left", warn && "border-destructive/60", children && "hover:bg-muted/60")}>
      <span className="block text-xs leading-tight text-muted-foreground">{label}</span>
      <span className="font-semibold tabular-nums">{value}</span>
    </span>
  );
  if (!children) return body;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="rounded-md">
          {body}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 text-sm">{children}</PopoverContent>
    </Popover>
  );
}

function Breakdown({ parts, total }: { parts: [string, number][]; total: string }) {
  const { t } = useTranslation();
  return (
    <>
      {parts
        .filter(([, v], i) => i === 0 || v !== 0)
        .map(([label, v], i) => (
          <p key={label} className="flex justify-between">
            <span className="text-muted-foreground">{label}</span>
            <span className="tabular-nums">{i === 0 ? v : signed(v)}</span>
          </p>
        ))}
      <p className="mt-1 flex justify-between border-t pt-1 font-medium">
        <span>{t("builder.magic.total")}</span>
        <span className="tabular-nums">{total}</span>
      </p>
    </>
  );
}

interface Row {
  spell: KnownSpell;
  /** prepared by choice, or always prepared */
  prepared: boolean;
  /** a prepare toggle is offered */
  preparable: boolean;
  stale: boolean;
}

function CasterCard({
  caster: c,
  magic,
  figures,
  proficiency,
  busy,
  onChange,
}: {
  caster: Caster;
  magic: MagicState;
  figures: Map<string, SpellFigures> | undefined;
  proficiency: number;
  busy: boolean;
  onChange: (fn: (m: MagicState) => MagicState) => void;
}) {
  const { t } = useTranslation();
  const ord = useOrdinal();
  const { count, max } = preparedCount(c, magic);
  const stale = new Set(stalePrepared(c, magic));
  const [showAll, setShowAll] = useState(() => c.knowsWholeList && count === 0);

  const rows = useMemo(() => {
    const stale = new Set(stalePrepared(c, magic));
    const byId = new Map<string, Row>();
    for (const s of c.spells) {
      byId.set(s.elementId, { spell: s, prepared: s.kind === "always" || isPrepared(c, magic, s.elementId), preparable: c.prepares && s.kind === "spellbook", stale: false });
    }
    // a whole-list caster: every spell it may prepare, plus prepared ones that no longer fit
    const extra = c.knowsWholeList ? [...c.preparable, ...stale] : [...stale];
    for (const id of extra) {
      if (byId.has(id)) continue;
      const f = figures?.get(id);
      const spell: KnownSpell = { registrationId: id, elementId: id, name: f?.name ?? t("builder.magic.unknownSpell"), level: f?.level ?? 0, kind: "spellbook", origin: "" };
      byId.set(id, { spell, prepared: isPrepared(c, magic, id), preparable: true, stale: stale.has(id) });
    }
    return [...byId.values()].sort((a, b) => a.spell.level - b.spell.level || a.spell.name.localeCompare(b.spell.name));
  }, [c, magic, figures, t]);

  const visible = rows.filter((r) => !(c.knowsWholeList && !showAll && r.preparable && !r.prepared && !r.stale));
  const next = nextLevelSummary(c);
  const lists = c.lists.join(", ");

  return (
    <section className="surface">
      <div className="flex flex-wrap items-center gap-2 border-b bg-muted/30 px-3 py-2">
        <h3 className="me-2 flex items-center gap-2 font-heading">
          <BookOpenIcon className="size-4 text-muted-foreground" />
          {c.name}
          <span className="text-xs font-normal normal-case tracking-normal text-muted-foreground">{c.className && c.className !== c.name ? t("builder.magic.classLevel", { className: c.className, level: c.classLevel }) : t("builder.magic.levelN", { level: c.classLevel })}</span>
        </h3>
        <Figure label={t("builder.magic.ability")} value={c.ability ?? "—"} />
        <Figure label={t("builder.magic.attack")} value={signed(c.attack)}>
          <p className="mb-2 font-medium">{t("builder.magic.attackBonus")}</p>
          <Breakdown parts={[[t("builder.magic.proficiency"), proficiency], [c.ability ?? t("builder.magic.ability"), c.abilityModifier], [t("builder.magic.items"), c.attackBonus]]} total={signed(c.attack)} />
        </Figure>
        <Figure label={t("builder.magic.saveDc")} value={c.dc}>
          <p className="mb-2 font-medium">{t("builder.magic.saveDcTitle")}</p>
          <Breakdown parts={[[t("builder.magic.base"), 8], [t("builder.magic.proficiency"), proficiency], [c.ability ?? t("builder.magic.ability"), c.abilityModifier], [t("builder.magic.items"), c.dcBonus]]} total={String(c.dc)} />
        </Figure>
        {!c.knowsWholeList && <Figure label={c.spellbook ? t("builder.magic.inSpellbook") : t("builder.magic.known")} value={c.spells.filter((s) => s.level > 0 && s.kind !== "always").length} />}
        <Figure label={t("builder.magic.cantrips")} value={c.spells.filter((s) => s.level === 0).length} />
        <span className="text-sm text-muted-foreground">{t("builder.magic.edition", { edition: c.edition })}</span>
        {c.prepares && max !== null && <Figure label={t("builder.magic.prepared")} value={`${count} / ${max}`} warn={count > max} />}
      </div>

      <div className="space-y-3 p-3">
        {c.prepares && max !== null && <p role="status" className="text-sm font-medium">{t("builder.magic.preparedStatus", { count, max, remaining: Math.max(0, max - count) })}</p>}
        <p className="text-sm text-muted-foreground">
          {c.pact
            ? t("builder.magic.pactText", { ord: ord(c.pact.level) })
            : c.knowsWholeList
              ? t("builder.magic.wholeList", { lists, max: max ?? "" })
              : c.spellbook
                ? t("builder.magic.spellbookText", { max: max ?? "" })
                : t("builder.magic.knownText") + (c.allowReplace ? t("builder.magic.swap") : "")}
        </p>
        {next.length > 0 && (
          <p className="text-sm">
            <span className="text-muted-foreground">{t("builder.magic.atLevel", { className: c.className ?? c.name, level: c.nextLevel!.level })}</span>
            {next.join(", ")}
          </p>
        )}
        {stale.size > 0 && (
          <p className="flex items-center gap-2 rounded-md border border-amber-500/50 bg-amber-500/5 px-3 py-2 text-sm">
            <AlertTriangleIcon className="size-4 shrink-0 text-[var(--warning)]" />
            {t("builder.magic.staleSpells", { count: stale.size })}
          </p>
        )}
        {c.prepares && max !== null && count > max && (
          <p className="flex items-center gap-2 rounded-md border border-amber-500/50 bg-amber-500/5 px-3 py-2 text-sm">
            <AlertTriangleIcon className="size-4 shrink-0 text-[var(--warning)]" /> {t("builder.magic.tooMany", { count: count - max })}
          </p>
        )}

        {c.knowsWholeList && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-md border p-0.5" role="group" aria-label={t("builder.magic.whichLabel")}>
              {[
                [false, t("builder.magic.ready")],
                [true, t("builder.magic.allPreparable", { count: c.preparable.length })],
              ].map(([value, label]) => (
                <button
                  key={String(value)}
                  type="button"
                  aria-pressed={showAll === value}
                  onClick={() => setShowAll(value as boolean)}
                  className={cn("rounded px-2.5 py-1 text-sm", showAll === value ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground")}
                >
                  {label as string}
                </button>
              ))}
            </div>

          </div>
        )}

        <SpellBrowser label={t("builder.magic.classSpells", { name: c.name })} rules={{ edition: c.edition }} entries={visible.map((r) => {
          const problem = r.preparable && !r.prepared ? prepareProblem(c, magic, r.spell.elementId) : null;
          return { id: r.spell.elementId, name: r.spell.name, figures: { ...figures?.get(r.spell.elementId), level: r.spell.level }, source: figures?.get(r.spell.elementId)?.source,
            status: r.spell.kind === "always" ? t("builder.magic.alwaysNoLimit") : r.spell.level === 0 ? t("builder.magic.cantripNoSlot") : r.prepared ? t("builder.magic.prepared") : r.preparable ? t("builder.magic.notPrepared") : t("builder.magic.knownStatus"),
            picked: r.prepared || !r.preparable,
            requirement: r.stale ? t("builder.magic.staleRequirement") : problem,
            action: r.preparable ? <Button variant={r.prepared ? "outline" : "default"} disabled={busy || !!problem} onClick={() => { onChange((m) => togglePrepared(c, m, r.spell.elementId)); toast(t(r.prepared ? "builder.magic.nowUnprepared" : "builder.magic.nowPrepared", { spell: r.spell.name })); }}>{r.prepared ? t("builder.magic.unprepare") : t("builder.magic.prepare")}</Button> : undefined };
        })} />
      </div>
    </section>
  );
}

function SpellRow({ spell, figures }: { spell: KnownSpell; figures: SpellFigures | undefined }) {
  const { t } = useTranslation();
  return <SpellCard entry={{ id: spell.elementId, name: spell.name, figures: { ...figures, level: spell.level }, source: figures?.source, status: spell.kind === "always" ? t("builder.magic.alwaysShort") : spell.origin || t("builder.magic.knownStatus") }} />;
}
