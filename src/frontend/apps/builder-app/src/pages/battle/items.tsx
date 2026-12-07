/**
 * The simulator's magic items and consumables: what each one does in a fight, read from its text. Charges are the
 * Equipment tab's (spending one here spends it there); a weapon's switchable powers (a Flame Tongue ablaze, a Holy
 * Avenger against fiends) add their damage to its attack cards; a potion heals and is used up. Bonuses an item's
 * rules give (AC, saves, ability scores, speed) are already in the character's numbers while it is active.
 */
import { useTranslation } from "react-i18next";
import { FlaskConicalIcon, GemIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { PartyMemberChoice } from "@/lib/api/campaigns";
import type { SheetItem } from "@/lib/api/sheet";
import { average, formatRoll, itemHealing, plainSpellText, rollDice, type CombatState, type ItemRider } from "@/lib/rules/battle";
import { itemUses, type ItemUse, type UseSlot } from "@/lib/rules/item-uses";
import { cn } from "@/lib/utils";

export function Items({
  items,
  riders,
  state,
  edition,
  update,
  setCharges,
  consume,
  heal,
  markUsed,
}: {
  items: SheetItem[];
  riders: Record<string, ItemRider[]>;
  state: CombatState;
  edition: "2014" | "2024";
  update: (change: (c: CombatState) => CombatState) => void;
  setCharges: (entryId: string, used: number) => void;
  consume: (entryId: string) => void;
  heal: (amount: number) => void;
  markUsed: (slot: "Action" | "Bonus Action") => void;
}) {
  const { t } = useTranslation();
  if (items.length === 0) {
    return <p className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">{t("battle.items.none")}</p>;
  }
  const active = new Set(state.active ?? []);
  const toggle = (key: string) => update((c) => ({ ...c, active: (c.active ?? []).includes(key) ? (c.active ?? []).filter((k) => k !== key) : [...(c.active ?? []), key] }));
  const sorted = [...items].sort((a, b) => Number(b.active) - Number(a.active) || Number(a.consumable) - Number(b.consumable) || a.name.localeCompare(b.name));

  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {sorted.map((item) => {
        const heals = item.consumable ? itemHealing(item.html) : null;
        const powers = riders[item.entryId] ?? [];
        const chargesLeft = item.charges ? Math.max(0, item.charges - item.chargesUsed) : null;
        return (
          <article key={item.entryId} className={cn("rounded-xl border bg-card p-3 shadow-sm", item.active ? "border-amber-300/30" : "border-border")}>
            <header className="flex flex-wrap items-center gap-2">
              {item.consumable ? <FlaskConicalIcon className="size-4 text-[var(--success)]" /> : <GemIcon className="size-4 text-[var(--warning)]" />}
              <h3 className="font-semibold text-foreground">{item.name}</h3>
              {item.quantity > 1 && <span className="text-sm text-muted-foreground">×{item.quantity}</span>}
              <span className="flex-1" />
              {item.rarity && <span className="rounded-full border border-border px-2 py-0.5 text-sm text-muted-foreground">{item.rarity}</span>}
              {item.requiresAttunement && (
                <span className={cn("rounded-full border px-2 py-0.5 text-sm", item.attuned ? "border-emerald-300/40 text-[var(--success)]" : "border-red-300/40 text-destructive")}>
                  {item.attuned ? t("battle.items.attuned") : t("battle.items.notAttuned")}
                </span>
              )}
            </header>
            <p className="mt-1 text-sm text-muted-foreground">
              {item.bonuses.length > 0
                ? item.active
                  ? t("battle.items.active", { list: item.bonuses.join(", ") })
                  : item.requiresAttunement && !item.attuned
                    ? t("battle.items.attuneFor", { list: item.bonuses.join(", ") })
                    : t("battle.items.equipFor", { list: item.bonuses.join(", ") })
                : item.requiresAttunement && !item.attuned
                  ? t("battle.items.needsAttunement")
                  : item.consumable
                    ? t("battle.items.usedUp")
                    : t("battle.items.powersBelow")}
            </p>

            {chargesLeft !== null && item.charges !== null && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <span>{t("battle.spells.charges")}</span>
                <span className="inline-flex gap-0.5">
                  {Array.from({ length: Math.min(item.charges, 30) }, (_, i) => (
                    <button
                      key={i}
                      type="button"
                      aria-label={i < chargesLeft ? t("battle.items.spendCharge") : t("battle.items.getBackCharge")}
                      onClick={() => setCharges(item.entryId, i < chargesLeft ? item.chargesUsed + 1 : item.chargesUsed - 1)}
                      className={cn("size-3 rotate-45 border border-violet-300/70", i < chargesLeft ? "bg-violet-400" : "bg-transparent")}
                    />
                  ))}
                </span>
                <span>
                  {chargesLeft}/{item.charges}
                </span>
              </div>
            )}

            {item.spells.length > 0 && (
              <p className="mt-2 text-sm text-[var(--info)]">
                {t("battle.items.casts", {
                  list: item.spells
                    .map((s) => `${s.spell.name} (${s.cost ? `${t("battle.page.charges", { count: s.cost })}${s.upcast ? `, ${t("battle.items.moreHigher")}` : ""}` : t("battle.spells.noCharge")}${s.dc ? `, ${t("battle.items.saveDc", { dc: s.dc })}` : ""})`)
                    .join(", "),
                })}
              </p>
            )}

            {powers.length > 0 && (
              <ul className="mt-2 space-y-1.5">
                {powers.map((p) => {
                  const key = `${item.entryId}:${p.id}`;
                  const on = p.always || active.has(key);
                  return (
                    <li key={p.id} className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="rounded-full border border-red-300/40 bg-red-500/10 px-2 py-0.5 text-destructive">
                        +{formatRoll(p.roll)} ({t("battle.weaponCard.avg", { n: average(p.roll) })})
                      </span>
                      <span className="text-muted-foreground">{p.label}</span>
                      <span className="flex-1" />
                      {p.always || p.critOnly ? (
                        <span className="text-muted-foreground">{p.critOnly ? t("battle.items.critOnly") : t("battle.items.alwaysOn")}</span>
                      ) : (
                        <Button size="sm" variant={on ? "default" : "secondary"} className={cn("h-7", on && "bg-primary text-primary-foreground hover:bg-primary/90")} aria-pressed={on} onClick={() => toggle(key)}>
                          {on ? t("battle.items.on") : t("battle.items.switchOn")}
                        </Button>
                      )}
                    </li>
                  );
                })}
                <li className="text-sm text-muted-foreground">{t("battle.items.switchedOn")}</li>
              </ul>
            )}

            {heals && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                <span className="rounded-full border border-emerald-300/40 bg-emerald-400/10 px-2 py-0.5 text-[var(--success)]">
                  {t("battle.spells.heals", { roll: formatRoll(heals, false), avg: average(heals) })}
                </span>
                <span className="text-muted-foreground">{edition === "2024" ? t("battle.items.drinkBonus") : t("battle.items.drinkAction")}</span>
                <span className="flex-1" />
                <Button
                  size="sm"
                  className="h-7 bg-primary text-primary-foreground hover:bg-primary/90"
                  onClick={() => {
                    const amount = rollDice(heals);
                    heal(amount);
                    consume(item.entryId);
                    markUsed(edition === "2024" ? "Bonus Action" : "Action");
                    toast.success(t("battle.colon", { a: item.name, b: t("battle.items.healed", { n: amount }) }));
                  }}
                >
                  {t("battle.items.drink")}
                </Button>
              </div>
            )}

            <details className="mt-2 text-sm text-muted-foreground">
              <summary className="cursor-pointer text-muted-foreground">{t("battle.items.whatItDoes")}</summary>
              <p className="mt-1 whitespace-pre-line">{plainSpellText(item.html) || t("battle.items.noDescription")}</p>
            </details>
          </article>
        );
      })}
    </div>
  );
}

/**
 * The magic items' uses that take this action (a potion to drink, a brooch's reaction, a charm's bonus action), each
 * with a button that rolls its dice, applies what it can (temporary hit points, healing), spends its charges and
 * marks the action as used. Healing and temporary hit points that can go to someone else (a potion given, "a
 * creature you touch regains") can be used on another character of the party, and go into their simulator. Things the
 * fight state can't hold (a bonus to a save, damage reduced for an ally) are rolled and shown, for the player to call
 * out.
 */
export function ItemUses({
  items,
  slot,
  edition,
  spent,
  blocked,
  setCharges,
  consume,
  tempHp,
  heal,
  markUsed,
  party = [],
  applyToAlly,
}: {
  items: SheetItem[];
  slot: UseSlot;
  edition: "2014" | "2024";
  spent: boolean;
  blocked: boolean;
  setCharges: (entryId: string, used: number) => void;
  consume: (entryId: string) => void;
  tempHp: (amount: number) => void;
  heal: (amount: number) => void;
  markUsed: (slot: UseSlot) => void;
  /** the other characters of its campaigns' parties */
  party?: PartyMemberChoice[];
  applyToAlly?: (target: PartyMemberChoice, kind: "heal" | "tempHp", amount: number) => Promise<string>;
}) {
  const rows = items
    .filter((i) => !(i.requiresAttunement && !i.attuned))
    .flatMap((item) => itemUses(item.html, { consumable: item.consumable, edition, castsSpells: item.spells.length > 0 }).filter((u) => u.slot === slot).map((use) => ({ item, use })));
  if (rows.length === 0) return null;
  const props = { slot, spent, blocked, setCharges, consume, tempHp, heal, markUsed, party: applyToAlly ? party : [], applyToAlly };
  return (
    <section className="rounded-xl border border-border bg-card p-3 shadow-sm sm:p-4">
      <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
        <GemIcon className="size-4 text-[var(--info)]" /> Magic items
      </h2>
      <div className="grid gap-2 md:grid-cols-2">
        {rows.map(({ item, use }) => (
          <ItemUseRow key={`${item.entryId}-${use.id}`} item={item} use={use} {...props} />
        ))}
      </div>
    </section>
  );
}

function ItemUseRow({
  item,
  use,
  slot,
  spent,
  blocked,
  setCharges,
  consume,
  tempHp,
  heal,
  markUsed,
  party,
  applyToAlly,
}: {
  item: SheetItem;
  use: ItemUse;
  slot: UseSlot;
  spent: boolean;
  blocked: boolean;
  setCharges: (entryId: string, used: number) => void;
  consume: (entryId: string) => void;
  tempHp: (amount: number) => void;
  heal: (amount: number) => void;
  markUsed: (slot: UseSlot) => void;
  party: PartyMemberChoice[];
  applyToAlly?: (target: PartyMemberChoice, kind: "heal" | "tempHp", amount: number) => Promise<string>;
}) {
  const { t } = useTranslation();
  // whom it is used on: "" is the character itself
  const [on, setOn] = useState("");
  const [sending, setSending] = useState(false);
  const left = item.charges ? item.charges - item.chargesUsed : null;
  const noCharge = use.charges > 0 && (left === null || left < use.charges);
  const targets = use.forOthers ? party : [];
  const target = targets.find((t) => t.key === on);
  const severalCampaigns = new Set(targets.map((t) => t.campaignId)).size > 1;

  const spend = () => {
    if (use.charges && item.charges) setCharges(item.entryId, item.chargesUsed + use.charges);
    if (use.consumes) consume(item.entryId);
    markUsed(slot);
  };

  function onUse() {
    const amount = use.roll ? rollDice(use.roll) : 0;
    if (target && applyToAlly && (use.kind === "heal" || use.kind === "tempHp")) {
      const kind = use.kind;
      setSending(true);
      applyToAlly(target, kind, amount)
        .then((name) => {
          spend();
          toast.success(t("battle.colon", { a: item.name, b: kind === "heal" ? t("battle.items.allyHeals", { name, n: amount }) : t("battle.items.allyTemp", { name, n: amount }) }), {
            description: t("battle.items.inTheirSimulator"),
          });
        })
        .catch((e: Error) => toast.error(t("battle.items.useOnFailed", { item: item.name, name: target.name }), { description: e.message.includes("403") ? t("battle.items.locked") : e.message }))
        .finally(() => setSending(false));
      return;
    }
    if (use.kind === "tempHp") tempHp(amount);
    if (use.kind === "heal") heal(amount);
    spend();
    const said: Record<ItemUse["kind"], string> = {
      tempHp: t("battle.items.gainedTemp", { n: amount }),
      heal: t("battle.items.healed", { n: amount }),
      saveBonus: t("battle.items.saveBonus", { n: amount }),
      reduceDamage: t("battle.items.reduceDamage", { n: amount }),
      other: t("battle.items.used"),
    };
    toast.success(t("battle.colon", { a: item.name, b: said[use.kind] }), { description: use.kind === "reduceDamage" ? t("battle.items.tellDm") : undefined });
  }

  return (
    <div className="rounded-lg border border-border bg-muted p-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-foreground">{item.name}</div>
          <div className="text-sm text-muted-foreground">{target && use.consumes ? t("battle.items.giveTo", { name: target.name }) : use.label}</div>
          <div className="text-sm text-muted-foreground">
            {use.consumes ? (item.quantity > 1 ? t("battle.items.usedUpLeft", { n: item.quantity }) : t("battle.items.usedUpShort")) : use.charges ? `${t("battle.page.charges", { count: use.charges })} · ${t("battle.items.left", { n: left ?? 0 })}` : t("battle.items.noChargeCap")}
            {use.roll ? ` · ${formatRoll(use.roll, false)} (${t("battle.weaponCard.avg", { n: average(use.roll) })})` : ""}
          </div>
          {targets.length > 0 && (
            <label className="mt-1.5 flex items-center gap-1.5 text-sm text-muted-foreground">
              {t("battle.items.onWhom")}
              <select
                value={on}
                onChange={(e) => setOn(e.target.value)}
                className="h-6 max-w-[12rem] rounded border border-border bg-muted px-1 text-sm text-foreground"
                aria-label={t("battle.items.useOn", { name: item.name })}
              >
                <option value="">{t("battle.items.yourself")}</option>
                {targets.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.name}
                    {severalCampaigns ? ` (${t.campaignName})` : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <Button
          size="sm"
          className="h-7 bg-violet-500 text-foreground hover:bg-violet-400"
          disabled={spent || blocked || noCharge || sending}
          title={noCharge ? t("battle.items.noChargesLeft") : spent ? t("battle.items.slotUsed", { slot: (slot === "Reaction" ? t("battle.turn.reaction") : slot === "Bonus Action" ? t("battle.turn.bonus") : t("battle.turn.action")).toLowerCase() }) : undefined}
          onClick={onUse}
        >
          {t("battle.use")}
        </Button>
      </div>
      {use.text && <p className="mt-1 text-sm text-muted-foreground">{use.text}</p>}
    </div>
  );
}
