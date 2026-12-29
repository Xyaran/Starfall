/**
 * The DM's difficulty check for an encounter: tick the characters and creatures that take part, try more before
 * adding them (Compendium or homebrew creatures by name, or any creature by challenge rating; other characters, or
 * a character of a given level), and see how hard it is by the 2014 and the 2024 Dungeon Master's Guide. Apart from
 * those, an optional estimate that also weighs the magic items the characters carry; it is not from either book.
 */
import { useTranslation } from "react-i18next";
import { useQueries, useQuery } from "@tanstack/react-query";
import { BookOpenIcon, ChevronDownIcon, PlusIcon, ScaleIcon, SwordsIcon, XIcon } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";
import type { CharacterListItem } from "@/lib/api/builder";
import type { PartyMember } from "@/lib/api/campaigns";
import { chunkUrl, sourceOfKey } from "@/lib/lore/data";
import type { LoreMeta } from "@/lib/lore/types";
import type { Combatant } from "@/lib/rules/encounter";
import {
  CHALLENGE_RATINGS,
  crXp,
  difficulty2014,
  difficulty2024,
  normalizeCr,
  type Result2014,
  type Result2024,
} from "@/lib/rules/encounter-difficulty";
import type { HomebrewMonster } from "@/lib/rules/homebrew";
import { cn } from "@/lib/utils";
import type { FightAddition } from "./fight-adders";
import { ItemEstimateList, ItemWeights } from "./item-estimate";
import { useItemEstimate } from "./use-item-estimate";
import { randomToken } from "@/lib/id";

const CompendiumPicker = lazy(() => import("@/components/lore/compendium-picker").then((m) => ({ default: m.CompendiumPicker })));


/** A creature tried before it is in the fight: a Compendium or homebrew one by name, or any creature by challenge rating. */
interface Tried {
  id: string;
  count: number;
  cr?: string;
  link?: { category: "bestiary" | "homebrew"; key: string; name: string };
}

/** A character counted who isn't in the campaign's party: another of the server's characters, or one by level only. */
interface Guest {
  id: string;
  name: string;
  level: number;
  characterId?: string;
}

const newKey = () => randomToken(11);
/**
 * The challenge rating of each linked creature that has one (in the fight or tried): from its Compendium entry, or
 * its homebrew stat block. Keyed by the item's id.
 */
function useLinkedCrs(
  meta: LoreMeta | undefined,
  monsters: { id: string; link?: { category: string; key: string } | null }[],
  homebrew: HomebrewMonster[] | undefined,
): { crs: Map<string, string>; reading: Set<string> } {
  const sources = [...new Set(monsters.filter((c) => c.link?.category === "bestiary").map((c) => sourceOfKey(c.link!.key)))];
  const chunks = useQueries({
    queries: sources.map((source) => ({
      // the same cache entry the stat blocks use
      queryKey: ["lore", meta?.version, "chunk", "bestiary", source],
      queryFn: async () => {
        const response = await fetch(chunkUrl(meta!, "bestiary", source));
        if (!response.ok) throw new Error(`The Compendium's ${source} creatures did not load.`);
        return (await response.json()) as { entries: Record<string, Record<string, unknown>> };
      },
      enabled: !!meta,
      staleTime: Infinity,
    })),
  });
  // a handful of creatures: worked out on every render, no memo needed
  {
    const crs = new Map<string, string>();
    // the creatures whose book is still loading: their CR shows soon, no picker meanwhile
    const reading = new Set<string>();
    for (const c of monsters) {
      let cr: string | null = null;
      if (c.link?.category === "bestiary") {
        const chunk = chunks[sources.indexOf(sourceOfKey(c.link.key))];
        cr = normalizeCr(chunk?.data?.entries[c.link.key]?.cr);
        if (meta && !chunk?.data && !chunk?.error) reading.add(c.id);
      } else if (c.link?.category === "homebrew") {
        cr = normalizeCr(homebrew?.find((m) => m.id === c.link?.key)?.cr);
      }
      if (cr) crs.set(c.id, cr);
    }
    return { crs, reading };
  }
}

function Tick({ on, onChange, children, title }: { on: boolean; onChange: (on: boolean) => void; children: React.ReactNode; title?: string }) {
  return (
    <label
      title={title}
      className={cn(
        "inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-md border px-2.5 text-sm sm:min-h-8",
        on ? "border-primary/60 bg-primary/10" : "text-muted-foreground",
      )}
    >
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="size-4 accent-current" />
      {children}
    </label>
  );
}

function CrSelect({ value, onChange, label, placeholder }: { value: string; onChange: (cr: string) => void; label: string; placeholder?: string }) {
  const { t } = useTranslation();
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="h-9 rounded-md border bg-background px-1.5 text-sm sm:h-8">
      <option value="">{placeholder ?? t("campaign.difficulty.crPlaceholder")}</option>
      {CHALLENGE_RATINGS.map((cr) => (
        <option key={cr} value={cr}>
          {t("campaign.fight.cr", { cr })}
        </option>
      ))}
    </select>
  );
}

const TONE: Record<string, string> = {
  Trivial: "bg-muted text-muted-foreground",
  Easy: "bg-emerald-600/15 text-emerald-800 dark:text-emerald-200",
  Low: "bg-emerald-600/15 text-emerald-800 dark:text-emerald-200",
  Medium: "bg-amber-500/20 text-amber-800 dark:text-amber-300",
  Moderate: "bg-amber-500/20 text-amber-800 dark:text-amber-300",
  Hard: "bg-orange-600/20 text-orange-800 dark:text-orange-300",
  High: "bg-orange-600/20 text-orange-800 dark:text-orange-300",
  Deadly: "bg-red-600/20 text-red-800 dark:text-red-300",
  "Beyond High": "bg-red-600/20 text-red-800 dark:text-red-300",
};

const RATING_KEYS = { Trivial: "trivial", Easy: "easy", Low: "low", Medium: "medium", Moderate: "moderate", Hard: "hard", High: "high", Deadly: "deadly", "Beyond High": "beyondHigh" } as const;
const useRating = () => {
  const { t } = useTranslation();
  return (rating: string) => (rating in RATING_KEYS ? t(`campaign.difficulty.ratings.${RATING_KEYS[rating as keyof typeof RATING_KEYS]}`) : rating);
};
const useFmt = () => {
  const { i18n } = useTranslation();
  return (n: number) => n.toLocaleString(i18n.language === "fr" ? "fr-CA" : "en-US");
};

function Results({ r14, r24, heading }: { r14: Result2014 | null; r24: Result2024 | null; heading?: string }) {
  const { t } = useTranslation();
  const rating = useRating();
  const fmt = useFmt();
  if (!r14 || !r24) return null;
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <div className="rounded-md border p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{heading ? `${heading} · ` : ""}{t("campaign.difficulty.rules", { year: 2014 })}</span>
          <span className={cn("rounded-full px-2 py-0.5 text-sm font-semibold", TONE[r14.rating])}>{rating(r14.rating)}</span>
        </div>
        <p className="mt-1 text-sm tabular-nums">
          {fmt(r14.xp)} {t("campaign.difficulty.xp")} × {r14.multiplier} = <strong>{fmt(r14.adjusted)}</strong> {t("campaign.difficulty.adjusted")}
        </p>
        <p className="text-xs text-muted-foreground tabular-nums">
          {rating("Easy")} {fmt(r14.thresholds.easy)} · {rating("Medium")} {fmt(r14.thresholds.medium)} · {rating("Hard")} {fmt(r14.thresholds.hard)} · {rating("Deadly")} {fmt(r14.thresholds.deadly)}
        </p>
      </div>
      <div className="rounded-md border p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{heading ? `${heading} · ` : ""}{t("campaign.difficulty.rules", { year: 2024 })}</span>
          <span className={cn("rounded-full px-2 py-0.5 text-sm font-semibold", TONE[r24.rating])}>{rating(r24.rating)}</span>
        </div>
        <p className="mt-1 text-sm tabular-nums">
          <strong>{fmt(r24.xp)}</strong> {t("campaign.difficulty.noMultiplier")}
        </p>
        <p className="text-xs text-muted-foreground tabular-nums">
          {t("campaign.difficulty.budgets")} {rating("Low")} {fmt(r24.budgets.low)} · {rating("Moderate")} {fmt(r24.budgets.moderate)} · {rating("High")} {fmt(r24.budgets.high)}
        </p>
      </div>
    </div>
  );
}

export function EncounterDifficulty({
  party,
  combatants,
  homebrew,
  meta,
  onAdd,
  noParty,
}: {
  party: PartyMember[];
  combatants: Combatant[];
  homebrew?: HomebrewMonster[];
  meta?: LoreMeta;
  /** puts tried creatures into the fight in one save; resolves with the positions in the list that went in */
  onAdd?: (list: FightAddition[]) => Promise<number[]>;
  /** shown when there is no one to tick */
  noParty?: string;
}) {
  const { t } = useTranslation();
  const members = party.filter((p) => !p.missing);
  const inFight = new Set(combatants.filter((c) => c.kind === "pc" && c.characterId).map((c) => c.characterId!));
  const monsters = combatants.filter((c) => c.kind !== "pc");
  // who counts: the characters in the fight, or the whole party before anyone is added
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const chosen = picked ?? (inFight.size > 0 ? inFight : new Set(members.map((m) => m.characterId)));
  const [levels, setLevels] = useState<Record<string, number>>({});
  const [guests, setGuests] = useState<Guest[]>([]);
  const [left, setLeft] = useState<Set<string>>(new Set());
  const [crs, setCrs] = useState<Record<string, string>>({});
  const [tried, setTried] = useState<Tried[]>([]);
  const [plan, setPlan] = useState({ cr: "", count: 1, homebrew: "" });
  // the count as typed (it may be empty for a moment); plan.count keeps the last good number
  const [countText, setCountText] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [picking, setPicking] = useState(false);
  const [estimate, setEstimate] = useState(false);
  const known = useLinkedCrs(meta, [...monsters, ...tried.filter((x) => x.link)], homebrew);

  const team = [
    ...members.filter((m) => chosen.has(m.characterId)).map((m) => ({ characterId: m.characterId, name: m.name, level: m.level ?? levels[m.characterId] ?? null, real: true })),
    ...guests.map((g) => ({ characterId: g.characterId ?? `guest:${g.id}`, name: g.name, level: g.level || null, real: !!g.characterId })),
  ];
  const crOf = (id: string) => known.crs.get(id) ?? normalizeCr(crs[id]);
  const foes = [
    ...monsters.filter((c) => !left.has(c.id)).map((c) => ({ id: c.id, name: c.name, label: c.link?.name ?? c.name, cr: crOf(c.id), count: 1 })),
    ...tried.map((x) => ({ id: x.id, name: x.link?.name ?? t("campaign.fight.cr", { cr: x.cr }), label: x.link?.name ?? t("campaign.difficulty.creature"), cr: x.link ? crOf(x.id) : normalizeCr(x.cr), count: x.count })),
  ];
  const foeCrs = foes.flatMap((f) => (f.cr ? Array<string>(f.count).fill(f.cr) : []));
  const missingCr = foes.filter((f) => !f.cr);
  const missingLevel = team.filter((m) => !m.level);
  const teamLevels = team.map((m) => m.level ?? 0).filter((l) => l > 0);
  const ready = missingCr.length === 0 && missingLevel.length === 0 && teamLevels.length > 0 && foeCrs.length > 0;
  const triedMonster = (x: Tried) => (x.link?.category === "homebrew" ? homebrew?.find((m) => m.id === x.link?.key) : undefined);
  const canAdd = (x: Tried) => !!onAdd && (x.link?.category === "bestiary" || !!triedMonster(x));
  // one save for all of them; a tried creature leaves the list only once it is in the fight
  const addToFight = async (list: Tried[]) => {
    const going = list.filter(canAdd);
    if (!onAdd || going.length === 0 || adding) return;
    const additions = going.map((x): FightAddition =>
      x.link?.category === "bestiary" ? { link: { category: "bestiary", key: x.link.key, name: x.link.name }, count: x.count } : { monster: triedMonster(x)!, count: x.count },
    );
    setAdding(true);
    try {
      const done = new Set((await onAdd(additions)).map((i) => going[i].id));
      setTried((all) => all.filter((x) => !done.has(x.id)));
    } finally {
      setAdding(false);
    }
  };
  const tryCreature = (link: Tried["link"]) => {
    setTried((all) => [...all, { id: newKey(), count: plan.count, link }]);
    setPlan((p) => ({ ...p, count: 1, homebrew: "" }));
    setCountText(null);
  };

  // the estimate reads what each ticked character carries (only while it is open)
  const items = useItemEstimate(team, estimate);

  return (
    <section aria-labelledby="difficulty-heading" className="space-y-3 rounded-lg border p-3">
      <h2 id="difficulty-heading" className="flex items-center gap-2 text-sm font-semibold">
        <ScaleIcon className="size-4 text-muted-foreground" /> {t("campaign.difficulty.title")}
      </h2>

      <div className="space-y-1.5">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t("campaign.difficulty.characters")}</p>
        <div className="flex flex-wrap gap-1.5">
          {members.map((m) => (
            <Tick
              key={m.characterId}
              on={chosen.has(m.characterId)}
              onChange={(on) => {
                const next = new Set(chosen);
                if (on) next.add(m.characterId);
                else next.delete(m.characterId);
                setPicked(next);
              }}
            >
              {m.name}
              {m.level ? (
                <span className="text-muted-foreground">{t("campaign.difficulty.lvl", { n: m.level })}</span>
              ) : (
                <Input
                  aria-label={t("campaign.difficulty.levelOf", { name: m.name })}
                  inputMode="numeric"
                  placeholder={t("campaign.difficulty.lvlShort")}
                  value={levels[m.characterId] ?? ""}
                  onClick={(e) => e.preventDefault()}
                  onChange={(e) => setLevels({ ...levels, [m.characterId]: Math.min(20, Math.max(0, Number(e.target.value.replace(/\D/g, "")) || 0)) })}
                  className="h-7 w-12 px-1 text-center"
                />
              )}
            </Tick>
          ))}
          {guests.map((g) => (
            <Badge key={g.id} variant="outline" className="min-h-9 gap-1.5 text-sm font-normal sm:min-h-8">
              {g.name} <span className="text-muted-foreground">{t("campaign.difficulty.lvl", { n: g.level })}</span>
              <button type="button" aria-label={t("campaign.difficulty.leaveOut", { name: g.name })} onClick={() => setGuests(guests.filter((x) => x.id !== g.id))} className="-me-1 rounded p-0.5 hover:bg-muted">
                <XIcon className="size-3.5" />
              </button>
            </Badge>
          ))}
          {members.length === 0 && guests.length === 0 && <span className="text-sm text-muted-foreground">{noParty ?? t("campaign.difficulty.noParty")}</span>}
        </div>
        <AddGuest
          exclude={new Set([...members.map((m) => m.characterId), ...guests.flatMap((g) => (g.characterId ? [g.characterId] : []))])}
          onAdd={(g) => setGuests([...guests, { ...g, id: newKey() }])}
        />
      </div>

      <div className="space-y-1.5">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t("campaign.dialog.creatures")}</p>
        <div className="flex flex-wrap gap-1.5">
          {monsters.map((c) => (
            <Tick key={c.id} on={!left.has(c.id)} onChange={(on) => setLeft((s) => {
              const next = new Set(s);
              if (on) next.delete(c.id);
              else next.add(c.id);
              return next;
            })}>
              {c.name}
              <CrOf id={c.id} name={c.name} known={known} crs={crs} setCrs={setCrs} />
            </Tick>
          ))}
          {tried.map((x) => (
            <Badge key={x.id} variant="outline" className="min-h-9 max-w-full gap-1.5 whitespace-normal border-dashed text-sm font-normal sm:min-h-8">
              {x.count} × {x.link ? x.link.name : t("campaign.fight.cr", { cr: x.cr })}
              {x.link && <CrOf id={x.id} name={x.link.name} known={known} crs={crs} setCrs={setCrs} />}
              <span className="text-muted-foreground">{t("campaign.difficulty.trying")}</span>
              {x.link && canAdd(x) && (
                <button type="button" title={t("campaign.difficulty.putIn")} aria-label={t("campaign.difficulty.putInLabel", { count: x.count, name: x.link.name })} disabled={adding} onClick={() => void addToFight([x])} className="rounded p-0.5 hover:bg-muted disabled:opacity-50">
                  <SwordsIcon className="size-3.5" />
                </button>
              )}
              <button type="button" aria-label={t("campaign.difficulty.stopTrying", { name: x.link?.name ?? t("campaign.fight.cr", { cr: x.cr }) })} onClick={() => setTried(tried.filter((y) => y.id !== x.id))} className="-me-1 rounded p-0.5 hover:bg-muted">
                <XIcon className="size-3.5" />
              </button>
            </Badge>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted-foreground">{t("campaign.difficulty.tryMore")}</span>
          <Input
            aria-label={t("campaign.difficulty.howManyTry")}
            inputMode="numeric"
            value={countText ?? String(plan.count)}
            onChange={(e) => {
              const text = e.target.value.replace(/\D/g, "").slice(0, 2);
              setCountText(text);
              if (Number(text) >= 1) setPlan({ ...plan, count: Math.min(30, Number(text)) });
            }}
            onBlur={() => setCountText(null)}
            className="h-9 w-12 px-1 text-center sm:h-8"
          />
          <Button size="sm" variant="outline" className="h-9 sm:h-8" disabled={!meta} onClick={() => setPicking(true)}>
            <BookOpenIcon /> {t("campaign.dialog.compendium")}
          </Button>
          {homebrew && homebrew.length > 0 && (
            <span className="inline-flex items-center gap-1">
              <select
                aria-label={t("campaign.difficulty.homebrewTry")}
                value={plan.homebrew}
                onChange={(e) => setPlan({ ...plan, homebrew: e.target.value })}
                className="h-9 max-w-44 rounded-md border bg-background px-1.5 text-sm sm:h-8"
              >
                <option value="">{t("campaign.difficulty.homebrew")}</option>
                {[...homebrew]
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map((m) => (
                    <option key={m.id} value={m.id ?? ""}>
                      {m.name}
                      {m.cr ? ` (${t("campaign.fight.cr", { cr: m.cr })})` : ""}
                    </option>
                  ))}
              </select>
              <Button
                size="sm"
                variant="outline"
                className="h-9 sm:h-8"
                disabled={!plan.homebrew}
                onClick={() => {
                  const m = homebrew.find((x) => x.id === plan.homebrew);
                  if (m?.id) tryCreature({ category: "homebrew", key: m.id, name: m.name });
                }}
              >
                <PlusIcon /> {t("campaign.difficulty.try")}
              </Button>
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <CrSelect label={t("campaign.difficulty.crTry")} value={plan.cr} onChange={(cr) => setPlan({ ...plan, cr })} placeholder={t("campaign.difficulty.anyByCr")} />
            <Button
              size="sm"
              variant="outline"
              className="h-9 sm:h-8"
              disabled={!plan.cr}
              onClick={() => {
                setTried([...tried, { id: newKey(), cr: plan.cr, count: plan.count }]);
                setPlan({ ...plan, cr: "", count: 1 });
                setCountText(null);
              }}
            >
              <PlusIcon /> {t("campaign.difficulty.try")}
            </Button>
          </span>
        </div>
        {tried.filter(canAdd).length > 1 && (
          <Button size="sm" variant="outline" className="h-9 sm:h-8" disabled={adding} onClick={() => void addToFight(tried)}>
            <SwordsIcon /> {t("campaign.difficulty.putAll")}
          </Button>
        )}
      </div>

      {ready ? (
        <>
          <Results r14={difficulty2014(teamLevels, foeCrs)} r24={difficulty2024(teamLevels, foeCrs)} />
          <Breakdown foes={foes} levels={team.map((m) => ({ name: m.name, level: m.level ?? 0 }))} />
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          {teamLevels.length === 0 || missingLevel.length > 0
            ? missingLevel.length > 0
              ? t("campaign.difficulty.giveLevel", { names: missingLevel.map((m) => m.name).join(", ") })
              : t("campaign.difficulty.tickCharacters")
            : foeCrs.length === 0 && missingCr.length === 0
              ? t("campaign.difficulty.addCreatures")
              : missingCr.some((f) => known.reading.has(f.id))
                ? t("campaign.difficulty.readingCrs")
                : t("campaign.difficulty.chooseCr", { names: missingCr.map((f) => f.name).join(", ") })}
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        {t("campaign.difficulty.method")}
      </p>

      <details open={estimate} onToggle={(e) => setEstimate((e.target as HTMLDetailsElement).open)} className="group rounded-md border border-dashed p-2.5">
        <summary className="flex cursor-pointer select-none list-none items-center gap-2 text-sm font-medium">
          <ChevronDownIcon className="size-4 transition-transform group-open:rotate-180" /> {t("campaign.difficulty.estimateTitle")}
          <span className="text-xs font-normal text-muted-foreground">{t("campaign.difficulty.notRule")}</span>
        </summary>
        {estimate && (
          <div className="mt-3 space-y-3">
            <p className="text-xs text-muted-foreground">{t("campaign.difficulty.estimateNote")}</p>
            <ItemWeights estimate={items} />
            <ItemEstimateList estimate={items} />
            {ready && (
              <Results
                heading={t("campaign.difficulty.estimate")}
                r14={difficulty2014(items.held.map((h) => h.effective), foeCrs)}
                r24={difficulty2024(items.held.map((h) => h.effective), foeCrs)}
              />
            )}
          </div>
        )}
      </details>

      {picking && (
        <Suspense fallback={null}>
          <CompendiumPicker
            open
            mode="creatures"
            onOpenChange={(o) => !o && setPicking(false)}
            onPick={(link) => {
              setPicking(false);
              tryCreature({ category: "bestiary", key: link.key, name: link.name });
            }}
          />
        </Suspense>
      )}
    </section>
  );
}

/** A creature's challenge rating: from its stat block, "…" while the book loads, else a picker for the DM. */
function CrOf({
  id,
  name,
  known,
  crs,
  setCrs,
}: {
  id: string;
  name: string;
  known: { crs: Map<string, string>; reading: Set<string> };
  crs: Record<string, string>;
  setCrs: (crs: Record<string, string>) => void;
}) {
  const { t } = useTranslation();
  const cr = known.crs.get(id);
  if (cr) return <span className="text-muted-foreground">{t("campaign.fight.cr", { cr })}</span>;
  if (known.reading.has(id)) return <span className="text-muted-foreground">{t("campaign.fight.cr", { cr: "…" })}</span>;
  return (
    <span onClick={(e) => e.preventDefault()}>
      <CrSelect label={t("campaign.difficulty.crOf", { name })} value={crs[id] ?? ""} onChange={(value) => setCrs({ ...crs, [id]: value })} />
    </span>
  );
}

/** Count another of the server's characters (their level from their sheet), or a character of a level you choose. */
function AddGuest({ exclude, onAdd }: { exclude: Set<string>; onAdd: (guest: Omit<Guest, "id">) => void }) {
  const { t } = useTranslation();
  const [wanted, setWanted] = useState(false);
  const [level, setLevel] = useState("");
  // the same list (and cache entry) as the Characters page, read only once the DM opens the list
  const list = useQuery({
    queryKey: ["characters", "by-player", "*"],
    queryFn: () => apiClient.get<{ characters: CharacterListItem[] }>("/api/characters"),
    enabled: wanted,
  });
  const others = (list.data?.characters ?? []).filter((c) => !exclude.has(c.characterId)).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-xs text-muted-foreground">{t("campaign.difficulty.countElse")}</span>
      <select
        aria-label={t("campaign.difficulty.another")}
        value=""
        onFocus={() => setWanted(true)}
        onPointerDown={() => setWanted(true)}
        onChange={(e) => {
          const c = others.find((x) => x.characterId === e.target.value);
          if (c) onAdd({ name: c.name, level: c.level, characterId: c.characterId });
        }}
        className="h-9 max-w-56 rounded-md border bg-background px-1.5 text-sm sm:h-8"
      >
        <option value="">{list.isLoading ? t("campaign.difficulty.reading") : t("campaign.difficulty.anotherChoose")}</option>
        {others.map((c) => (
          <option key={c.characterId} value={c.characterId}>
            {c.name} ({t("campaign.difficulty.lvl", { n: c.level })}){c.playerName ? ` · ${c.playerName}` : ""}
          </option>
        ))}
      </select>
      <span className="inline-flex items-center gap-1">
        <Input
          aria-label={t("campaign.difficulty.levelToCount")}
          inputMode="numeric"
          placeholder={t("campaign.difficulty.lvlShort")}
          value={level}
          onChange={(e) => setLevel(e.target.value.replace(/\D/g, "").slice(0, 2))}
          className="h-9 w-12 px-1 text-center sm:h-8"
        />
        <Button
          size="sm"
          variant="outline"
          className="h-9 sm:h-8"
          disabled={!(Number(level) >= 1 && Number(level) <= 20)}
          onClick={() => {
            onAdd({ name: t("campaign.difficulty.extra"), level: Number(level) });
            setLevel("");
          }}
        >
          <PlusIcon /> {t("campaign.difficulty.addLevel")}
        </Button>
      </span>
    </div>
  );
}

/** Where the XP comes from: each kind of creature, how many, its CR and XP; and the levels counted. */
function Breakdown({ foes, levels }: { foes: { label: string; cr: string | null; count: number }[]; levels: { name: string; level: number }[] }) {
  const { t } = useTranslation();
  const fmt = useFmt();
  const groups = new Map<string, { label: string; cr: string; count: number }>();
  for (const f of foes) {
    if (!f.cr) continue;
    const key = `${f.label}|${f.cr}`;
    const g = groups.get(key) ?? { label: f.label, cr: f.cr, count: 0 };
    g.count += f.count;
    groups.set(key, g);
  }
  return (
    <div className="space-y-0.5 text-xs text-muted-foreground tabular-nums">
      <p>
        {t("campaign.difficulty.counted", { count: levels.length, list: levels.map((l) => `${l.name} ${l.level}`).join(", ") })}
      </p>
      <ul>
        {[...groups.values()].map((g) => {
          const xp = crXp(g.cr) ?? 0;
          return (
            <li key={`${g.label}|${g.cr}`}>
              {g.count} × {g.label} ({t("campaign.fight.cr", { cr: g.cr })}) : {fmt(xp)} {t("campaign.difficulty.xp")}
              {g.count > 1 ? t("campaign.difficulty.each", { total: fmt(xp * g.count) }) : ""}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
