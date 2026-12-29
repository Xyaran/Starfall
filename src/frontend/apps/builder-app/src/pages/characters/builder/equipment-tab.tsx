import { useTranslation } from "react-i18next";
import { useGameTerms } from "@/i18n/game-terms";
import {
  AlertTriangleIcon,
  BackpackIcon,
  CheckIcon,
  CoinsIcon,
  MinusIcon,
  MoreHorizontalIcon,
  PlusIcon,
  ShieldIcon,
  SparklesIcon,
  StickyNoteIcon,
  SwordsIcon,
  WeightIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { InfoCard } from "@/components/info-card";
import { ItemPicker, rarityColor, type AddItem } from "@/components/item-picker";
import { CustomBonusesEditor } from "@/components/custom-bonuses-editor";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { useCharacterFacts, useInventory, useSaveInventory } from "@/lib/api/inventory";
import { useBaseCandidates, useItemCatalog } from "@/lib/api/items";
import { useCharacterSources } from "@/lib/api/sources";
import { useVersionRules } from "@/lib/api/version-rules";
import {
  COINS,
  ABILITIES,
  ABILITY_NAMES,
  armorClass,
  attackModes,
  attacks,
  type AttackMode,
  attunementMax,
  carryingMultiplier,
  equipProblems,
  equipSlots,
  groupInventory,
  weight,
  type Ability,
  type Attack,
  type InventoryEntry,
  type Resolved,
} from "@/lib/rules/items";
import { rarityOf } from "@/lib/rules/picker";
import { cleanBonuses, describeBonuses, type CustomItemBonus } from "@/lib/rules/custom-bonuses";
import type { BuilderChoice } from "@/lib/api/builder";
import { cn } from "@/lib/utils";
import { TradeDialog, type TradeItem } from "./trade-dialog";

import { CustomAttacksEditor } from "./custom-attacks-editor";

import { useUnits } from "@/components/units-provider";
import { newId } from "@/lib/id";
import i18n from "@/i18n";

const SLOT_KEYS = ["Armor", "Main Hand", "Off Hand", "Two-Handed", "Worn"] as const;
type SlotKey = (typeof SLOT_KEYS)[number];
const MODE_KEYS = ["One hand", "Two hands", "Thrown", "Ranged", "Off hand"] as const;
type ModeKey = (typeof MODE_KEYS)[number];

/**
 * What the character has on them, like Aurora's Equipment tab but grouped the way things are: equipped, carried,
 * in each container (a Bag of Holding weighs only itself, a mount's saddlebags are not carried), and stored away.
 * Equipping armor, shields and weapons and attuning magic items drives the sheet: armor class, attacks, and the
 * items' own rules (saves, speeds, spells) through the rules engine.
 */
/**
 * `itemChoices`: the choices the character's items bring (Enspelled Armor's spell), drawn by `renderChoice` (the
 * Build tab's choice row), so they can be made next to the items.
 */
export function EquipmentTab({ characterId, itemChoices = [], renderChoice }: { characterId: string; itemChoices?: BuilderChoice[]; renderChoice?: (choice: BuilderChoice) => ReactNode }) {
  const { t } = useTranslation();
  const u = useUnits();
  const { data: inventory, isLoading } = useInventory(characterId);
  const save = useSaveInventory(characterId);
  const { data: catalog } = useItemCatalog();
  const { facts } = useCharacterFacts(characterId);
  const { data: sources } = useCharacterSources(characterId);
  const versionRules = useVersionRules(characterId);
  const [picking, setPicking] = useState(false);
  const [giving, setGiving] = useState<TradeItem | "coins" | null>(null);

  const byId = catalog?.byId;
  const groups = useMemo(() => (inventory && byId ? groupInventory(inventory, byId) : null), [inventory, byId]);
  const summary = useMemo(() => {
    if (!inventory || !byId || !facts) return null;
    return {
      ac: armorClass(inventory, byId, facts),
      attacks: new Map(attacks(inventory, byId, facts).map((a) => [a.entryId, a])),
      // every way each weapon can be used (one hand, two hands, thrown, off hand), per inventory entry
      modes: attackModes(inventory, byId, facts, { onePerName: false }).reduce((m, a) => m.set(a.entryId, [...(m.get(a.entryId) ?? []), a]), new Map<string, AttackMode[]>()),
      weight: weight(inventory, byId, facts.strength, carryingMultiplier(facts.has)),
      problems: equipProblems(inventory, byId, attunementMax(facts)),
    };
  }, [inventory, byId, facts]);

  const failed = (e: Error) => toast.error(t("builder.equipment.saveFailed"), { description: e.message });

  function add(add: AddItem) {
    save.update((current) => {
      // another of a plain stacking item raises the count on the one already carried
      const same = add.item && !add.baseElementId
        ? current.items.find((e) => e.elementId === add.item!.id && !e.baseElementId && !e.equipped && !e.containerId && !e.stored && !e.name)
        : undefined;
      if (same && (add.item!.stackable || add.item!.elementType === "Item")) {
        return { items: current.items.map((e) => (e.id === same.id ? { ...e, quantity: e.quantity + add.quantity } : e)) };
      }
      const entry: InventoryEntry = {
        id: newId(),
        elementId: add.item?.id ?? null,
        baseElementId: add.baseElementId ?? null,
        name: add.name ?? null,
        quantity: add.quantity,
        card: !!add.item,
        custom: add.custom ?? null,
      };
      return { items: [...current.items, entry] };
    }, failed);
    toast.success(t("builder.equipment.added", { name: add.item?.name ?? add.name }));
  }

  if (isLoading || !inventory || !groups) return <Spinner className="mx-auto my-8 size-5" />;

  const containers = groups.containers.map((g) => g.container);
  const rowProps = {
    containers,
    nextAttack: Math.max(0, ...inventory.items.map((e) => e.attack ?? 0)) + 1,
    attackOf: (id: string) => summary?.attacks.get(id),
    modesOf: (id: string) => summary?.modes.get(id),
    onChange: (id: string, change: Partial<InventoryEntry>) => save.updateEntry(id, change, failed),
    onGive: (r: Resolved) => setGiving({ id: r.entry.id, name: r.name, quantity: r.entry.quantity }),
    // a homebrew item's bonuses, written into the latest copy of its details
    onBonuses: (id: string, bonuses: CustomItemBonus[]) =>
      save.update((current) => ({ items: current.items.map((e) => (e.id === id ? { ...e, custom: { ...(e.custom ?? {}), bonuses } } : e)) }), failed),
    onRemove: (id: string) =>
      save.update(
        (current) => ({
          // what was inside a removed container falls out onto the character
          items: current.items.filter((e) => e.id !== id).map((e) => (e.containerId === id ? { ...e, containerId: null } : e)),
        }),
        failed,
      ),
  };

  return (
    <div className="max-w-4xl space-y-5">
      {itemChoices.length > 0 && renderChoice && (
        <section className="rounded-lg border border-primary/30 bg-primary/5 p-3">
          <h3 className="mb-1 text-sm font-medium">{t("builder.equipment.itemChoices")}</h3>
          <p className="mb-2 text-xs text-muted-foreground">{t("builder.equipment.itemChoicesHint")}</p>
          <div className="space-y-2">{itemChoices.map(renderChoice)}</div>
        </section>
      )}
      {/* the numbers the equipment decides */}
      <div className="flex flex-wrap items-stretch gap-2">
        {summary && (
          <Popover>
            <PopoverTrigger asChild>
              <button type="button" className="flex items-center gap-2 rounded-lg border px-3 py-2 text-left hover:bg-muted/60">
                <ShieldIcon className="size-5 text-muted-foreground" />
                <span>
                  <span className="block text-xs text-muted-foreground">{t("builder.equipment.ac")}</span>
                  <span className="text-xl font-semibold tabular-nums">{summary.ac.total}</span>
                </span>
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-72 text-sm">
              <p className="mb-2 font-medium">{t("builder.equipment.acHow")}</p>
              {summary.ac.parts.map((p) => (
                <p key={p.label} className="flex justify-between">
                  <span className="text-muted-foreground">{p.label}</span>
                  <span className="tabular-nums">{p.value >= 0 && p !== summary.ac.parts[0] ? `+${p.value}` : p.value}</span>
                </p>
              ))}
              {summary.ac.stealthDisadvantage && <p className="mt-2 text-xs text-muted-foreground">{t("builder.equipment.stealth")}</p>}
            </PopoverContent>
          </Popover>
        )}
        {summary && (
          <div className={cn("flex items-center gap-2 rounded-lg border px-3 py-2", summary.weight.encumbered && "border-destructive/60")}>
            <WeightIcon className="size-5 text-muted-foreground" />
            <span>
              <span className="block text-xs text-muted-foreground">{t("builder.equipment.carrying")}</span>
              <span className="tabular-nums">
                <span className="text-xl font-semibold">{u.weightNumber(summary.weight.carried)}</span> / {u.weight(summary.weight.capacity)}
              </span>
            </span>
          </div>
        )}
        {summary && (
          <div className={cn("flex items-center gap-2 rounded-lg border px-3 py-2", summary.problems.attuned > summary.problems.attunementMax && "border-destructive/60")}>
            <SparklesIcon className="size-5 text-muted-foreground" />
            <span>
              <span className="block text-xs text-muted-foreground">{t("builder.equipment.attuned")}</span>
              <span className="text-xl font-semibold tabular-nums">
                {summary.problems.attuned} / {summary.problems.attunementMax}
              </span>
            </span>
          </div>
        )}
        <Button className="ml-auto h-auto self-stretch" onClick={() => setPicking(true)}>
          <PlusIcon /> {t("builder.equipment.add")}
        </Button>
      </div>

      {summary && (summary.problems.messages.length > 0 || summary.weight.overfull.length > 0) && (
        <ul className="space-y-1 rounded-lg border border-amber-500/50 bg-amber-500/5 p-3 text-sm">
          {summary.problems.messages.map((m) => (
            <li key={m} className="flex items-center gap-2">
              <AlertTriangleIcon className="size-4 shrink-0 text-[var(--warning)]" /> {m}
            </li>
          ))}
          {summary.weight.overfull.map((id) => (
            <li key={id} className="flex items-center gap-2">
              <AlertTriangleIcon className="size-4 shrink-0 text-[var(--warning)]" /> {t("builder.equipment.overfull", { name: containers.find((c) => c.entry.id === id)?.name })}
            </li>
          ))}
          {summary.weight.encumbered && (
            <li className="flex items-center gap-2">
              <AlertTriangleIcon className="size-4 shrink-0 text-[var(--warning)]" /> {t("builder.equipment.encumbered")}
            </li>
          )}
        </ul>
      )}

      {inventory.items.length === 0 && (
        <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          {t("builder.equipment.nothing")}{" "}
          <button type="button" className="underline" onClick={() => setPicking(true)}>
            {t("builder.equipment.add")}
          </button>
        </div>
      )}

      <Group title={t("builder.equipment.equipped")} icon={<SwordsIcon className="size-4" />} items={groups.equipped} {...rowProps} />
      <Group title={t("builder.equipment.carried")} icon={<BackpackIcon className="size-4" />} items={groups.carried} {...rowProps} />
      {groups.containers.map((g) => (
        <Group
          key={g.container.entry.id}
          title={g.container.name}
          icon={<BackpackIcon className="size-4" />}
          note={
            <span className={cn(g.capacity !== null && g.contents > g.capacity && "text-destructive")}>
              {g.capacity !== null
                ? t("builder.equipment.insideOf", { amount: u.weightNumber(g.contents), capacity: u.weightNumber(g.capacity), unit: u.weightUnit })
                : t("builder.equipment.inside", { amount: u.weightNumber(g.contents), unit: u.weightUnit })}
              {g.container.container?.weightless ? t("builder.equipment.weightless") : ""}
              {g.away ? t("builder.equipment.away") : ""}
            </span>
          }
          items={g.items}
          empty={t("builder.equipment.emptyContainer")}
          {...rowProps}
        />
      ))}
      <Group title={t("builder.equipment.stored")} icon={<BackpackIcon className="size-4" />} items={groups.stored} note={t("builder.equipment.notCarried")} {...rowProps} />

      <CustomAttacksEditor characterId={characterId} inventory={inventory} />

      <Coins inventory={inventory.coins} onChange={(coins) => save.update(() => ({ coins }), failed)} onGive={() => setGiving("coins")} />
      {giving && <TradeDialog characterId={characterId} item={giving === "coins" ? null : giving} purse={inventory.coins} onClose={() => setGiving(null)} />}

      <div className="grid gap-4 sm:grid-cols-2">
        <SavedText label={t("builder.equipment.treasure")} value={inventory.treasure ?? ""} onCommit={(v) => save.update(() => ({ treasure: v || null }), failed)} />
        <SavedText label={t("builder.equipment.questItems")} value={inventory.questItems ?? ""} onCommit={(v) => save.update(() => ({ questItems: v || null }), failed)} />
      </div>

      <ItemPicker open={picking} onOpenChange={setPicking} restrictedSources={sources?.restricted ?? []} rules={versionRules} onAdd={add} />
    </div>
  );
}

interface RowProps {
  containers: Resolved[];
  /** the place a weapon put on the sheet's attack list gets */
  nextAttack: number;
  attackOf: (id: string) => Attack | undefined;
  modesOf: (id: string) => AttackMode[] | undefined;
  onChange: (id: string, change: Partial<InventoryEntry>) => void;
  onRemove: (id: string) => void;
  /** hand it to another character of a shared campaign */
  onGive: (r: Resolved) => void;
  /** set a homebrew item's bonuses ([] removes them) */
  onBonuses: (id: string, bonuses: CustomItemBonus[]) => void;
}

function Group({ title, icon, note, items, empty, ...row }: RowProps & { title: string; icon: ReactNode; note?: ReactNode; items: Resolved[]; empty?: string }) {
  if (items.length === 0 && !empty) return null;
  return (
    <section className="rounded-lg border">
      <h3 className="flex flex-wrap items-baseline gap-x-2 border-b bg-muted/30 px-3 py-2 font-heading">
        <span className="flex items-center gap-2 self-center text-muted-foreground">{icon}</span>
        {title}
        {note && <span className="text-xs font-normal text-muted-foreground">{note}</span>}
      </h3>
      {items.length === 0 ? <p className="px-3 py-3 text-sm text-muted-foreground">{empty}</p> : <div className="divide-y">{items.map((r) => <Row key={r.entry.id} r={r} {...row} />)}</div>}
    </section>
  );
}

/** A weapon's other ways to attack (two hands, thrown, off hand), the grip in use first and marked. */
function AttackModes({ modes }: { modes: AttackMode[] }) {
  const { t } = useTranslation();
  const u = useUnits();
  const sorted = [...modes].sort((a, b) => Number(b.current) - Number(a.current));
  return (
    <ul className="flex flex-wrap gap-1.5 text-xs" aria-label={t("builder.equipment.waysToAttack")}>
      {sorted.map((m) => (
        <li
          key={`${m.mode}|${m.name}`}
          title={m.notes.join(". ") || undefined}
          className={cn("rounded-full border px-2 py-0.5", m.current ? "border-primary/50 bg-primary/10 text-foreground" : "text-muted-foreground")}
        >
          <span className="font-medium">{(MODE_KEYS as readonly string[]).includes(m.mode) ? t(`builder.equipment.modes.${m.mode as ModeKey}`) : m.mode}{m.ammunition ? ` · ${m.ammunition.name}` : ""}</span>
          {m.action === "Bonus Action" ? t("builder.equipment.bonusAction") : ""} {m.attack.replace(" vs AC", "")} · {m.damage}
          {m.mode === "Thrown" || m.mode === "Ranged" ? ` · ${u.range(m.range)}` : ""}
          {!m.ammunition && m.notes.some((n) => /\+2/.test(n) && !/when it is/.test(n)) ? " ✦" : ""}
        </li>
      ))}
    </ul>
  );
}

/**
 * The ability a weapon's attacks use: the rules' own (Strength; Dexterity for ranged weapons; the better of the two
 * for finesse and monk weapons), or one the player picks for a feature that allows it (Pact of the Blade, Hex
 * Warrior, Shillelagh, Battle Smith) or a ruling at the table.
 */
function AbilityChooser({ r, monk, onChange }: { r: Resolved; monk: boolean; onChange: (ability: Ability | null) => void }) {
  const { t } = useTranslation();
  const terms = useGameTerms();
  const w = r.weapon!;
  const rules = w.ranged ? terms.abilityAbbr("DEX") : monk || (w.properties ?? []).includes("Finesse") ? t("builder.equipment.either", { a: terms.abilityAbbr("STR"), b: terms.abilityAbbr("DEX") }) : terms.abilityAbbr("STR");
  return (
    <label className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
      {t("builder.equipment.attacksWith")}
      <select
        aria-label={t("builder.equipment.abilityFor", { name: r.name })}
        value={r.entry.ability ?? ""}
        onChange={(e) => onChange((e.target.value || null) as Ability | null)}
        className={cn("h-7 rounded-md border bg-background px-1.5 text-xs", r.entry.ability && "border-primary text-primary-text")}
      >
        <option value="">{t("builder.equipment.abilityRules", { rules })}</option>
        {ABILITIES.map((a) => (
          <option key={a} value={a}>
            {terms.ability(a, ABILITY_NAMES[a])}
          </option>
        ))}
      </select>
    </label>
  );
}

function Row({ r, containers, nextAttack, attackOf, modesOf, onChange, onRemove, onGive, onBonuses }: RowProps & { r: Resolved }) {
  const { t } = useTranslation();
  const u = useUnits();
  const { entry, item } = r;
  const slotName = (s: string) => ((SLOT_KEYS as readonly string[]).includes(s) ? t(`builder.equipment.slots.${s as SlotKey}`) : s);
  const slots = equipSlots(r);
  const attack = attackOf(entry.id);
  const modes = modesOf(entry.id) ?? [];
  const charges = item?.magic?.charges ?? null;
  const [notesOpen, setNotesOpen] = useState(false);
  const [editingBonuses, setEditingBonuses] = useState(false);
  const bonusWords = !entry.elementId ? describeBonuses(entry.custom?.bonuses) : [];
  const rarity = item ? rarityOf(item) : null;
  const needsBase = !!item?.base && !entry.baseElementId;

  return (
    <div className="space-y-1.5 px-3 py-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <div className="min-w-0 flex-1 basis-48">
          <div className="flex items-center gap-1.5">
            {r.magic && <SparklesIcon className={cn("size-3.5 shrink-0", rarityColor(rarity))} />}
            {item && entry.imageUrl && (
              // the picture the DM handed over with it
              <Popover>
                <PopoverTrigger asChild>
                  <button type="button" className="shrink-0" aria-label={t("builder.equipment.pictureOf", { name: r.name })}>
                    <img src={entry.imageUrl} alt="" className="size-6 rounded object-cover" />
                  </button>
                </PopoverTrigger>
                <PopoverContent className="w-80 p-2">
                  <img src={entry.imageUrl} alt={r.name} className="max-h-96 w-full rounded-md object-contain" />
                </PopoverContent>
              </Popover>
            )}
            {item ? (
              <InfoCard id={item.id} className="truncate font-medium">
                {r.name}
              </InfoCard>
            ) : entry.custom?.imageUrl || entry.custom?.description ? (
              // a homebrew item (one the DM gave from a campaign): its picture and description in a card
              <Popover>
                <PopoverTrigger asChild>
                  <button type="button" className="flex min-w-0 items-center gap-1.5 text-left">
                    {entry.custom.imageUrl && <img src={entry.custom.imageUrl} alt="" className="size-6 shrink-0 rounded object-cover" />}
                    <span className="truncate font-medium decoration-muted-foreground/50 decoration-dotted underline-offset-4 hover:underline">{r.name}</span>
                  </button>
                </PopoverTrigger>
                <PopoverContent className="w-80 space-y-2 text-sm">
                  {entry.custom.imageUrl && <img src={entry.custom.imageUrl} alt="" className="max-h-48 w-full rounded-md object-contain" />}
                  <p className="font-medium">{r.name}</p>
                  <p className="text-xs italic text-muted-foreground">
                    {[entry.custom.category, entry.custom.rarity, entry.custom.attunement ? t("builder.equipment.requiresAttunement") : null].filter(Boolean).join(", ")}
                  </p>
                  {entry.custom.description && <p className="whitespace-pre-wrap">{entry.custom.description}</p>}
                  {bonusWords.length > 0 && (
                    <p className="text-xs">
                      <span className="text-muted-foreground">{t("builder.equipment.onSheet", { when: t(entry.custom.attunement ? "builder.equipment.whenAttuned" : "builder.equipment.whenWorn") })}</span> {bonusWords.join(", ")}
                    </p>
                  )}
                  {entry.custom.source && <p className="text-xs text-muted-foreground">{t("builder.equipment.from", { source: entry.custom.source })}</p>}
                </PopoverContent>
              </Popover>
            ) : (
              <span className="truncate font-medium">{r.name}</span>
            )}
            {entry.quantity > 1 && <span className="shrink-0 text-sm text-muted-foreground">×{entry.quantity}</span>}
            {entry.notes && <StickyNoteIcon className="size-3.5 shrink-0 text-muted-foreground" />}
          </div>
          <p className="truncate text-xs text-muted-foreground">
            {attack ? (
              <span className="text-foreground/80">
                {attack.attack.replace(" vs AC", t("builder.equipment.toHit"))} · {attack.damage} · {u.range(attack.range)}
                {!attack.proficient && t("builder.equipment.notProficient")}
              </span>
            ) : (
              [r.categories[0], item?.magic?.rarity, r.weight ? u.weight(r.weight) : null, ...bonusWords].filter(Boolean).join(" · ")
            )}
            {charges ? t("builder.equipment.charges", { left: charges - (entry.chargesUsed ?? 0), total: charges }) : ""}
          </p>
          {modes.length > 1 && <AttackModes modes={modes} />}
          {r.weapon && <AbilityChooser r={r} monk={modes.some((m) => m.notes.some((n) => n.startsWith("Martial Arts")))} onChange={(ability) => onChange(entry.id, { ability })} />}
          {needsBase && <BaseChooser r={r} onChange={(id) => onChange(entry.id, { baseElementId: id })} />}
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex items-center rounded-md border">
            <Button size="icon-sm" variant="ghost" aria-label={t("builder.equipment.oneFewer", { name: r.name })} disabled={entry.quantity <= 1} onClick={() => onChange(entry.id, { quantity: entry.quantity - 1 })}>
              <MinusIcon />
            </Button>
            <Button size="icon-sm" variant="ghost" aria-label={t("builder.equipment.oneMore", { name: r.name })} onClick={() => onChange(entry.id, { quantity: entry.quantity + 1 })}>
              <PlusIcon />
            </Button>
          </div>

          {slots.length > 0 && !entry.stored && (
            <select
              aria-label={t("builder.equipment.equip", { name: r.name })}
              value={entry.equipped ?? ""}
              onChange={(e) => onChange(entry.id, { equipped: e.target.value || null, containerId: e.target.value ? null : entry.containerId })}
              className={cn("h-8 max-w-36 rounded-md border bg-background px-2 text-sm", entry.equipped && "border-primary text-primary-text")}
            >
              <option value="">{slots[0] === "Worn" ? t("builder.equipment.notWorn") : t("builder.equipment.notEquipped")}</option>
              {slots.map((s) => (
                <option key={s} value={s}>
                  {slotName(s)}
                </option>
              ))}
            </select>
          )}

          {r.requiresAttunement && (
            <button
              type="button"
              aria-pressed={!!entry.attuned}
              onClick={() => onChange(entry.id, { attuned: !entry.attuned })}
              className={cn("flex h-8 items-center gap-1 rounded-md border px-2 text-xs", entry.attuned ? "border-amber-500 bg-amber-500/10 text-[var(--warning)]" : "text-muted-foreground")}
            >
              {entry.attuned && <CheckIcon className="size-3.5" />} {t("builder.equipment.attunedButton")}
            </button>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="icon-sm" variant="ghost" aria-label={t("builder.equipment.more", { name: r.name })}>
                <MoreHorizontalIcon />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>{t("builder.equipment.where")}</DropdownMenuLabel>
              <DropdownMenuCheckboxItem checked={!entry.containerId && !entry.stored} onCheckedChange={() => onChange(entry.id, { containerId: null, stored: false })}>
                {t("builder.equipment.onYou")}
              </DropdownMenuCheckboxItem>
              {containers
                .filter((c) => c.entry.id !== entry.id)
                .map((c) => (
                  <DropdownMenuCheckboxItem key={c.entry.id} checked={entry.containerId === c.entry.id} onCheckedChange={() => onChange(entry.id, { containerId: c.entry.id, stored: false, equipped: null })}>
                    {t("builder.equipment.inContainer", { name: c.name })}
                  </DropdownMenuCheckboxItem>
                ))}
              <DropdownMenuCheckboxItem checked={!!entry.stored} onCheckedChange={() => onChange(entry.id, { stored: true, containerId: null, equipped: null, attuned: false })}>
                {t("builder.equipment.stored")}
              </DropdownMenuCheckboxItem>
              <DropdownMenuSeparator />
              {charges && (
                <>
                  <DropdownMenuItem onSelect={(e) => (e.preventDefault(), onChange(entry.id, { chargesUsed: Math.min(charges, (entry.chargesUsed ?? 0) + 1) }))}>{t("builder.equipment.useCharge")}</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => onChange(entry.id, { chargesUsed: 0 })}>{t("builder.equipment.recharge")}</DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuItem
                onSelect={() => {
                  const name = window.prompt(t("builder.equipment.renamePrompt"), entry.name ?? r.name);
                  if (name !== null) onChange(entry.id, { name: name.trim() || null });
                }}
              >
                {t("builder.equipment.rename")}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setNotesOpen(true)}>{t("builder.equipment.notes")}</DropdownMenuItem>
              {!entry.elementId && <DropdownMenuItem onSelect={() => setEditingBonuses(true)}>{t("builder.equipment.bonuses")}</DropdownMenuItem>}
              <DropdownMenuCheckboxItem checked={entry.card !== false} onCheckedChange={(checked) => onChange(entry.id, { card: !!checked })}>
                {t("builder.equipment.card")}
              </DropdownMenuCheckboxItem>
              {r.weapon && (
                <DropdownMenuCheckboxItem checked={!!entry.attack} onCheckedChange={(checked) => onChange(entry.id, { attack: checked ? nextAttack : null })}>
                  {t("builder.equipment.onAttacks")}
                </DropdownMenuCheckboxItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => onGive(r)}>{t("builder.equipment.give")}</DropdownMenuItem>
              <DropdownMenuItem className="text-destructive" onSelect={() => onRemove(entry.id)}>
                {t("builder.equipment.remove")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {editingBonuses && (
        <BonusesDialog name={r.name} bonuses={entry.custom?.bonuses} attunement={!!entry.custom?.attunement} onSave={(bonuses) => onBonuses(entry.id, bonuses)} onClose={() => setEditingBonuses(false)} />
      )}
      {(notesOpen || entry.notes) && (
        <SavedText label="" value={entry.notes ?? ""} rows={2} placeholder={t("builder.equipment.notesPlaceholder")} onCommit={(v) => onChange(entry.id, { notes: v || null })} />
      )}
    </div>
  );
}

/** A homebrew item's bonuses ("+5 Deception"), which the sheet applies while the item is active. */
function BonusesDialog({ name, bonuses, attunement, onSave, onClose }: { name: string; bonuses?: CustomItemBonus[] | null; attunement: boolean; onSave: (bonuses: CustomItemBonus[]) => void; onClose: () => void }) {
  const [draft, setDraft] = useState<CustomItemBonus[]>(bonuses ?? []);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{i18n.t("builder.equipment.bonusesOf", { name })}</DialogTitle>
          <DialogDescription>{i18n.t("builder.equipment.bonusesHint")}</DialogDescription>
        </DialogHeader>
        <CustomBonusesEditor value={draft} attunement={attunement} onChange={setDraft} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {i18n.t("builder.equipment.cancel")}
          </Button>
          <Button
            onClick={() => {
              onSave(cleanBonuses(draft));
              onClose();
            }}
          >
            {i18n.t("builder.equipment.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** A magic item added without its base weapon or armor ("Weapon, +1"): choose it here. */
function BaseChooser({ r, onChange }: { r: Resolved; onChange: (id: string) => void }) {
  const { t } = useTranslation();
  const { data, isLoading } = useBaseCandidates(r.item?.id);
  if (isLoading) return <Spinner className="mt-1 size-3" />;
  return (
    <select defaultValue="" onChange={(e) => e.target.value && onChange(e.target.value)} className="mt-1 h-7 rounded-md border border-amber-500/60 bg-background px-1 text-xs">
      <option value="">{r.item?.base?.kind === "Armor" ? t("builder.equipment.whichArmor") : t("builder.equipment.whichWeapon")}</option>
      {(data?.items ?? [])
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((o) => (
          <option key={o.id} value={o.id}>
            {o.name} ({o.source})
          </option>
        ))}
    </select>
  );
}

function Coins({ inventory, onChange, onGive }: { inventory: Partial<Record<(typeof COINS)[number], number>>; onChange: (coins: Partial<Record<(typeof COINS)[number], number>>) => void; onGive: () => void }) {
  const { t } = useTranslation();
  const gp = (inventory.cp ?? 0) / 100 + (inventory.sp ?? 0) / 10 + (inventory.ep ?? 0) / 2 + (inventory.gp ?? 0) + (inventory.pp ?? 0) * 10;
  return (
    <section className="space-y-2">
      <h3 className="flex items-center gap-2 font-heading text-lg">
        <CoinsIcon className="size-5 text-muted-foreground" /> {t("builder.equipment.coins")}
        <Badge variant="outline" className="font-sans font-normal">
          {t("builder.equipment.worth", { gp: Math.round(gp * 100) / 100 })}
        </Badge>
        <Button size="sm" variant="ghost" className="ml-auto font-sans" onClick={onGive} disabled={gp === 0}>
          {t("builder.equipment.giveCoins")}
        </Button>
      </h3>
      <div className="grid grid-cols-5 gap-2">
        {COINS.map((coin) => (
          <label key={coin} className="space-y-1 text-center text-xs text-muted-foreground">
            {t(`coins.${coin}`)}
            <NumberField value={inventory[coin] ?? 0} onCommit={(n) => onChange({ ...inventory, [coin]: n })} label={t(`coins.${coin}`)} />
          </label>
        ))}
      </div>
    </section>
  );
}

/** A number that saves when you leave the field or press Enter. */
function NumberField({ value, onCommit, label }: { value: number; onCommit: (n: number) => void; label: string }) {
  const [text, setText] = useState(String(value));
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    setShown(value);
    setText(String(value));
  }
  const commit = () => {
    const n = Math.max(0, Math.min(1_000_000_000, Math.floor(Number(text) || 0)));
    setText(String(n));
    if (n !== value) onCommit(n);
  };
  return (
    <Input
      aria-label={label}
      inputMode="numeric"
      value={text}
      onChange={(e) => setText(e.target.value.replace(/[^\d]/g, ""))}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && commit()}
      className="text-center text-foreground"
    />
  );
}

/** A text box that saves a moment after typing stops. */
function SavedText({ label, value, rows = 4, placeholder, onCommit }: { label: string; value: string; rows?: number; placeholder?: string; onCommit: (v: string) => void }) {
  const [text, setText] = useState(value);
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    setShown(value);
    setText(value);
  }
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  return (
    <label className="block space-y-1 text-sm">
      {label && <span className="font-heading text-lg">{label}</span>}
      <textarea
        rows={rows}
        value={text}
        placeholder={placeholder}
        maxLength={label ? 20_000 : 5_000}
        onChange={(e) => {
          const next = e.target.value;
          setText(next);
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => onCommit(next), 800);
        }}
        className="w-full rounded-md border bg-background px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
      />
    </label>
  );
}
