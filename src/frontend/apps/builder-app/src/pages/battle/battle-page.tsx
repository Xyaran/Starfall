/**
 * The Battle Action Simulator for one character: its hit points, defenses and resources, what it can do with its
 * action, bonus action, reaction and movement this turn (with real attack and damage numbers), its spells at any
 * slot level, and short and long rests. Everything comes from the character sheet (lib/api/sheet) and the
 * Magic tab's spellcasting; what happens in the fight is saved with the character (lib/api/combat, lib/api/magic).
 */
import { useTranslation } from "react-i18next";
import {
  ArrowLeftIcon,
  BackpackIcon,
  BedDoubleIcon,
  BrainIcon,
  CoffeeIcon,
  CrosshairIcon,
  DicesIcon,
  FileTextIcon,
  FootprintsIcon,
  HeartIcon,
  MinusIcon,
  PlusIcon,
  RotateCcwIcon,
  ShieldIcon,
  SparklesIcon,
  SunriseIcon,
  SwordIcon,
  TimerIcon,
  ZapIcon,
  ListChecksIcon,
  PawPrintIcon,
  Undo2Icon,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { KeepFightFigures } from "@/components/keep-fight-figures";
import { ConcentrationPrompt } from "@/components/concentration-prompt";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { LoreLink } from "@/components/lore/lore-link";
import { useConditionTerms } from "@/i18n/game-terms";
import { useOrdinal } from "@/i18n/ordinal";
import { Peek } from "@/components/peek";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { usePartyMembers, type PartyMemberChoice } from "@/lib/api/campaigns";
import { useCombat, useItemEffect, useSaveCombat } from "@/lib/api/combat";
import { useActiveFights, useMarkFight, type FightView } from "@/lib/api/encounters";
import { useInventory, useSaveInventory } from "@/lib/api/inventory";
import { useMagic, useSaveMagic, useSpellcasting } from "@/lib/api/magic";
import { PrepareSpells } from "./prepare-spells";
import { useSheetData, type SheetData } from "@/lib/api/sheet";
import { buildBattleModel, restablesOf, type BattleFeature, type BattleModel, type BattleSpell, type Slot, type WeaponAttack } from "@/lib/battle-model";
import { freeCastKey } from "@/lib/rules/free-casts";
import { useLoreLookup } from "@/lib/lore/lookup";
import { attackRoll, failChanceWith, inOrder, MARKS, targetSave, type AttackRoll, type Combatant, type FightCondition } from "@/lib/rules/encounter";
import { WhyValue } from "@/components/why-value";
import { TraceRecorder } from "@/lib/rules/trace";
import { removeFavoriteRoll, saveFavoriteRoll } from "@/lib/rules/favorite-rolls";
import {
  average,
  averageGreatWeapon,
  comesBackOn,
  customKey,
  effectFor,
  newDay,
  removeResource,
  saveResource,
  spellTraceKey,
  usesKeyOf,
  effectiveArmorClass,
  effectiveSpeed,
  hitChanceWithDie,
  PICKABLE_EFFECTS,
  SELF_SPELLS,
  type BattleEffect,
  type Roll,
  CONDITIONS,
  critical,
  currentHitPoints,
  exhaustionEffect,
  findPool,
  formatRoll,
  gainTemporary,
  heal,
  longRest as restLong,
  MASTERY,
  maxHitPoints,
  newRage,
  newTurn,
  percent,
  plainSpellText,
  rollDice,
  rollRange,
  shortRest as restShort,
  signed,
  spellEffect,
  takeDamage,
  takeDamageWithOutcome,
  withCondition,
  usesLeft,
  type Advantage,
  type CombatState,
} from "@/lib/rules/battle";
import { expended, expendSlot, isCastable, longRest as slotsLong, pactSlots, restoreSlot, setPactSpent, shortRest as slotsShort, spellSlots, type Caster, type MagicState } from "@/lib/rules/magic";
import { cn } from "@/lib/utils";
import { BattleBackdrop } from "./battle-index";
import { AddResource, ResourceControls } from "./custom-resources";
import { Companions } from "./companions";
import { FavoriteRolls } from "./favorite-rolls";
import { Items, ItemUses } from "./items";

import { useUnits } from "@/components/units-provider";
import i18n from "@/i18n";
// ---- this turn (kept for the browser tab, so a reload keeps it)

interface Turn {
  action: boolean;
  bonus: boolean;
  reaction: boolean;
  moved: number;
  dashes: number;
  round: number;
}
const NEW_TURN: Turn = { action: false, bonus: false, reaction: false, moved: 0, dashes: 0, round: 1 };

function useTurn(id: string): [Turn, (change: (t: Turn) => Turn) => void] {
  const key = `starlights.battle-turn.${id}`;
  const [turn, setTurn] = useState<Turn>(() => {
    try {
      return { ...NEW_TURN, ...(JSON.parse(sessionStorage.getItem(key) ?? "null") ?? {}) };
    } catch {
      return NEW_TURN;
    }
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify(turn));
    } catch {
      // private mode: the turn is not kept over a reload
    }
  }, [key, turn]);
  return [turn, (change) => setTurn((t) => change(t))];
}

const SLOT_FIELD: Partial<Record<Slot, "action" | "bonus" | "reaction">> = { Action: "action", Attack: "action", "Bonus Action": "bonus", Reaction: "reaction" };

// ---- the page

export function CharacterBattlePage() {
  const { t } = useTranslation();
  const ordinal = useOrdinal();
  const cond = useConditionTerms();
  const { id = "" } = useParams();
  const sheet = useSheetData(id);
  const casting = useSpellcasting(id);
  const magic = useMagic(id);
  const combat = useCombat(id);
  const saveMagic = useSaveMagic(id);
  const saveCombat = useSaveCombat(id);
  // the inventory, for spending an item's charges and using up a potion (the same as the Equipment tab)
  useInventory(id);
  const saveInventory = useSaveInventory(id, { play: true });
  const [turn, setTurn] = useTurn(id);
  const [targetAc, setTargetAc] = useState(15);
  // spells the player forgot to prepare and casts anyway, once they say so (the DM's call)
  const [forgotten, setForgotten] = useState<string[]>([]);
  const [advantage, setAdvantage] = useState<Advantage>("normal");
  const [rest, setRest] = useState<RestKind | null>(null);
  // encounter mode: the fights this character's party is in, and the creature it aims at (or one described by hand)
  const fights = useActiveFights(id);
  const markFight = useMarkFight();
  // the party members of its campaigns, for a magic item used on one of them (a potion given)
  const party = usePartyMembers(id);
  const itemEffect = useItemEffect(id);
  const [targetPick, setTargetPick] = useState<TargetPick | null>(null);
  // the target is within 5 ft of the character: for ranged attacks (melee ones are always within reach)
  const [within5, setWithin5] = useState(false);
  const [manualTarget, setManualTarget] = useState<string[]>([]);

  if (sheet.isLoading || combat.isLoading) return <Loading />;
  if (sheet.error || !sheet.data)
    return (
      <Shell>
        <p className="py-24 text-center text-muted-foreground">
          {(sheet.error as { status?: number } | null)?.status === 401 ? t("battle.page.locked") : t("battle.page.loadFailed")}
        </p>
      </Shell>
    );

  const data = sheet.data;
  const state = combat.data ?? ({} as CombatState);
  // the sheet's features and the player's own resources, as the sheet lists them
  const model = buildBattleModel(data, state.resources);
  const magicState = magic.data;
  const casters = casting.data?.casters ?? [];
  const failed = (e: Error) => toast.error(t("battle.page.saveFailed"), { description: e.message });
  const updateCombat = (change: (c: CombatState) => CombatState) => saveCombat.update(change, failed);
  const updateMagic = (change: (m: MagicState) => MagicState) => saveMagic.update(change, failed);

  const edition = model.edition;
  // spells, features and situations in effect (Shield, Bladesong, Bless…): they change AC, attacks, speed, hit points
  const effectCtx = { edition, mod: model.mod, proficiencyBonus: data.proficiencyBonus, rageDamage: data.rageDamage ?? 0, resources: state.resources };
  const effects = (state.effects ?? []).map((k) => effectFor(k, effectCtx)).filter((e): e is BattleEffect => e !== null);
  const ac = effectiveArmorClass({ total: data.armorClass, base: data.armor.base ?? data.armorClass, armorKind: data.armor.armorKind ?? null, shield: !!data.armor.hasShield }, effects);
  const fx: Fx = {
    attackBonus: effects.reduce((n, e) => n + (e.attackBonus ?? 0), 0),
    die: effects.find((e) => e.d20Die)?.d20Die ?? null,
    dieFrom: effects.filter((e) => e.d20Die).map((e) => e.name).join(", "),
    weaponDamage: effects.filter((e) => e.weaponDamage).map((e) => ({ label: e.name, roll: e.weaponDamage! })),
    strengthMelee: effects.reduce((n, e) => n + (e.strengthMeleeDamage ?? 0), 0),
  };
  const setEffect = (key: string, on: boolean) =>
    updateCombat((c) => {
      const others = (c.effects ?? []).filter((k) => k.split("@")[0].toLowerCase() !== key.split("@")[0].toLowerCase());
      // a new Rage brings back what works once per Rage (Fanatical Focus)
      const fresh = on && /^rage$/i.test(key.split("@")[0]) ? newRage(c, model.features) : c;
      return { ...fresh, effects: on ? [...others, key] : others };
    });
  const maxHp = maxHitPoints(data.hitPoints ?? 0, state, edition) + effects.reduce((n, e) => n + (e.maxHpBonus ?? 0), 0);
  const hp = currentHitPoints(maxHp, state);
  const conditionInfo = CONDITIONS.filter((c) => state.conditions.includes(c.name));
  const exhaustion = exhaustionEffect(state.exhaustion, edition);
  const incapacitated = conditionInfo.some((c) => c.noActions) || hp === 0;
  const noReactions = conditionInfo.some((c) => c.noReactions) || hp === 0;
  const speedZero = conditionInfo.some((c) => c.speedZero) || exhaustion.speedZero;
  const baseSpeed = Math.max(0, (exhaustion.speedHalved ? Math.floor(data.speeds.walk / 2) : data.speeds.walk) - exhaustion.speedPenalty);
  const speed = speedZero ? 0 : effectiveSpeed(baseSpeed, effects);
  const forcedDisadvantage = conditionInfo.some((c) => c.attackDisadvantage) || exhaustion.attackDisadvantage;
  const d20Penalty = exhaustion.d20Penalty;

  // the target: a creature of a running fight (its conditions as the DM and party marked them, its AC when shared)
  const fightList = fights.data ?? [];
  const pickedFight = targetPick ? fightList.find((f) => f.campaignId === targetPick.campaignId && f.entryId === targetPick.entryId) : undefined;
  const target = (targetPick && pickedFight?.fight.combatants.find((c) => c.id === targetPick.combatantId)) || null;
  const targetConditions: FightCondition[] = target ? target.conditions : manualTarget.map((name) => ({ name }));
  const usedAc = target?.ac ?? targetAc;
  const ownDisadvantage = [...conditionInfo.filter((c) => c.attackDisadvantage).map((c) => c.name), ...(exhaustion.attackDisadvantage ? ["exhausted"] : [])];
  const rollFor = (melee: boolean) => attackRoll({ melee, within5: melee || within5, manual: advantage, ownDisadvantage, ownInvisible: state.conditions.includes("Invisible"), target: targetConditions });
  const targetSaveFor = (ability: string) => ({ ...targetSave(targetConditions, ability), bonus: target?.saves?.[ability.slice(0, 3).toLowerCase()] });
  const toggleMark = (name: string, on: boolean, whileConcentrating = false) => {
    if (target && pickedFight) {
      markFight.mutate(
        { campaignId: pickedFight.campaignId, entryId: pickedFight.entryId, characterId: id, combatantId: target.id, condition: name, on, whileConcentrating },
        { onError: (e) => toast.error(t("battle.page.markFailed", { name: target.name }), { description: e.message }) },
      );
    } else {
      setManualTarget((list) => (on ? [...list.filter((n) => n !== name), name] : list.filter((n) => n !== name)));
    }
  };
  // a spell that puts a condition on its target offers to mark it ("if it fails its save")
  // a concentration spell's condition lasts while the caster concentrates (the DM's page ends it with the concentration)
  const offerMark = (spellName: string, concentration = false) => {
    const mark = SPELL_MARKS[spellName.toLowerCase()];
    if (!mark) return;
    const who = target?.name ?? t("battle.page.theTarget");
    toast(t("battle.page.markAsk", { spell: spellName, who, condition: cond.name(mark.condition) }), { description: t(`battle.marks.${mark.when}`), action: { label: t("battle.page.mark", { condition: cond.name(mark.condition) }), onClick: () => toggleMark(mark.condition, true, concentration) }, duration: 12000 });
  };

  // slots: the Magic tab's numbers, spent ones shared with it
  const slotTotals = spellSlots(casters);
  const pact = pactSlots(casters);
  const slotsLeft = (level: number) => (slotTotals[level] ?? 0) - (magicState ? expended(magicState, level) : 0);
  const pactLeft = pact ? pact.count - (magicState?.expendedPactSlots ?? 0) : 0;

  // spells that cannot be cast now: in a spellbook or class list but not prepared
  const unprepared = new Set<string>();
  if (magicState) for (const c of casters) for (const s of c.spells) if (!isCastable(c, magicState, s)) unprepared.add(s.name);
  const castable = (s: BattleSpell) => !!s.item || !unprepared.has(s.name) || s.origin.startsWith("Prepared") || forgotten.includes(s.name);
  const castAnyway = (name: string) => {
    setForgotten((list) => [...list, name]);
    toast(t("battle.page.castAnyway", { name }), { description: t("battle.page.castAnywayHint") });
  };

  const markUsed = (slot: Slot) => {
    const field = SLOT_FIELD[slot];
    if (field) setTurn((t) => ({ ...t, [field]: true }));
  };

  const spendFeature = (f: BattleFeature, amount = 1) => {
    const u = f.parsedUsage;
    const owner = u?.kind === "count" ? f : u?.kind === "pool" ? findPool(model.features, u.pool) : undefined;
    if (owner) {
      const key = usesKeyOf(owner);
      const left = usesLeft(owner.parsedUsage, state.uses, key) ?? 0;
      if (left < amount) return toast.error(u?.kind === "pool" ? (left > 0 ? t("battle.page.onlyPool", { left, pool: u.pool }) : t("battle.page.noPool", { pool: u.pool })) : left > 0 ? t("battle.page.onlyUses", { count: left, name: f.title }) : t("battle.page.noUses", { name: f.title }));
      updateCombat((c) => ({ ...c, uses: { ...c.uses, [key]: (c.uses[key] ?? 0) + amount } }));
    }
    // a feature that changes the numbers while it lasts (Rage, Bladesong) starts its effect
    if (!f.resource && effectFor(f.title, effectCtx)) {
      setEffect(f.title, true);
      toast.info(t("battle.colon", { a: f.title, b: effectFor(f.title, effectCtx)!.summary }));
    }
    markUsed(f.slot);
  };

  // a spell from a magic item with charges (a wand, a staff, Enspelled Armor) spends a charge, not a slot
  const chargedItemOf = (spell: BattleSpell) =>
    spell.item
      ? (data.items ?? []).find((i) => i.entryId === spell.item!.entryId)
      : (data.items ?? []).find((i) => i.charges && spell.origin && (spell.origin.includes(i.elementName) || spell.origin.includes(i.name)));

  const cast = (spell: BattleSpell, level: number, usePact: boolean, free = false, pool = false) => {
    const item = chargedItemOf(spell);
    // an item spell's charges for the level; a spell the item's rules gave (Enspelled Armor) one charge
    const charges = spell.item ? chargesFor(spell, level) : 1;
    if (spell.item && item?.requiresAttunement && !item.attuned) return toast.error(t("battle.page.attuneFirst", { name: item.name }));
    if (item && (item.charges || spell.item)) {
      const left = Math.max(0, (item.charges ?? 0) - item.chargesUsed);
      if (charges > left) return toast.error(left > 0 ? t("battle.page.onlyCharges", { name: item.name, count: left }) : t("battle.page.noCharges", { name: item.name }));
      if (charges > 0) saveInventory.updateEntry(item.entryId, { chargesUsed: item.chargesUsed + charges }, failed);
    } else if (pool && spell.poolCast) {
      // points of a pool instead of a slot (Shadow Arts' Darkness: 1 Focus Point)
      const owner = findPool(model.features, spell.poolCast.pool);
      if (!owner) return toast.error(i18n.t("battle.page.noSuchPool", { pool: spell.poolCast.pool }));
      const key = usesKeyOf(owner);
      if ((usesLeft(owner.parsedUsage, state.uses, key) ?? 0) < spell.poolCast.cost) return toast.error(i18n.t("battle.page.notEnough", { name: owner.title }));
      updateCombat((c) => ({ ...c, uses: { ...c.uses, [key]: (c.uses[key] ?? 0) + spell.poolCast!.cost } }));
    } else if (free) {
      const key = freeCastKey(spell.name);
      if ((spell.free?.uses ?? 0) - (state.uses[key] ?? 0) <= 0) return toast.error(i18n.t("battle.page.noFreeCasts", { name: spell.name }));
      updateCombat((c) => ({ ...c, uses: { ...c.uses, [key]: (c.uses[key] ?? 0) + 1 } }));
    } else if (spell.level > 0) {
      if (usePact) {
        if (!pact || pactLeft <= 0) return toast.error(t("battle.page.noPactSlots"));
        updateMagic((m) => setPactSpent(m, m.expendedPactSlots + 1, pact.count));
      } else {
        if (slotsLeft(level) <= 0) return toast.error(t("battle.page.noSlots", { level: ordinal(level) }));
        updateMagic((m) => expendSlot(m, level, slotTotals[level] ?? 0));
      }
    }
    if (spell.concentration) {
      if (state.concentration && state.concentration !== spell.name) toast.info(t("battle.page.concentrationEnds", { name: state.concentration }));
      // the spell concentrated on before ends, and its effect with it
      updateCombat((c) => ({ ...c, concentration: spell.name, effects: (c.effects ?? []).filter((k) => !c.concentration || k.split("@")[0].toLowerCase() !== c.concentration.toLowerCase()) }));
    }
    markUsed(spell.slot);
    const key = /^(aid|magic weapon)$/i.test(spell.name) ? `${spell.name}@${level}` : spell.name;
    const effect = effectFor(key, { ...effectCtx, edition: /\(2024\)/.test(spell.source) ? "2024" : spell.source ? "2014" : edition });
    const done = spell.item
      ? t("battle.page.castFromItem", {
          name: spell.name,
          item: spell.item.name,
          level: level > 0 ? t("battle.page.atLevel", { level: ordinal(level) }) : "",
          charges: charges ? t("battle.page.charges", { count: charges }) : t("battle.page.noChargesShort"),
        })
      : pool && spell.poolCast
        ? t("battle.page.castPool", { name: spell.name, count: spell.poolCast.cost, pool: spell.poolCast.pool })
        : free
          ? t("battle.page.castFree", { name: spell.name })
          : spell.level > 0
            ? t(usePact ? "battle.page.castPact" : "battle.page.castSlot", { name: spell.name, level: ordinal(level) })
            : t("battle.page.cast", { name: spell.name });
    if (effect && SELF_SPELLS.has(spell.name.toLowerCase())) {
      setEffect(key, true);
      toast.success(t("battle.colon", { a: done, b: effect.summary }));
    } else if (effect) {
      // a buff that may be on someone else (Bless, Haste): the player says whether it is on them
      toast.success(done, { description: effect.summary, action: { label: t("battle.page.onMeToo"), onClick: () => setEffect(key, true) }, duration: 10000 });
    } else {
      toast.success(done);
    }
    offerMark(spell.name, !!spell.concentration);
  };

  const damage = (amount: number) => {
    updateCombat((c) => takeDamage(c, amount, maxHp));
    // what it did, from the state shown now (the save applies the same rule to the latest state)
    const { outcome } = takeDamageWithOutcome(state, amount, maxHp);
    if (outcome.died) toast.error(t("battle.page.killed"), { duration: 10000 });
    else if (outcome.dropped) toast.warning(t("battle.page.dropped", { ends: outcome.concentrationEnded ? t("battle.page.droppedEnds", { name: outcome.concentrationEnded }) : "" }), { duration: 10000 });
    else if (outcome.failures) toast.warning(t("battle.page.deathFailures", { count: outcome.failures }), { duration: 8000 });
    // a concentration save shows as a prompt above (ConcentrationPrompt), whoever dealt the damage
  };

  const nextTurn = () => {
    setTurn((t) => ({ ...NEW_TURN, round: t.round + 1 }));
    // Shield and Dodge last until the start of your next turn
    updateCombat((c) => ({ ...newTurn(c, model.features), effects: (c.effects ?? []).filter((k) => !effectFor(k, effectCtx)?.untilNextTurn) }));
  };

  // ?model: what the simulator worked out, for checking it against every class (scripts/starlights-battle-check.py)
  const readout = new URLSearchParams(window.location.search).has("model")
    ? JSON.stringify({
        name: data.name,
        classLine: data.classLine,
        edition,
        level: data.level,
        maxHp,
        weapons: model.weapons.map((w) => `${w.name} ${signed(w.bonus)} ${formatRoll(w.roll)}`),
        unarmed: `${signed(model.unarmed.bonus)} ${formatRoll(model.unarmed.roll)}`,
        features: model.features.map((f) => ({
          title: f.title,
          slot: f.slot,
          usage: f.usage ?? null,
          parsed: f.parsedUsage,
          regainOnShort: f.regainOnShort,
          pool: f.parsedUsage?.kind === "pool" ? (findPool(model.features, f.parsedUsage.pool)?.title ?? null) : undefined,
        })),
        slots: slotTotals,
        pact,
        spells: model.spells.map((sp) => {
          const e = spellEffect(sp, sp.level, data.level, sp.modifier, { damageBonus: sp.damageBonus, damageBonusFrom: sp.damageBonusFrom });
          return {
            name: sp.name,
            level: sp.level,
            time: sp.time,
            slot: sp.slot,
            castable: castable(sp),
            attackBonus: sp.attackBonus,
            saveDc: sp.saveDc,
            casting: sp.castingName,
            attack: e.attack,
            save: e.save,
            damage: e.damage.map((r) => formatRoll(r)),
            healing: e.healing ? formatRoll(e.healing, false) : null,
            beams: e.beams,
            mentionsDamage: /\d+d\d+[^.]{0,40}damage/i.test(plainSpellText(sp.description)),
          };
        }),
      })
    : null;

  const setCharges = (entryId: string, used: number) => {
    const item = (data.items ?? []).find((i) => i.entryId === entryId);
    if (item?.charges) saveInventory.updateEntry(entryId, { chargesUsed: Math.max(0, Math.min(item.charges, used)) }, failed);
  };
  const consume = (entryId: string) =>
    saveInventory.update(
      (current) => ({
        ...current,
        items: current.items.flatMap((e) => (e.id !== entryId ? [e] : e.quantity > 1 ? [{ ...e, quantity: e.quantity - 1 }] : [])),
      }),
      failed,
    );

  const applyToAlly = async (target: PartyMemberChoice, kind: "heal" | "tempHp", amount: number) =>
    (await itemEffect.mutateAsync({ campaignId: target.campaignId, toCharacterId: target.characterId, kind, amount })).name;
  const ctx: Ctx = { characterId: id, data, model, state, targetAc: usedAc, rollFor, targetSaveFor, d20Penalty, turn, incapacitated, noReactions, use: markUsed, spendFeature, cast, castable, castAnyway, casters, magicState, slotsLeft, slotTotals, pact, pactLeft, updateMagic, updateCombat, setCharges, consume, chargedItemOf, fx, effects, setEffect, effectCtx, party: party.choices, applyToAlly };

  return (
    <Shell>
      {readout && (
        <pre id="battle-model" hidden>
          {readout}
        </pre>
      )}
      <KeepFightFigures maxHp={maxHp} ac={ac.total} passive={data.passivePerception} state={state} ready={!!combat.data} update={updateCombat} />
      <ConcentrationPrompt state={state} conSave={data.saves.find((s) => s.abilityScoreAbbreviation === "CON")?.calculatedBonus ?? model.mod("CON")} features={data.features} update={updateCombat} />
      <Header id={id} data={data} model={model} onRest={setRest} />
      <Hud hp={hp} maxHp={maxHp} temp={state.temporaryHitPoints} ac={ac.total} speed={speed} turn={turn} setTurn={setTurn} incapacitated={incapacitated} noReactions={noReactions} onNextTurn={nextTurn} conditions={state.conditions} />
      <Vitals data={data} model={model} state={state} hp={hp} maxHp={maxHp} speed={speed} ac={ac} onDamage={damage} onHeal={(n) => updateCombat((c) => heal(c, n, maxHp))} onTemp={(n) => updateCombat((c) => gainTemporary(c, n))} />
      <Status data={data} state={state} edition={edition} exhaustionText={exhaustion.text} updateCombat={updateCombat} hp={hp} />
      <Effects ctx={ctx} />
      <TurnBar
        turn={turn}
        setTurn={setTurn}
        speed={speed}
        incapacitated={incapacitated}
        noReactions={noReactions}
        onNextTurn={nextTurn}
        forcedDisadvantage={forcedDisadvantage}
        d20Penalty={d20Penalty}
      />
      <TargetPanel
        me={id}
        fights={fightList}
        pick={targetPick}
        setPick={setTargetPick}
        target={target}
        conditions={targetConditions}
        manualAc={targetAc}
        setManualAc={setTargetAc}
        advantage={advantage}
        setAdvantage={setAdvantage}
        within5={within5}
        setWithin5={setWithin5}
        rollFor={rollFor}
        toggle={toggleMark}
        busy={markFight.isPending}
      />
      {combat.data && (
        <Panel title={t("favorites.title")} icon={<DicesIcon className="size-4 text-primary-text" />}>
          <FavoriteRolls rolls={state.favoriteRolls ?? []} onSave={(r) => updateCombat((c) => saveFavoriteRoll(c, r))} onRemove={(rollId) => updateCombat((c) => removeFavoriteRoll(c, rollId))} />
        </Panel>
      )}
      <Choices ctx={ctx} speed={speed} />
      <RestDialog kind={rest} onClose={() => setRest(null)} ctx={ctx} totalHitDice={data.level} />
    </Shell>
  );
}

/** What the active effects add to attacks: flat bonus, a die (Bless, Bane), weapon damage, Rage's bonus. */
interface Fx {
  attackBonus: number;
  die: { sides: number; sign: 1 | -1 } | null;
  dieFrom: string;
  weaponDamage: { label: string; roll: Roll }[];
  strengthMelee: number;
}

interface Ctx {
  characterId: string;
  data: SheetData;
  model: BattleModel;
  state: CombatState;
  targetAc: number;
  /** an attack's roll against the target: advantage or disadvantage from both sides' conditions, and why */
  rollFor: (melee: boolean) => AttackRoll;
  /** what the target's conditions do to its save, and its save bonus when the DM shares it */
  targetSaveFor: (ability: string) => ReturnType<typeof targetSave> & { bonus?: number };
  d20Penalty: number;
  turn: Turn;
  incapacitated: boolean;
  noReactions: boolean;
  use: (slot: Slot) => void;
  spendFeature: (f: BattleFeature, amount?: number) => void;
  /** `free`: without a spell slot, from the spell's free casts (a species' or feat's spell, Mystic Arcanum) */
  cast: (spell: BattleSpell, level: number, usePact: boolean, free?: boolean, pool?: boolean) => void;
  castable: (s: BattleSpell) => boolean;
  /** lets a spell the player forgot to prepare be cast anyway */
  castAnyway: (name: string) => void;
  casters: Caster[];
  magicState: MagicState | undefined;
  slotsLeft: (level: number) => number;
  slotTotals: Record<number, number>;
  pact: { level: number; count: number } | null;
  pactLeft: number;
  updateMagic: (change: (m: MagicState) => MagicState) => void;
  updateCombat: (change: (c: CombatState) => CombatState) => void;
  setCharges: (entryId: string, used: number) => void;
  fx: Fx;
  effects: BattleEffect[];
  setEffect: (key: string, on: boolean) => void;
  effectCtx: Parameters<typeof effectFor>[1];
  consume: (entryId: string) => void;
  chargedItemOf: (spell: BattleSpell) => SheetData["items"][number] | undefined;
  /** the other characters of its campaigns' parties */
  party: PartyMemberChoice[];
  /** a magic item's healing or temporary hit points for one of them; answers their name */
  applyToAlly: (target: PartyMemberChoice, kind: "heal" | "tempHp", amount: number) => Promise<string>;
}

// ---- layout pieces

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="relative min-h-[calc(100vh-4rem)] overflow-clip bg-card text-foreground">
      <BattleBackdrop />
      <div className="relative mx-auto max-w-6xl space-y-4 px-3 py-6 sm:px-4 3xl:max-w-[100rem]">{children}</div>
    </div>
  );
}

function Loading() {
  return (
    <Shell>
      <Spinner className="mx-auto my-24 size-6 text-foreground" />
    </Shell>
  );
}

function Panel({ title, icon, children, className, action }: { title?: string; icon?: ReactNode; children: ReactNode; className?: string; action?: ReactNode }) {
  return (
    <section className={cn("rounded-xl border border-border bg-card p-3 shadow-sm sm:p-4", className)}>
      {title && (
        <header className="mb-2 flex items-center gap-2">
          {icon}
          <h2 className="section-heading text-foreground">{title}</h2>
          <span className="flex-1" />
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

function Stat({ label, value, sub, className }: { label: string; value: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex min-w-0 flex-col items-center justify-center rounded-lg border border-border bg-muted px-1 py-1.5 text-center sm:px-2 sm:py-2", className)}>
      <span className="text-sm font-semibold uppercase leading-tight tracking-wide text-muted-foreground sm:text-sm sm:tracking-wider">{label}</span>
      <span className="font-heading text-xl leading-tight text-foreground sm:text-2xl">{value}</span>
      {sub && <span className="line-clamp-2 break-words text-sm leading-tight text-muted-foreground sm:text-sm">{sub}</span>}
    </div>
  );
}

function Chip({ children, tone = "neutral", className }: { children: ReactNode; tone?: "neutral" | "gold" | "red" | "blue" | "green"; className?: string }) {
  const tones = {
    neutral: "border-border bg-muted text-muted-foreground",
    gold: "border-amber-300/40 bg-amber-300/10 text-[var(--warning)]",
    red: "border-red-400/40 bg-red-500/10 text-destructive",
    blue: "border-sky-300/40 bg-sky-400/10 text-[var(--info)]",
    green: "border-emerald-300/40 bg-emerald-400/10 text-[var(--success)]",
  };
  return <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-sm", tones[tone], className)}>{children}</span>;
}

function Header({ id, data, model, onRest }: { id: string; data: SheetData; model: BattleModel; onRest: (k: RestKind) => void }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-end gap-4 pt-2">
      <Link to="/battle" className="absolute left-3 top-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground sm:left-4">
        <ArrowLeftIcon className="size-3.5" /> {t("battle.header.all")}
      </Link>
      {data.portraitUrl ? (
        <img src={data.portraitUrl} alt="" className="mt-4 size-20 rounded-xl border-2 border-amber-200/40 object-cover shadow-2xl sm:size-24" />
      ) : (
        <div className="mt-4 flex size-20 items-center justify-center rounded-xl border-2 border-amber-200/30 bg-muted sm:size-24">
          <SwordIcon className="size-8 text-[var(--warning)]" />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-[var(--warning)] sm:tracking-[0.3em]">{t("battle.header.title")}</p>
        <h1 className="line-clamp-2 break-words font-heading text-3xl tracking-wide text-foreground drop-shadow sm:text-4xl">{data.name}</h1>
        <p className="truncate text-sm text-muted-foreground">
          {data.classLine}
          {data.player ? ` · ${data.player}` : ""}
        </p>
        <div className="mt-1 flex flex-wrap gap-1.5">
          <Chip tone="gold">{t("battle.header.rules", { edition: model.edition })}</Chip>
          {data.attacksPerAction > 1 && <Chip>{t("battle.header.attacks", { count: data.attacksPerAction })}</Chip>}
          {data.defenses.resistances.length > 0 && <Chip tone="blue">{t("battle.header.resists", { list: data.defenses.resistances.join(", ") })}</Chip>}
          {data.defenses.immunities.length > 0 && <Chip tone="green">{t("battle.header.immune", { list: data.defenses.immunities.join(", ") })}</Chip>}
          {data.defenses.vulnerabilities.length > 0 && <Chip tone="red">{t("battle.header.vulnerable", { list: data.defenses.vulnerabilities.join(", ") })}</Chip>}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" asChild>
          <Link to={`/characters/${id}/play`}>
            <FileTextIcon /> {t("battle.header.sheet")}
          </Link>
        </Button>
        <Button size="sm" variant="secondary" onClick={() => onRest("short")}>
          <CoffeeIcon /> {t("play.shortRest")}
        </Button>
        <Button size="sm" onClick={() => onRest("long")} className="bg-primary text-primary-foreground hover:bg-primary/90">
          <BedDoubleIcon /> {t("play.longRest")}
        </Button>
        <Button size="sm" variant="secondary" onClick={() => onRest("dawn")}>
          <SunriseIcon /> {t("play.dawn")}
        </Button>
      </div>
    </div>
  );
}

export function Vitals({
  data,
  model,
  state,
  hp,
  maxHp,
  speed,
  ac,
  onDamage,
  onHeal,
  onTemp,
}: {
  data: SheetData;
  model: BattleModel;
  state: CombatState;
  hp: number;
  maxHp: number;
  speed: number;
  ac: { total: number; changes: string[] };
  onDamage: (n: number) => void;
  onHeal: (n: number) => void;
  onTemp: (n: number) => void;
}) {
  const u = useUnits();
  const [amount, setAmount] = useState("");
  const [more, setMore] = useState(false);
  const { t } = useTranslation();
  const n = Math.max(0, Math.floor(Number(amount) || 0));
  const ratio = maxHp > 0 ? hp / maxHp : 0;
  // on a phone the first four tiles; the rest when asked for
  const extra = cn(!more && "max-sm:hidden");
  const caster = data.spellcasting[0];
  const dicePools = hitDiceOf(data, state, data.level);
  const hitDiceLeft = dicePools.pools.reduce((n, p) => n + dicePools.leftOf(p.sides), 0);
  const apply = (fn: (n: number) => void) => {
    if (n > 0) fn(n);
    setAmount("");
  };
  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1.6fr)]">
      <Panel title={t("vitals.hp")} icon={<HeartIcon className="size-4 text-destructive" />}>
        <div className="flex items-end gap-3">
          <div className="font-heading text-5xl leading-none text-foreground">
            {hp}
            <span className="text-2xl text-muted-foreground"> / {maxHp}</span>
          </div>
          {state.temporaryHitPoints > 0 && <Chip tone="blue">{t("vitals.temporary", { n: state.temporaryHitPoints })}</Chip>}
        </div>
        <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-muted" role="meter" aria-valuemin={0} aria-valuemax={maxHp} aria-valuenow={hp} aria-label={t("vitals.hp")}>
          <div className={cn("h-full rounded-full transition-all", ratio > 0.5 ? "bg-emerald-400" : ratio > 0.25 ? "bg-amber-400" : "bg-red-500")} style={{ width: `${Math.round(ratio * 100)}%` }} />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Input inputMode="numeric" aria-label={t("vitals.amount")} placeholder={t("vitals.amount")} value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} className="h-8 w-24 border-border bg-muted text-foreground" />
          <Button size="sm" variant="destructive" disabled={!n} onClick={() => apply(onDamage)}>
            {t("vitals.damage")}
          </Button>
          <Button size="sm" className="bg-primary text-primary-foreground hover:bg-primary/90" disabled={!n} onClick={() => apply(onHeal)}>
            {t("vitals.heal")}
          </Button>
          <Button size="sm" variant="secondary" disabled={!n} onClick={() => apply(onTemp)}>
            {t("vitals.tempHp")}
          </Button>
        </div>
        <p className="mt-2 text-sm text-muted-foreground">
          {t("vitals.hitDiceLeft", { left: hitDiceLeft, total: data.hitDice || `${data.level}` })}
        </p>
      </Panel>
      {/* four to a row on a phone too: two rows instead of three before the actions */}
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 sm:gap-2">
        <Stat label={t("vitals.ac")} value={ac.total} sub={ac.changes.length ? ac.changes.join(" · ") : data.armor.label + (data.armor.shield ? ` + ${data.armor.shield}` : "")} className={ac.total !== data.armorClass ? "border-sky-300/50" : undefined} />
        <Stat label={t("vitals.initiative")} value={signed(data.initiative)} sub={data.initiativeAdvantage ? t("vitals.advantage") : undefined} />
        <Stat label={t("vitals.speed")} value={u.units === "metric" ? <>{u.distanceNumber(speed)} <span className="normal-case">m</span></> : u.distance(speed)} sub={[data.speeds.fly && t("vitals.fly", { n: u.distanceNumber(data.speeds.fly) }), data.speeds.climb && t("vitals.climb", { n: u.distanceNumber(data.speeds.climb) }), data.speeds.swim && t("vitals.swim", { n: u.distanceNumber(data.speeds.swim) })].filter(Boolean).join(" · ") || undefined} />
        <Stat label={t("vitals.proficiency")} value={signed(data.proficiencyBonus)} />
        <Stat label={t("vitals.passive")} value={data.passivePerception} sub={data.vision.join(", ") || undefined} className={extra} />
        {caster ? <Stat label={t("vitals.spellDc")} value={caster.saveDc} sub={t("vitals.toHit", { bonus: signed(caster.attackBonus), ability: caster.ability })} className={extra} /> : <Stat label={t("vitals.attacksPerAction")} value={data.attacksPerAction} className={extra} />}
        <Stat
          className={extra}
          label={t("vitals.hitDice")}
          value={hitDiceLeft}
          sub={dicePools.multi ? dicePools.pools.map((p) => `${dicePools.leftOf(p.sides)} d${p.sides}`).join(" · ") : data.hitDie ? t("vitals.hitDieEach", { die: data.hitDie, mod: model.mod("CON") }) : undefined}
        />
        <Stat label={t("vitals.saves")} value={<span className="text-sm leading-6">{data.saves.filter((s) => s.proficiency !== "none").map((s) => s.abilityScoreAbbreviation).join(" ") || "—"}</span>} sub={t("vitals.proficient")} className={extra} />
        <button type="button" onClick={() => setMore((m) => !m)} className="col-span-2 py-1 text-sm text-muted-foreground underline sm:hidden">
          {more ? t("vitals.fewer") : t("vitals.more")}
        </button>
      </div>
    </div>
  );
}

export function Status({ data, state, edition, exhaustionText, updateCombat, hp }: { data: SheetData; state: CombatState; edition: "2014" | "2024"; exhaustionText: string; updateCombat: (c: (s: CombatState) => CombatState) => void; hp: number }) {
  const lookup = useLoreLookup();
  const [adding, setAdding] = useState(false);
  const { t } = useTranslation();
  const cond = useConditionTerms();
  // an incapacitating condition ends concentration (withCondition)
  const toggle = (name: string) => updateCombat((c) => withCondition(c, name, !c.conditions.includes(name)));
  return (
    <Panel title={t("status.title")} icon={<BrainIcon className="size-4 text-[var(--info)]" />} action={<Button size="sm" variant="ghost" className="h-7 text-muted-foreground" onClick={() => setAdding((a) => !a)}>{adding ? t("status.done") : t("status.conditions")}</Button>}>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {state.concentration ? (
          <Chip tone="gold">
            {t("status.concentrating", { name: state.concentration })}
            <button
              type="button"
              className="ml-1 underline"
              onClick={() => updateCombat((c) => ({ ...c, concentration: null, effects: (c.effects ?? []).filter((k) => !c.concentration || k.split("@")[0].toLowerCase() !== c.concentration.toLowerCase()) }))}
            >
              {t("status.end")}
            </button>
          </Chip>
        ) : (
          <Chip>{t("status.notConcentrating")}</Chip>
        )}
        {state.conditions.map((name) => {
          const key = lookup("conditions", name, edition);
          return (
            <Chip key={name} tone="red">
              {key ? <LoreLink category="conditions" k={key}>{cond.name(name)}</LoreLink> : cond.name(name)}
              <button type="button" aria-label={t("status.remove", { name: cond.name(name) })} className="ml-0.5" onClick={() => toggle(name)}>
                ×
              </button>
            </Chip>
          );
        })}
        <span className="inline-flex items-center gap-1">
          <span className="text-sm text-muted-foreground">{t("status.exhaustion")}</span>
          <Button size="icon" variant="ghost" className="size-6 text-foreground" aria-label={t("status.lessExhaustion")} onClick={() => updateCombat((c) => ({ ...c, exhaustion: Math.max(0, c.exhaustion - 1) }))}>
            <MinusIcon />
          </Button>
          <span className="w-4 text-center font-semibold">{state.exhaustion}</span>
          <Button size="icon" variant="ghost" className="size-6 text-foreground" aria-label={t("status.moreExhaustion")} onClick={() => updateCombat((c) => ({ ...c, exhaustion: Math.min(6, c.exhaustion + 1) }))}>
            <PlusIcon />
          </Button>
        </span>
        <button
          type="button"
          aria-pressed={state.heroicInspiration}
          onClick={() => updateCombat((c) => ({ ...c, heroicInspiration: !c.heroicInspiration }))}
          className={cn("rounded-full border px-2 py-0.5 text-sm", state.heroicInspiration ? "border-amber-300 bg-amber-300/20 text-[var(--warning)]" : "border-border text-muted-foreground")}
        >
          <SparklesIcon className="mr-1 inline size-3" />
          {edition === "2024" ? t("status.heroicInspiration") : t("status.inspiration")}
        </button>
      </div>
      {exhaustionText && <p className="mt-2 text-sm text-destructive">{t("status.exhaustionLevel", { level: state.exhaustion })} {exhaustionText}</p>}
      {state.conditions.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-sm text-muted-foreground">
          {CONDITIONS.filter((c) => state.conditions.includes(c.name)).map((c) => (
            <li key={c.name}>
              <span className="font-semibold text-muted-foreground">{cond.name(c.name)}.</span> {cond.effect(c.name, c.effect)}
            </li>
          ))}
        </ul>
      )}
      {hp === 0 && (
        <div className="mt-3 rounded-lg border border-red-400/40 bg-destructive/10 p-2 text-sm">
          <p className="font-semibold text-destructive">{t("status.zeroHp")}</p>
          <div className="mt-1 flex flex-wrap gap-4">
            <DeathSaves label={t("status.successes")} value={state.deathSaveSuccesses} tone="bg-emerald-400" onChange={(v) => updateCombat((c) => ({ ...c, deathSaveSuccesses: v }))} />
            <DeathSaves label={t("status.failures")} value={state.deathSaveFailures} tone="bg-red-500" onChange={(v) => updateCombat((c) => ({ ...c, deathSaveFailures: v }))} />
          </div>
          {state.deathSaveSuccesses >= 3 && <p className="mt-1 text-[var(--success)]">{t("status.stable")}</p>}
          {state.deathSaveFailures >= 3 && <p className="mt-1 text-destructive">{t("status.dead")}</p>}
        </div>
      )}
      {adding && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {CONDITIONS.map((c) => (
            <button
              key={c.name}
              type="button"
              title={cond.effect(c.name, c.effect)}
              aria-pressed={state.conditions.includes(c.name)}
              onClick={() => toggle(c.name)}
              className={cn("rounded-full border px-2.5 py-1 text-sm", state.conditions.includes(c.name) ? "border-red-300 bg-red-500/20 text-destructive" : "border-border text-muted-foreground hover:bg-muted")}
            >
              {cond.name(c.name)}
            </button>
          ))}
        </div>
      )}
      <span className="sr-only">{data.name}</span>
    </Panel>
  );
}

/** What is in effect on the character (from its own spells and features, allies' spells, cover) and adding more. */
function Effects({ ctx }: { ctx: Ctx }) {
  const { t } = useTranslation();
  const [adding, setAdding] = useState(false);
  const active = new Set((ctx.state.effects ?? []).map((k) => k.split("@")[0].toLowerCase()));
  // what it could have: its own spells and features that change numbers, and what allies or the table bring
  const own = [...ctx.model.spells.map((sp) => sp.name), ...ctx.model.features.map((f) => f.title)].filter((n) => effectFor(n, ctx.effectCtx));
  const choices = [...new Set([...own, ...PICKABLE_EFFECTS])].filter((k) => !active.has(k.split("@")[0].toLowerCase()));
  return (
    <Panel
      title={t("battle.effects.title")}
      icon={<SparklesIcon className="size-4 text-[var(--info)]" />}
      action={
        <Button size="sm" variant="ghost" className="h-7 text-muted-foreground" onClick={() => setAdding((a) => !a)}>
          {adding ? t("status.done") : t("battle.effects.add")}
        </Button>
      }
    >
      {ctx.effects.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t("battle.effects.none")}<span className="hidden sm:inline"> {t("battle.effects.noneHint")}</span>
        </p>
      ) : (
        <ul className="space-y-1.5">
          {ctx.effects.map((e) => (
            <li key={e.key} className="flex flex-wrap items-center gap-2 text-sm">
              <Chip tone={e.kind === "situation" ? "neutral" : "blue"}>{e.key.replace("@", t("battle.effects.atLevel"))}</Chip>
              <span className="text-sm text-muted-foreground">{e.summary}</span>
              {e.untilNextTurn && <span className="text-sm text-muted-foreground">{t("battle.effects.untilNextTurn")}</span>}
              {e.concentration && <span className="text-sm text-muted-foreground">{t("battle.effects.concentration")}</span>}
              {e.notes && <span className="text-sm text-muted-foreground">{e.notes}</span>}
              <span className="flex-1" />
              <Button size="sm" variant="ghost" className="h-6 text-muted-foreground" aria-label={t("battle.effects.endName", { name: e.name })} onClick={() => ctx.setEffect(e.key, false)}>
                {t("battle.effects.end")}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {adding && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {choices.map((k) => (
            <button
              key={k}
              type="button"
              title={effectFor(k, ctx.effectCtx)?.summary}
              onClick={() => ctx.setEffect(k, true)}
              className="rounded-full border border-border px-2.5 py-1 text-sm text-muted-foreground hover:border-sky-300/60 hover:bg-muted"
            >
              {k.replace("@2", "")}
            </button>
          ))}
        </div>
      )}
    </Panel>
  );
}

function DeathSaves({ label, value, tone, onChange }: { label: string; value: number; tone: string; onChange: (v: number) => void }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="text-sm text-muted-foreground">{label}</span>
      {[1, 2, 3].map((i) => (
        <button key={i} type="button" aria-label={`${label} ${i}`} aria-pressed={value >= i} onClick={() => onChange(value >= i ? i - 1 : i)} className={cn("size-4 rounded-full border border-border", value >= i && tone)} />
      ))}
    </span>
  );
}

/**
 * The fight at a glance, kept on screen while the page scrolls (a game's status bar): hit points and temporary hit
 * points, armor class, movement left, this turn's action, bonus action and reaction (tap one to mark it used), the round
 * and the next turn, and the character's conditions.
 */
function Hud({
  hp,
  maxHp,
  temp,
  ac,
  speed,
  turn,
  setTurn,
  incapacitated,
  noReactions,
  onNextTurn,
  conditions,
}: {
  hp: number;
  maxHp: number;
  temp: number;
  ac: number;
  speed: number;
  turn: Turn;
  setTurn: (c: (t: Turn) => Turn) => void;
  incapacitated: boolean;
  noReactions: boolean;
  onNextTurn: () => void;
  conditions: string[];
}) {
  const u = useUnits();
  const { t } = useTranslation();
  const cond = useConditionTerms();
  const ratio = maxHp > 0 ? Math.min(1, hp / maxHp) : 0;
  const total = speed * (1 + turn.dashes);
  const left = Math.max(0, total - turn.moved);
  const gem = (label: string, short: string, field: "action" | "bonus" | "reaction", disabled: boolean) => {
    const used = turn[field];
    return (
      <button
        type="button"
        aria-pressed={used}
        aria-label={t("battle.colon", { a: label, b: disabled ? t("battle.turn.notPossible") : used ? t("battle.turn.used") : t("battle.turn.ready") })}
        disabled={disabled}
        onClick={() => setTurn((t) => ({ ...t, [field]: !t[field] }))}
        className={cn(
          "flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-2 text-sm font-semibold transition sm:px-2.5 sm:text-sm",
          disabled ? "border-border text-muted-foreground line-through" : used ? "border-border bg-muted text-muted-foreground line-through" : "border-amber-300/60 bg-amber-300/15 text-[var(--warning)] hover:bg-amber-300/25",
        )}
      >
        <span className={cn("size-2.5 rotate-45", used || disabled ? "bg-muted" : "bg-amber-300 shadow-[0_0_8px] shadow-amber-300/70")} />
        <span className="sm:hidden">{short}</span>
        <span className="hidden sm:inline">{label}</span>
      </button>
    );
  };
  return (
    <div className="sticky top-16 z-30 -mx-3 border-y border-border bg-card px-3 py-2 shadow-lg backdrop-blur-md sm:-mx-4 sm:rounded-xl sm:border sm:px-4">
      <div className="flex items-center gap-3">
        <HeartIcon className="size-4 shrink-0 text-destructive" />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-1.5 text-sm">
            <span className="font-heading text-xl leading-none text-foreground">{hp}</span>
            <span className="text-muted-foreground">/ {maxHp}</span>
            {temp > 0 && <span className="rounded bg-sky-400/20 px-1.5 text-sm text-[var(--info)]">{t("battle.hud.temp", { n: temp })}</span>}
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted" role="meter" aria-label={t("vitals.hp")} aria-valuemin={0} aria-valuemax={maxHp} aria-valuenow={hp}>
            <div className={cn("h-full rounded-full transition-all", ratio > 0.5 ? "bg-emerald-400" : ratio > 0.25 ? "bg-amber-400" : "bg-red-500")} style={{ width: `${Math.round(ratio * 100)}%` }} />
          </div>
        </div>
        <span className="flex shrink-0 items-center gap-1 text-sm text-foreground" title={t("vitals.ac")}>
          <ShieldIcon className="size-4 text-[var(--info)]" />
          <span className="font-heading text-lg">{ac}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1 text-sm text-foreground" title={t("battle.hud.movementLeft")}>
          <FootprintsIcon className="size-4 text-muted-foreground" />
          {u.distanceNumber(left)}
          <span className="text-muted-foreground">{u.distanceUnit}</span>
        </span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {gem(t("battle.turn.action"), t("battle.turn.actionShort"), "action", incapacitated)}
        {gem(t("battle.turn.bonus"), t("battle.turn.bonusShort"), "bonus", incapacitated)}
        {gem(t("battle.turn.reaction"), t("battle.turn.reactionShort"), "reaction", noReactions)}
        <span className="flex-1" />
        <span className="hidden text-sm text-muted-foreground sm:inline">{t("battle.turn.round", { n: turn.round })}</span>
        <Button size="sm" onClick={onNextTurn} className="h-9 shrink-0 bg-primary px-2.5 text-primary-foreground hover:bg-primary/90" aria-label={t("battle.turn.next")}>
          <RotateCcwIcon />
          <span className="sm:hidden">{t("battle.turn.nextShort")}</span>
          <span className="hidden sm:inline">{t("battle.turn.next")}</span>
        </Button>
      </div>
      {conditions.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {conditions.map((c) => (
            <span key={c} className="rounded-full border border-violet-300/40 bg-violet-400/15 px-2 py-0.5 text-sm text-[var(--info)]">
              {cond.name(c)}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** A tab of the actions: its icon and name, and a glowing dot while that action is still yours this turn. */
function ActionTab({ value, icon, label, ready }: { value: string; icon: ReactNode; label: string; ready?: boolean }) {
  return (
    <TabsTrigger value={value} className="h-9 shrink-0 gap-1.5 text-muted-foreground data-[state=active]:bg-primary data-[state=active]:text-primary-foreground [&_svg]:size-4">
      {icon}
      {label}
      {ready !== undefined && <span aria-hidden className={cn("size-2 rotate-45", ready ? "bg-amber-300 shadow-[0_0_6px] shadow-amber-300/80" : "bg-muted")} />}
    </TabsTrigger>
  );
}

/** What a spell does, for its name's tooltip: level, casting time, range, duration, what the simulator reads from it, its text. */
function SpellInfo({ spell, effect, spellKey }: { spell: BattleSpell; effect: ReturnType<typeof spellEffect>; spellKey: string | null }) {
  const u = useUnits();
  const { t } = useTranslation();
  const reads = [
    effect.attack && t("battle.spell.attack", { kind: effect.attack }),
    effect.save && (effect.halfOnSave ? t("battle.spell.saveHalf", { ability: effect.save }) : t("battle.spell.save", { ability: effect.save })),
    ...effect.damage.map((r) => t("battle.spell.damage", { beams: effect.beams > 1 ? `${effect.beams} × ` : "", roll: formatRoll(r), avg: average(r) })),
    effect.healing && t("battle.spell.heals", { roll: formatRoll(effect.healing, false), avg: average(effect.healing) }),
    effect.temporary && t("battle.spell.temp", { roll: formatRoll(effect.temporary, false) }),
  ].filter(Boolean);
  return (
    <div className="space-y-2">
      <div>
        <p className="font-heading text-base font-semibold">{spell.name}</p>
        <p className="text-sm text-muted-foreground">
          {spell.level === 0 ? t("battle.spell.cantrip") : t("battle.spell.level", { level: spell.level })}
          {spell.concentration ? ` · ${t("battle.spell.concentration")}` : ""}
          {spell.ritual ? ` · ${t("battle.spell.ritual")}` : ""}
        </p>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm">
        {(
          [
            [t("battle.spell.time"), spell.time],
            [t("battle.spell.range"), u.label(spell.range)],
            [t("battle.spell.duration"), spell.duration],
            [t("battle.spell.components"), spell.components],
          ] as const
        )
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted-foreground">{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
      </dl>
      {reads.length > 0 && (
        <p className="rounded-md bg-muted px-2 py-1 text-sm">
          {t("battle.spell.inFight", { list: reads.join(" · ") })}
          <span className="block text-xs text-muted-foreground">{effect.from === "mechanics" ? t("battle.spell.fromMechanics") : t("battle.spell.fromText")}</span>
        </p>
      )}
      <p className="whitespace-pre-line text-sm leading-relaxed">{plainSpellText(spell.description)}</p>
      {spellKey && (
        <p className="text-sm">
          <LoreLink category="spells" k={spellKey}>
            {t("battle.openCompendium")}
          </LoreLink>
        </p>
      )}
    </div>
  );
}

/** The weapon properties, in plain words (the same in both rules editions unless it says so). */
const PROPERTY_KEYS = {
  Finesse: "finesse",
  Light: "light",
  Heavy: "heavy",
  "Two-Handed": "twoHanded",
  Versatile: "versatile",
  Thrown: "thrown",
  Reach: "reach",
  Ammunition: "ammunition",
  Loading: "loading",
  Special: "special",
} as const;
const propertyKey = (name: string) => (name in PROPERTY_KEYS ? PROPERTY_KEYS[name as keyof typeof PROPERTY_KEYS] : null);

/** What a weapon does, for its name's tooltip: range, each property and its mastery in plain words. */
function WeaponInfo({ weapon, itemKey, mastery }: { weapon: WeaponAttack; itemKey: string | null; mastery: boolean }) {
  const u = useUnits();
  const { t } = useTranslation();
  return (
    <div className="space-y-2 text-sm">
      <p className="font-heading text-base font-semibold">{weapon.name}</p>
      <p>
        {weapon.melee ? t("battle.weapon.melee") : t("battle.weapon.ranged")} · {u.range(weapon.range)} · {formatRoll(weapon.roll)}
      </p>
      {weapon.properties.length > 0 && (
        <ul className="space-y-1">
          {weapon.properties.map((p) => {
            const name = p.replace(/\s*\(.*\)$/, "");
            const pk = propertyKey(name);
            const text = MASTERY[p] ? (mastery ? t("battle.weapon.mastery", { text: MASTERY[p] }) : t("battle.weapon.masteryLater", { text: MASTERY[p] })) : pk ? t(`battle.properties.${pk}`) : undefined;
            return (
              <li key={p}>
                <span className="font-semibold">{p}.</span> {text ?? ""}
              </li>
            );
          })}
        </ul>
      )}
      {!weapon.melee && <p className="text-muted-foreground">{t("battle.weapon.rangeNote")}</p>}
      {itemKey && (
        <LoreLink category="items" k={itemKey}>
          {t("battle.openCompendium")}
        </LoreLink>
      )}
    </div>
  );
}

/** A feature's whole text, for its name's tooltip. */
function FeatureInfo({ f }: { f: BattleFeature }) {
  return (
    <div className="space-y-1.5 text-sm">
      <p className="font-heading text-base font-semibold">{f.title}</p>
      <p className="text-muted-foreground">{[f.slot !== "Other" ? f.slot : null, f.usage].filter(Boolean).join(" · ")}</p>
      <p className="whitespace-pre-line leading-relaxed">{f.text}</p>
    </div>
  );
}

function TurnBar({
  turn,
  setTurn,
  speed,
  incapacitated,
  noReactions,
  onNextTurn,
  forcedDisadvantage,
  d20Penalty,
}: {
  turn: Turn;
  setTurn: (c: (t: Turn) => Turn) => void;
  speed: number;
  incapacitated: boolean;
  noReactions: boolean;
  onNextTurn: () => void;
  forcedDisadvantage: boolean;
  d20Penalty: number;
}) {
  const u = useUnits();
  const { t } = useTranslation();
  const total = speed * (1 + turn.dashes);
  const left = Math.max(0, total - turn.moved);
  const pip = (label: string, used: boolean, field: "action" | "bonus" | "reaction", disabled: boolean) => (
    <button
      type="button"
      aria-pressed={used}
      disabled={disabled}
      onClick={() => setTurn((t) => ({ ...t, [field]: !t[field] }))}
      className={cn(
        "flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold transition",
        disabled ? "border-border text-muted-foreground line-through" : used ? "border-border bg-muted text-muted-foreground line-through" : "border-amber-300/50 bg-amber-300/10 text-[var(--warning)] hover:bg-amber-300/20",
      )}
    >
      <span className={cn("size-2.5 rotate-45", used || disabled ? "bg-muted" : "bg-amber-300")} />
      {label}
    </button>
  );
  return (
    <Panel title={t("battle.turn.title", { n: turn.round })} icon={<TimerIcon className="size-4 text-[var(--warning)]" />} action={
      <Button size="sm" onClick={onNextTurn} className="h-7 bg-primary text-primary-foreground hover:bg-primary/90">
        <RotateCcwIcon /> {t("battle.turn.next")}
      </Button>
    }>
      <div className="flex flex-wrap items-center gap-2">
        {pip(t("battle.turn.action"), turn.action, "action", incapacitated)}
        {pip(t("battle.turn.bonus"), turn.bonus, "bonus", incapacitated)}
        {pip(t("battle.turn.reaction"), turn.reaction, "reaction", noReactions)}
        <div className="flex items-center gap-1.5 rounded-lg border border-border px-2 py-1.5 text-sm">
          <FootprintsIcon className="size-4 text-muted-foreground" />
          <span className="font-semibold">{u.distanceNumber(left)}</span>
          <span className="text-muted-foreground">/ {u.distance(total)}</span>
          <Button size="icon" variant="ghost" className="size-6 text-foreground" aria-label={t("battle.turn.move", { d: u.distance(5) })} onClick={() => setTurn((t) => ({ ...t, moved: Math.min(total, t.moved + 5) }))}>
            <MinusIcon />
          </Button>
          <Button size="icon" variant="ghost" className="size-6 text-foreground" aria-label={t("battle.turn.giveBack", { d: u.distance(5) })} onClick={() => setTurn((t) => ({ ...t, moved: Math.max(0, t.moved - 5) }))}>
            <PlusIcon />
          </Button>
        </div>
      </div>
      {(incapacitated || forcedDisadvantage || d20Penalty > 0) && (
        <p className="mt-2 text-sm text-destructive">
          {incapacitated && `${t("battle.turn.incapacitated")} `}
          {forcedDisadvantage && `${t("battle.turn.disadvantage")} `}
          {d20Penalty > 0 && t("battle.turn.exhaustion", { n: d20Penalty })}
        </p>
      )}
    </Panel>
  );
}

// ---- what the character can do

function Choices({ ctx, speed }: { ctx: Ctx; speed: number }) {
  const u = useUnits();
  const { t } = useTranslation();
  const { model, data } = ctx;
  const bySlot = (slot: Slot) => model.features.filter((f) => f.slot === slot);
  const spellsBy = (slot: Slot) => model.spells.filter((s) => s.slot === slot && ctx.castable(s));
  const itemUsesFor = (slot: "Action" | "Bonus Action" | "Reaction") => (
    <ItemUses
      items={data.items ?? []}
      slot={slot}
      edition={model.edition}
      spent={!!ctx.turn[SLOT_FIELD[slot]!]}
      blocked={slot === "Reaction" ? ctx.noReactions : ctx.incapacitated}
      setCharges={ctx.setCharges}
      consume={ctx.consume}
      tempHp={(n) => ctx.updateCombat((c) => gainTemporary(c, n))}
      heal={(n) => ctx.updateCombat((c) => heal(c, n))}
      markUsed={ctx.use}
      party={ctx.party}
      applyToAlly={ctx.applyToAlly}
    />
  );
  const limited = model.features.filter((f) => f.parsedUsage);
  return (
    <Tabs defaultValue="action" className="gap-3">
      <TabsList className="h-auto w-full justify-start gap-1 flex-wrap border border-border bg-card p-1 backdrop-blur [scrollbar-width:none] sm:flex-wrap">
        <ActionTab value="action" icon={<SwordIcon />} label={t("battle.turn.action")} ready={!ctx.turn.action && !ctx.incapacitated} />
        <ActionTab value="bonus" icon={<ZapIcon />} label={t("battle.turn.bonus")} ready={!ctx.turn.bonus && !ctx.incapacitated} />
        <ActionTab value="reaction" icon={<ShieldIcon />} label={t("battle.turn.reaction")} ready={!ctx.turn.reaction && !ctx.noReactions} />
        <ActionTab value="spells" icon={<SparklesIcon />} label={t("battle.tabs.spells")} />
        <ActionTab value="resources" icon={<ListChecksIcon />} label={t("battle.tabs.resources")} />
        <ActionTab value="items" icon={<BackpackIcon />} label={t("battle.tabs.items")} />
        <ActionTab value="companions" icon={<PawPrintIcon />} label={`${t("battle.tabs.companions")}${(ctx.state.companions ?? []).length ? ` (${ctx.state.companions.length})` : ""}`} />
        <ActionTab value="move" icon={<FootprintsIcon />} label={t("battle.tabs.move")} />
      </TabsList>

      <TabsContent value="action" className="space-y-3">
        <Panel title={data.attacksPerAction > 1 ? t("battle.choices.attackActionN", { count: data.attacksPerAction }) : t("battle.choices.attackAction")} icon={<SwordIcon className="size-4 text-[var(--warning)]" />}>
          <div className="grid gap-2 md:grid-cols-2 3xl:grid-cols-3">
            {[...model.weapons.filter((w) => w.equipped !== false), ...model.offHand.filter((w) => w.equipped !== false && model.offHandAction[w.name] === "Attack"), model.unarmed].map((w) => (
              <WeaponCard key={`${w.name}|${w.mode ?? ""}`} ctx={ctx} weapon={w} slot="Attack" attacks={w.mode === "Off hand" ? 1 : data.attacksPerAction} />
            ))}
          </div>
          {model.weapons.some((w) => w.equipped === false) && (
            <details className="mt-2">
              <summary className="cursor-pointer text-sm text-muted-foreground">{i18n.t("battle.page.packWeapons", { count: new Set(model.weapons.filter((w) => w.equipped === false).map((w) => w.entryId ?? w.name)).size })}</summary>
              <div className="mt-2 grid gap-2 md:grid-cols-2">
                {[...model.weapons, ...model.offHand].filter((w) => w.equipped === false).map((w) => (
                  <WeaponCard key={`${w.name}|${w.mode ?? ""}`} ctx={ctx} weapon={w} slot="Attack" attacks={data.attacksPerAction} />
                ))}
              </div>
            </details>
          )}
          <p className="mt-2 text-sm text-muted-foreground">Grapple or shove: {model.grapple}</p>
          {bySlot("Attack").length > 0 && <FeatureList ctx={ctx} features={bySlot("Attack")} note={t("battle.choices.partOfAttack")} />}
        </Panel>
        {spellsBy("Action").length > 0 && (
          <Panel title={t("battle.choices.castSpell")} icon={<ZapIcon className="size-4 text-[var(--info)]" />}>
            <SpellList ctx={ctx} spells={spellsBy("Action")} />
          </Panel>
        )}
        {bySlot("Action").length > 0 && (
          <Panel title={t("battle.choices.yourFeatures")} icon={<SparklesIcon className="size-4 text-[var(--warning)]" />}>
            <FeatureList ctx={ctx} features={bySlot("Action")} />
          </Panel>
        )}
        {itemUsesFor("Action")}
        <Panel title={t("battle.choices.everyCreature")} icon={<ShieldIcon className="size-4 text-muted-foreground" />}>
          <StandardList ctx={ctx} />
        </Panel>
      </TabsContent>

      <TabsContent value="bonus" className="space-y-3">
        {model.offHand.some((w) => w.equipped !== false && model.offHandAction[w.name] !== "Attack") && (
          <Panel title={t("battle.choices.twoWeapon")} icon={<SwordIcon className="size-4 text-[var(--warning)]" />}>
            <p className="mb-2 text-sm text-muted-foreground">After attacking with a light melee weapon, attack with the other one as a bonus action{model.edition === "2024" ? " (with the Nick mastery it is part of the Attack action instead)" : ""}. No ability modifier to its damage unless it is negative or you have the Two-Weapon Fighting style.</p>
            <div className="grid gap-2 md:grid-cols-2">
              {model.offHand.filter((w) => w.equipped !== false && model.offHandAction[w.name] !== "Attack").map((w) => (
                <WeaponCard key={`${w.name}|off`} ctx={ctx} weapon={w} slot="Bonus Action" attacks={1} />
              ))}
            </div>
          </Panel>
        )}
        {model.bonusStrikes.martialArts && (
          <Panel title={t("battle.choices.unarmed")} icon={<SwordIcon className="size-4 text-[var(--warning)]" />}>
            <p className="mb-2 text-sm text-muted-foreground">
              {t("battle.choices.martialArts")}
              {model.bonusStrikes.flurry ? t("battle.choices.flurry", { count: model.bonusStrikes.flurry }) : ""}
              {t("battle.choices.sameFigures")}
            </p>
            <div className="grid gap-2 md:grid-cols-2">
              <WeaponCard key="unarmed|bonus" ctx={ctx} weapon={model.unarmed} slot="Bonus Action" attacks={model.bonusStrikes.flurry || 1} />
            </div>
          </Panel>
        )}
        <SlotSection ctx={ctx} features={bySlot("Bonus Action")} spells={spellsBy("Bonus Action")} empty={t("battle.choices.noBonus")} />
        {itemUsesFor("Bonus Action")}
      </TabsContent>

      <TabsContent value="reaction" className="space-y-3">
        <Panel title={t("battle.choices.opportunity")} icon={<SwordIcon className="size-4 text-[var(--warning)]" />}>
          <p className="mb-2 text-sm text-muted-foreground">{t("battle.choices.opportunityText")}</p>
          {model.opportunity && <WeaponCard ctx={ctx} weapon={model.opportunity} slot="Reaction" attacks={1} />}
        </Panel>
        <SlotSection ctx={ctx} features={bySlot("Reaction")} spells={spellsBy("Reaction")} empty="" />
        {itemUsesFor("Reaction")}
      </TabsContent>

      <TabsContent value="spells" className="space-y-3">
        <SlotsPanel ctx={ctx} />
        {ctx.magicState && ctx.casters.some((c) => c.prepares) && (
          <Panel title={t("battle.choices.prepare")} icon={<ListChecksIcon className="size-4 text-[var(--info)]" />}>
            <details open={ctx.casters.filter((c) => c.prepares).every((c) => (ctx.magicState!.prepared[c.name] ?? []).length === 0) || undefined}>
              <summary className="cursor-pointer text-sm text-muted-foreground">{t("battle.choices.prepareHint")}</summary>
              <div className="mt-3">
                <PrepareSpells casters={ctx.casters} magic={ctx.magicState} onChange={ctx.updateMagic} />
              </div>
            </details>
          </Panel>
        )}
        {model.spells.length === 0 ? (
          <Panel>
            <p className="text-sm text-muted-foreground">{t("battle.choices.noSpells", { name: data.name })}</p>
          </Panel>
        ) : (
          <Panel title={t("battle.tabs.spells")} icon={<ZapIcon className="size-4 text-[var(--info)]" />}>
            <SpellList ctx={ctx} spells={model.spells} grouped />
          </Panel>
        )}
      </TabsContent>

      <TabsContent value="resources" className="space-y-3">
        <SlotsPanel ctx={ctx} />
        <Panel title={t("battle.choices.limited")} icon={<SparklesIcon className="size-4 text-[var(--warning)]" />}>
          {limited.length === 0 ? <p className="text-sm text-muted-foreground">{t("battle.choices.noLimited")}</p> : <FeatureList ctx={ctx} features={limited} />}
          <div className="mt-2">
            <AddResource data={data} features={model.features} onSave={(r) => ctx.updateCombat((c) => saveResource(c, r))} />
          </div>
        </Panel>
      </TabsContent>

      <TabsContent value="items">
        <Items
          items={data.items ?? []}
          riders={model.riders}
          state={ctx.state}
          edition={model.edition}
          update={ctx.updateCombat}
          setCharges={ctx.setCharges}
          consume={ctx.consume}
          heal={(n) => ctx.updateCombat((c) => heal(c, n))}
          markUsed={ctx.use}
        />
      </TabsContent>

      <TabsContent value="companions">
        <Companions edition={model.edition} state={ctx.state} featureTitles={model.features.map((f) => f.title)} spellNames={model.spells.map((s) => s.name)} own={data.companions} update={ctx.updateCombat} />
      </TabsContent>

      <TabsContent value="move" className="space-y-3">
        <Panel title={t("battle.choices.movement")} icon={<FootprintsIcon className="size-4 text-muted-foreground" />}>
          <ul className="space-y-1 text-sm text-muted-foreground">
            <li>{t("battle.choices.walk", { speeds: [t("battle.choices.walkSpeed", { d: u.distance(speed) }), data.speeds.fly && t("vitals.fly", { n: u.distance(data.speeds.fly) }), data.speeds.climb && t("vitals.climb", { n: u.distance(data.speeds.climb) }), data.speeds.swim && t("vitals.swim", { n: u.distance(data.speeds.swim) })].filter(Boolean).join(", ") })}</li>
            <li>{t("battle.choices.standUp", { d: u.distance(Math.floor(speed / 2)) })}</li>
            <li>{t("battle.choices.difficult")}</li>
            <li>{t("battle.choices.dash", { d: u.distance(speed) })}</li>
          </ul>
        </Panel>
        <Panel title={t("battle.choices.free")} icon={<SparklesIcon className="size-4 text-muted-foreground" />}>
          <ul className="space-y-1 text-sm text-muted-foreground">
            <li>{t("battle.choices.object")}</li>
            <li>{t("battle.choices.speak")}</li>
            {model.features.filter((f) => f.slot === "Other" && /\bfree\b|no action required/i.test(f.text)).map((f) => (
              <li key={f.title}>
                <span className="font-semibold">{f.title}.</span> {f.text.slice(0, 200)}
                {f.text.length > 200 ? "…" : ""}
              </li>
            ))}
          </ul>
        </Panel>
      </TabsContent>
    </Tabs>
  );
}

function SlotSection({ ctx, features, spells, empty }: { ctx: Ctx; features: BattleFeature[]; spells: BattleSpell[]; empty: string }) {
  const { t } = useTranslation();
  if (features.length === 0 && spells.length === 0) return empty ? <Panel><p className="text-sm text-muted-foreground">{empty}</p></Panel> : null;
  return (
    <>
      {features.length > 0 && (
        <Panel title={t("battle.choices.yourFeatures")} icon={<SparklesIcon className="size-4 text-[var(--warning)]" />}>
          <FeatureList ctx={ctx} features={features} />
        </Panel>
      )}
      {spells.length > 0 && (
        <Panel title={t("battle.tabs.spells")} icon={<ZapIcon className="size-4 text-[var(--info)]" />}>
          <SpellList ctx={ctx} spells={spells} />
        </Panel>
      )}
    </>
  );
}

function WeaponCard({ ctx, weapon, slot, attacks }: { ctx: Ctx; weapon: WeaponAttack; slot: Slot; attacks: number }) {
  const u = useUnits();
  const { t } = useTranslation();
  const lookup = useLoreLookup();
  const bonus = weapon.bonus - ctx.d20Penalty + ctx.fx.attackBonus;
  const roll = ctx.rollFor(weapon.melee);
  const chance = hitChanceWithDie(bonus, ctx.targetAc, roll.advantage, ctx.fx.die);
  const hit = chance.hit;
  // a hit within 5 ft on a Paralyzed or Unconscious target is a critical hit
  const crit = roll.autoCrit ? chance.hit : chance.crit;
  // Rage: attacks using Strength (melee; thrown too under the 2024 rules), finesse ones when Strength is the better
  const usesStrength = !weapon.properties.includes("Finesse") || ctx.model.mod("STR") >= ctx.model.mod("DEX");
  const strengthBased = usesStrength && (weapon.mode === "Thrown" ? ctx.model.edition === "2024" : weapon.melee);
  const rage = strengthBased ? ctx.fx.strengthMelee : 0;
  // Great Weapon Fighting raises the average of the dice
  const avgOf = (r: typeof weapon.roll) => (weapon.greatWeapon ? averageGreatWeapon(r, weapon.greatWeapon) : average(r));
  // a magic weapon's extra damage that applies now (always on, or switched on in the Items tab)
  const powers = (weapon.entryId ? ctx.model.riders[weapon.entryId] : undefined) ?? [];
  const on = [
    ...powers.filter((p) => !p.critOnly && (p.always || (ctx.state.active ?? []).includes(`${weapon.entryId}:${p.id}`))),
    // spells on the character that add to weapon hits (Hunter's Mark, Divine Favor, Rage's bonus)
    ...ctx.fx.weaponDamage.map((w, i) => ({ id: `fx${i}`, label: w.label, roll: w.roll, always: true, critOnly: false })),
    ...(rage ? [{ id: "rage", label: "Rage", roll: { dice: [], bonus: rage, type: "" }, always: true, critOnly: false }] : []),
  ];
  const onCrit = powers.filter((p) => p.critOnly);
  const extraAvg = on.reduce((n, p) => n + average(p.roll), 0);
  const extraCrit = on.reduce((n, p) => n + average(critical(p.roll)), 0) + onCrit.reduce((n, p) => n + average(critical(p.roll)), 0);
  const avg = avgOf(weapon.roll) + extraAvg;
  const critAvg = avgOf(critical(weapon.roll)) + extraCrit;
  const expected = (hit - crit) * avg + crit * critAvg;
  const [lo, hi] = rollRange(weapon.roll);
  const itemKey = weapon.kind === "item" ? lookup("items", weapon.itemName ?? weapon.name, ctx.model.edition) : null;
  const field = SLOT_FIELD[slot];
  const spent = field ? ctx.turn[field] : false;
  return (
    <div className="rounded-lg border border-border bg-muted p-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Peek label={t("battle.whatItDoes", { name: weapon.name })} className="truncate font-semibold text-foreground" content={() => <WeaponInfo weapon={weapon} itemKey={itemKey} mastery={weapon.masteryKnown ?? ctx.model.hasWeaponMastery} />}>
              {weapon.name}
            </Peek>
            {weapon.mode && <Chip tone={weapon.current ? "gold" : "neutral"}>{weapon.mode}{weapon.current ? ` · ${t("battle.weaponCard.heldNow")}` : ""}</Chip>}
          </div>
          <div className="text-sm text-muted-foreground">{u.range(weapon.range)}{weapon.properties.length ? ` · ${weapon.properties.join(", ")}` : ""}</div>
        </div>
        <Button size="sm" variant="secondary" className="h-9 min-w-16 sm:h-7" disabled={(ctx.incapacitated && slot !== "Reaction") || spent} onClick={() => ctx.use(slot)}>
          {t("battle.use")}
        </Button>
      </div>
      <div className="mt-2 grid grid-cols-4 gap-1.5 text-center">
        <Mini label={t("battle.weaponCard.toHit")} value={`${signed(bonus)}${ctx.fx.die ? `${ctx.fx.die.sign > 0 ? "+" : "−"}1d${ctx.fx.die.sides}` : ""}`} sub={ctx.fx.die ? ctx.fx.dieFrom : undefined} />
        <Mini label={t("battle.weaponCard.damage")} value={`${formatRoll(weapon.roll, false)}${on.map((p) => `+${formatRoll(p.roll, false)}`).join("")}`} sub={`${t("battle.weaponCard.avg", { n: +avg.toFixed(1) })} · ${lo}–${hi}${on.length ? "+" : ""}`} />
        <Mini label={t("battle.weaponCard.critical")} value={formatRoll(critical(weapon.roll), false)} sub={t("battle.weaponCard.avg", { n: +critAvg.toFixed(1) })} />
        <Mini label={t("battle.weaponCard.vsAc", { ac: ctx.targetAc })} value={percent(hit)} sub={t("battle.weaponCard.perAttack", { n: expected.toFixed(1) })} />
      </div>
      <RollNote roll={roll} />
      <p className="mt-1.5 text-sm text-muted-foreground">
        {weapon.roll.type}
        {attacks > 1 ? ` · ${t(slot === "Bonus Action" ? "battle.weaponCard.perFlurry" : "battle.weaponCard.perAction", { count: attacks, n: (expected * attacks).toFixed(1) })}` : ""}
        {crit > 0.05 ? ` · ${t("battle.weaponCard.critChance", { p: percent(crit) })}` : ""}
      </p>
      {on.map((p) => (
        <p key={p.id} className="mt-1 text-sm text-destructive">
          +{formatRoll(p.roll)} ({p.label.toLowerCase()})
        </p>
      ))}
      {(weapon.notes ?? []).map((n) => (
        <p key={n} className="mt-1 text-sm text-[var(--info)]">
          {n}
        </p>
      ))}
      {(weapon.masteryKnown ?? ctx.model.hasWeaponMastery) && weapon.properties.filter((p) => MASTERY[p]).map((p) => (
        <p key={p} className="mt-1 text-sm text-[var(--warning)]">
          <span className="font-semibold">{t("battle.weaponCard.masteryOf", { name: p })}</span> {MASTERY[p]}
        </p>
      ))}
    </div>
  );
}

function Mini({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="rounded-md bg-muted px-1 py-1">
      <div className="text-sm uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="truncate text-sm font-semibold text-foreground">{value}</div>
      {sub && <div className="truncate text-sm text-muted-foreground">{sub}</div>}
    </div>
  );
}

function UsePips({ max, spent }: { max: number; spent: number }) {
  const { t } = useTranslation();
  return (
    <span className="inline-flex gap-0.5" role="img" aria-label={t("battle.pipsLeft", { left: max - spent, max })}>
      {Array.from({ length: Math.min(max, 20) }, (_, i) => (
        <span key={i} className={cn("size-2.5 rotate-45 border border-amber-300/60", i < max - spent ? "bg-amber-300" : "bg-transparent")} />
      ))}
    </span>
  );
}

const RECHARGE_IDS = ["turn", "short", "long", "rage", "dawn", "never"] as const;

function FeatureList({ ctx, features, note }: { ctx: Ctx; features: BattleFeature[]; note?: string }) {
  return (
    <ul className="mt-1 space-y-2">
      {note && <li className="text-sm uppercase tracking-wider text-muted-foreground">{note}</li>}
      {features.map((f) => (
        <FeatureItem key={usesKeyOf(f)} ctx={ctx} f={f} />
      ))}
    </ul>
  );
}

function FeatureItem({ ctx, f }: { ctx: Ctx; f: BattleFeature }) {
  const { t } = useTranslation();
  const u = f.parsedUsage;
  const pool = u?.kind === "pool" ? findPool(ctx.model.features, u.pool) : undefined;
  const counted = u?.kind === "count" ? u : pool?.parsedUsage?.kind === "count" ? pool.parsedUsage : null;
  const owner = u?.kind === "count" ? usesKeyOf(f) : pool && usesKeyOf(pool);
  const regainOne = u?.kind === "count" ? f.regainOnShort : !!pool?.regainOnShort;
  const spent = owner ? (ctx.state.uses[owner] ?? 0) : 0;
  const left = counted ? Math.max(0, counted.max - spent) : null;
  // big pools (Lay on Hands' hit points) and features that cost several points spend more than one at a time
  const [amount, setAmount] = useState(String(f.cost));
  const n = Math.max(1, Math.floor(Number(amount) || 1));
  const many = !!counted && (counted.max > 10 || f.cost > 1);
  const field = SLOT_FIELD[f.slot];
  const blocked = (field && ctx.turn[field]) || (f.slot === "Reaction" ? ctx.noReactions : ctx.incapacitated && f.slot !== "Other");
  return (
    <li className="rounded-lg border border-border bg-muted p-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <Peek label={t("battle.whatItDoes", { name: f.title })} className="font-semibold text-foreground" content={() => <FeatureInfo f={f} />}>
          {f.title}
        </Peek>
        {f.slot !== "Other" && <Chip>{f.slot}</Chip>}
        {u?.kind === "pool" && <Chip tone="gold">{t("battle.feature.usesPool", { cost: f.cost > 1 ? `${f.cost} ` : "", pool: u.pool })}</Chip>}
        {f.dice && <Chip tone="blue">{f.dice}</Chip>}
        {counted && (
          <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
            <UsePips max={counted.max} spent={spent} /> {left}/{counted.max} {RECHARGE_IDS.includes(counted.recharge) ? t(`battle.recharge.${counted.recharge}`) : counted.recharge}
            {regainOne ? ` ${t("battle.feature.oneBack")}` : ""}
          </span>
        )}
        <span className="flex-1" />
        {many && (
          <Input inputMode="numeric" aria-label={t("battle.feature.howMuch", { name: f.title })} value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} className="h-9 w-14 border-border bg-muted text-center text-foreground sm:h-7" />
        )}
        {(counted || f.slot !== "Other") && (
          <Button size="sm" variant="secondary" className="h-9 min-w-16 sm:h-7" disabled={!!blocked || (left !== null && left < (many ? n : 1))} onClick={() => ctx.spendFeature(f, many ? n : 1)}>
            {many ? t("battle.spend") : t("battle.use")}
          </Button>
        )}
        {f.resource && (
          <ResourceControls
            characterId={ctx.characterId}
            data={ctx.data}
            features={ctx.model.features}
            feature={f}
            effectOn={(ctx.state.effects ?? []).includes(customKey(f.resource.id))}
            onSwitch={(on) => ctx.setEffect(customKey(f.resource!.id), on)}
            onSave={(r) => ctx.updateCombat((c) => saveResource(c, r))}
            onRemove={(id) => ctx.updateCombat((c) => removeResource(c, id))}
          />
        )}
        {counted && spent > 0 && owner && (
          <Button size="sm" variant="ghost" className="h-9 text-muted-foreground sm:h-7" onClick={() => ctx.updateCombat((c) => ({ ...c, uses: { ...c.uses, [owner]: Math.max(0, (c.uses[owner] ?? 0) - (many ? n : 1)) } }))}>
            <Undo2Icon /> {t("battle.undo")}
          </Button>
        )}
      </div>
      <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{f.text}</p>
    </li>
  );
}

function StandardList({ ctx }: { ctx: Ctx }) {
  const { t } = useTranslation();
  const lookup = useLoreLookup();
  return (
    <ul className="grid gap-2 sm:grid-cols-2 3xl:grid-cols-3">
      {ctx.model.standard.map((a) => {
        const key = a.lore ? lookup("actions", a.lore, ctx.model.edition) : null;
        return (
          <li key={a.name} className="flex items-start gap-2 rounded-lg border border-border bg-muted p-2">
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-foreground">{key ? <LoreLink category="actions" k={key}>{a.name}</LoreLink> : a.name}</div>
              <p className="text-sm text-muted-foreground">{a.text}</p>
            </div>
            <Button size="sm" variant="ghost" className="h-7 text-muted-foreground" disabled={ctx.turn.action || ctx.incapacitated} onClick={() => ctx.use("Action")}>
              {t("battle.use")}
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

function SlotsPanel({ ctx }: { ctx: Ctx }) {
  const { t } = useTranslation();
  const ordinal = useOrdinal();
  const levels = Object.keys(ctx.slotTotals).map(Number).sort((a, b) => a - b);
  if (levels.length === 0 && !ctx.pact) return null;
  return (
    <Panel title={t("battle.slots.title")} icon={<ZapIcon className="size-4 text-[var(--info)]" />}>
      <div className="flex flex-wrap gap-3">
        {levels.map((level) => {
          const total = ctx.slotTotals[level];
          const left = ctx.slotsLeft(level);
          return (
            <div key={level} className="rounded-lg border border-border bg-muted px-2.5 py-1.5">
              <div className="text-sm uppercase tracking-wider text-muted-foreground">{t("battle.slots.level", { level: ordinal(level) })}</div>
              <div className="mt-1 flex gap-1">
                {Array.from({ length: total }, (_, i) => (
                  <button
                    key={i}
                    type="button"
                    aria-label={i < left ? t("battle.slots.spend", { level: ordinal(level) }) : t("battle.slots.getBack", { level: ordinal(level) })}
                    onClick={() => ctx.updateMagic((m) => (i < left ? expendSlot(m, level, total) : restoreSlot(m, level)))}
                    className={cn("size-4 rounded-full border border-sky-300/60", i < left ? "bg-sky-400" : "bg-transparent")}
                  />
                ))}
              </div>
            </div>
          );
        })}
        {ctx.pact && (
          <div className="rounded-lg border border-violet-300/30 bg-muted px-2.5 py-1.5">
            <div className="text-sm uppercase tracking-wider text-muted-foreground">{t("battle.slots.pact", { level: ordinal(ctx.pact.level) })}</div>
            <div className="mt-1 flex gap-1">
              {Array.from({ length: ctx.pact.count }, (_, i) => (
                <button
                  key={i}
                  type="button"
                  aria-label={i < ctx.pactLeft ? t("battle.slots.spendPact") : t("battle.slots.getBackPact")}
                  onClick={() => ctx.updateMagic((m) => setPactSpent(m, m.expendedPactSlots + (i < ctx.pactLeft ? 1 : -1), ctx.pact!.count))}
                  className={cn("size-4 rounded-full border border-violet-300/60", i < ctx.pactLeft ? "bg-violet-400" : "bg-transparent")}
                />
              ))}
            </div>
          </div>
        )}
      </div>
      <p className="mt-2 text-sm text-muted-foreground">{t("battle.slots.shared")}</p>
    </Panel>
  );
}

function SpellList({ ctx, spells, grouped }: { ctx: Ctx; spells: BattleSpell[]; grouped?: boolean }) {
  const { t } = useTranslation();
  const ordinal = useOrdinal();
  const all = [...spells].sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
  if (!grouped) return <div className="grid gap-2 md:grid-cols-2 3xl:grid-cols-3">{all.map((s) => <SpellCard key={`${s.name}|${s.level}|${s.origin}|${s.item?.entryId ?? ""}`} ctx={ctx} spell={s} />)}</div>;
  // spells the character has but cannot cast now (a wizard's unprepared spellbook) go last, folded away
  const sorted = all.filter((s) => ctx.castable(s) && !s.item);
  const resting = all.filter((s) => !ctx.castable(s));
  // spells cast from magic items, by item
  const fromItems = all.filter((s) => s.item);
  const levels = [...new Set(sorted.map((s) => s.level))];
  return (
    <div className="flex flex-col gap-4">
      {resting.length > 0 && (
        <details className="order-last rounded-lg border border-dashed border-border p-2">
          <summary className="cursor-pointer text-sm font-semibold uppercase tracking-wider text-muted-foreground">{t("battle.spells.notPrepared", { n: resting.length })}</summary>
          <div className="mt-2 grid gap-2 md:grid-cols-2">
            {resting.map((s) => (
              <SpellCard key={`${s.name}|${s.level}|${s.origin}|${s.item?.entryId ?? ""}`} ctx={ctx} spell={s} />
            ))}
          </div>
        </details>
      )}
      {levels.map((level) => (
        <div key={level}>
          <h3 className="mb-1.5 text-sm font-semibold uppercase tracking-wider text-muted-foreground">{level === 0 ? t("battle.spells.cantrips") : t("battle.slots.level", { level: ordinal(level) })}</h3>
          <div className="grid gap-2 md:grid-cols-2">
            {sorted.filter((s) => s.level === level).map((s) => (
              <SpellCard key={`${s.name}|${s.level}|${s.origin}|${s.item?.entryId ?? ""}`} ctx={ctx} spell={s} />
            ))}
          </div>
        </div>
      ))}
      {fromItems.length > 0 && (
        <div>
          <h3 className="mb-1.5 text-sm font-semibold uppercase tracking-wider text-[var(--info)]">{t("battle.spells.fromItems")}</h3>
          <div className="grid gap-2 md:grid-cols-2">
            {[...fromItems].sort((a, b) => a.castingName.localeCompare(b.castingName) || a.item!.cost - b.item!.cost).map((s) => (
              <SpellCard key={`${s.name}|${s.level}|${s.origin}|${s.item?.entryId ?? ""}`} ctx={ctx} spell={s} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function SpellCard({ ctx, spell }: { ctx: Ctx; spell: BattleSpell }) {
  const u = useUnits();
  const { t } = useTranslation();
  const ordinal = useOrdinal();
  const lookup = useLoreLookup();
  const item = ctx.chargedItemOf(spell);
  const chargesLeft = item ? Math.max(0, (item.charges ?? 0) - item.chargesUsed) : 0;
  // free casts without a slot (a species' or feat's spell, Mystic Arcanum, which slots never cast)
  const freeCasts = !spell.item && spell.level > 0 ? spell.free : null;
  const freeLeft = freeCasts ? Math.max(0, freeCasts.uses - (ctx.state.uses[freeCastKey(spell.name)] ?? 0)) : 0;
  const slotsAllowed = !freeCasts || freeCasts.slots;
  const levels = spell.item
    ? itemLevels(spell, chargesLeft)
    : spell.level === 0
      ? [0]
      : !slotsAllowed
        ? []
        : Array.from({ length: 10 - spell.level }, (_, i) => spell.level + i).filter((l) => (ctx.slotTotals[l] ?? 0) > 0 || l === spell.level);
  const pactUsable = !spell.item && slotsAllowed && !!ctx.pact && spell.level > 0 && spell.level <= ctx.pact.level;
  const firstFree = levels.find((l) => ctx.slotsLeft(l) > 0);
  // or with points of a pool (Shadow Arts' Darkness: 1 Focus Point)
  const poolOwner = !spell.item && spell.level > 0 && spell.poolCast ? findPool(ctx.model.features, spell.poolCast.pool) : undefined;
  const poolLeft = poolOwner ? (usesLeft(poolOwner.parsedUsage, ctx.state.uses, usesKeyOf(poolOwner)) ?? 0) : 0;
  const [choice, setChoice] = useState<string>(
    spell.item
      ? String(spell.item.level)
      : freeCasts && (freeLeft > 0 || !slotsAllowed)
        ? "free"
        : poolOwner && (poolLeft >= spell.poolCast!.cost || !firstFree)
          ? "pool"
          : pactUsable && ctx.pactLeft > 0
            ? "pact"
            : String(firstFree ?? spell.level),
  );
  const usePact = choice === "pact";
  const useFree = choice === "free" && !!freeCasts;
  const usePool = choice === "pool" && !!poolOwner;
  const castAt = useFree || usePool ? spell.level : usePact && ctx.pact ? ctx.pact.level : Number(choice);
  const cast = { damageBonus: spell.damageBonus, damageBonusFrom: spell.damageBonusFrom };
  const effect = spellEffect(spell, castAt, ctx.data.level, spell.modifier, cast);
  // how the spell's growing term is worked out at this level, written down when asked for
  const explain = (key: string) => {
    const trace = new TraceRecorder();
    spellEffect(spell, castAt, ctx.data.level, spell.modifier, { ...cast, trace });
    return trace.get(key);
  };
  const traced = effect.damage[0] ?? effect.healing;
  const key = lookup("spells", spell.name, ctx.model.edition);
  const ready = ctx.castable(spell);
  const field = SLOT_FIELD[spell.slot];
  const spent = field ? ctx.turn[field] : false;
  const needsAttunement = !!spell.item && !!item?.requiresAttunement && !item.attuned;
  const noSlot = spell.item
    ? chargesFor(spell, castAt) > chargesLeft
    : item
      ? item.chargesUsed >= (item.charges ?? 0)
      : spell.level > 0 && (useFree ? freeLeft <= 0 : usePool ? poolLeft < spell.poolCast!.cost : usePact ? ctx.pactLeft <= 0 : ctx.slotsLeft(castAt) <= 0);
  const blocked = spell.slot === "Reaction" ? ctx.noReactions : ctx.incapacitated;
  const bonus = spell.attackBonus - ctx.d20Penalty + ctx.fx.attackBonus;
  // touch and melee spell attacks count as melee for the target's conditions (Prone)
  const attackRollOf = ctx.rollFor(effect.attack === "melee");
  const save = effect.save ? ctx.targetSaveFor(effect.save) : null;
  return (
    <div className={cn("rounded-lg border bg-muted p-3", ready ? "border-border" : "border-dashed border-input")}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-foreground">
            <Peek label={t("battle.whatItDoes", { name: spell.name })} content={() => <SpellInfo spell={spell} effect={effect} spellKey={key} />}>
              {spell.name}
            </Peek>
            {spell.concentration && <span title={t("battle.spell.concentration")} className="ml-1.5 rounded bg-amber-300/20 px-1 text-sm text-[var(--warning)]">C</span>}
            {spell.ritual && <span title={t("battle.spell.ritual")} className="ml-1 rounded bg-muted px-1 text-sm text-muted-foreground">R</span>}
          </div>
          <div className="text-sm text-muted-foreground">
            {[spell.time, spell.range && u.label(spell.range), spell.duration, spell.components].filter(Boolean).join(" · ")}
          </div>
          {!ready && (
            <div className="text-sm text-[var(--warning)]">
              {t("battle.spells.notPreparedShort")}{" "}
              <button type="button" className="underline hover:text-[var(--warning)]" onClick={() => ctx.castAnyway(spell.name)}>
                {t("battle.spells.castAnyway")}
              </button>
            </div>
          )}
          {needsAttunement && <div className="text-sm text-[var(--warning)]">{t("battle.page.attuneFirst", { name: item!.name })}</div>}
        </div>
        {spell.item && levels.length > 1 ? (
          <select aria-label={t("battle.spells.charges")} value={choice} onChange={(e) => setChoice(e.target.value)} className="h-9 rounded-md sm:h-7 border border-violet-300/40 bg-muted px-1 text-sm text-[var(--info)]">
            {levels.map((l) => (
              <option key={l} value={l}>
                {t("battle.spells.chargesAt", { level: ordinal(l), n: chargesFor(spell, l), left: chargesLeft })}
              </option>
            ))}
          </select>
        ) : spell.item ? (
          <span className="rounded-md border border-violet-300/40 px-1.5 py-1 text-sm text-[var(--info)]">
            {chargesFor(spell, castAt) ? t("battle.spells.chargesOf", { n: chargesFor(spell, castAt), left: chargesLeft }) : t("battle.spells.noCharge")}
          </span>
        ) : item && (
          <span className="rounded-md border border-violet-300/40 px-1.5 py-1 text-sm text-[var(--info)]">
            {t("battle.spells.itemCharges", { name: item.name, n: Math.max(0, (item.charges ?? 0) - item.chargesUsed) })}
          </span>
        )}
        {spell.level > 0 && !item && (
          <select aria-label={t("battle.spells.castWith")} value={choice} onChange={(e) => setChoice(e.target.value)} className="h-9 rounded-md sm:h-7 border border-border bg-muted px-1 text-sm text-foreground">
            {freeCasts && (
              <option value="free">
                {t(freeCasts.arcanum ? "battle.spells.freeArcanum" : "battle.spells.freeCast", { left: freeLeft, uses: freeCasts.uses })}
              </option>
            )}
            {poolOwner && (
              <option value="pool">
                {t("battle.spells.poolOption", { cost: spell.poolCast!.cost, pool: poolOwner.title, left: poolLeft })}
              </option>
            )}
            {levels.map((l) => (
              <option key={l} value={l}>
                {t("battle.spells.slotLeft", { level: ordinal(l), n: ctx.slotsLeft(l) })}
              </option>
            ))}
            {pactUsable && <option value="pact">{t("battle.spells.pactLeft", { level: ordinal(ctx.pact!.level), n: ctx.pactLeft })}</option>}
          </select>
        )}
        <Button size="sm" className="h-9 min-w-16 bg-primary text-primary-foreground hover:bg-primary/90 sm:h-7" disabled={!ready || noSlot || spent || blocked || needsAttunement} onClick={() => ctx.cast(spell, castAt, usePact, useFree, usePool)}>
          {t("battle.spells.cast")}
        </Button>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5 text-sm">
        {effect.attack && <Chip tone="gold">{t("battle.spells.attackChip", { bonus: signed(bonus), kind: effect.attack, p: percent(hitChanceWithDie(bonus, ctx.targetAc, attackRollOf.advantage, ctx.fx.die).hit), ac: ctx.targetAc })}</Chip>}
        {effect.save && <Chip tone="gold">{t("battle.spells.saveChip", { dc: spell.saveDc, ability: effect.save })}{effect.halfOnSave ? ` · ${t("battle.spells.halfOnSuccess")}` : ""}</Chip>}
        {save && (save.autoFail || save.advantage !== "normal" || save.bonus !== undefined || save.notes.length > 0) && (
          <Chip tone={save.autoFail ? "red" : "blue"}>
            {save.autoFail
              ? save.notes[0]
              : [save.bonus !== undefined && t("battle.spells.fails", { p: percent(failChanceWith(spell.saveDc, save.bonus, save.advantage)), bonus: signed(save.bonus) }), ...save.notes].filter(Boolean).join(" · ")}
          </Chip>
        )}
        {effect.damage.map((r) => (
          <Chip key={r.type} tone="red">
            {effect.beams > 1 ? `${effect.beams} × ` : ""}
            {formatRoll(r)} ({t("battle.weaponCard.avg", { n: average(r) })}{effect.attack ? `, ${t("battle.spells.crit", { roll: formatRoll(critical(r), false) })}` : ""})
          </Chip>
        ))}
        {effect.beams > 1 && effect.damage[0] && <Chip>{t("battle.spells.allHit", { n: (effect.beams * average(effect.damage[0])).toFixed(1) })}</Chip>}
        {effect.healing && <Chip tone="green">{t("battle.spells.heals", { roll: formatRoll(effect.healing, false), avg: average(effect.healing) })}</Chip>}
        {traced && (
          <WhyValue
            characterId={ctx.characterId}
            traceKey={spellTraceKey(spell.name, castAt, "dice")}
            label={effect.damage.length ? t("battle.spells.damageDice", { name: spell.name }) : t("battle.spells.healingDice", { name: spell.name })}
            explain={explain}
            shown={traced.dice.reduce((n, d) => n + d.count, 0)}
          />
        )}
        {effect.temporary && <Chip tone="blue">{t("battle.spell.temp", { roll: formatRoll(effect.temporary, false) })}</Chip>}
        {castAt > spell.level && spell.level > 0 && (effect.upcastDice.length > 0 || effect.upcastHealing.length > 0) && <Chip tone="blue">{t("battle.spells.upcast", { count: castAt - spell.level })}</Chip>}
        {spell.damageBonusFrom && <Chip tone="gold">+{spell.damageBonus} {spell.damageBonusFrom}</Chip>}
        <Chip>{spell.castingName ? `${spell.castingName} · ` : ""}{spell.slot === "Other" ? spell.time : spell.slot}</Chip>
      </div>
      {effect.attack && <RollNote roll={attackRollOf} />}
      {effect.upcastNote && <p className="mt-1.5 text-sm text-[var(--info)]">{t("battle.spells.higherSlot", { note: effect.upcastNote })}</p>}
      <details className="mt-1.5 text-sm text-muted-foreground">
        <summary className="cursor-pointer text-muted-foreground">{t("builder.page.description")}</summary>
        <p className="mt-1 whitespace-pre-line">{plainSpellText(spell.description)}</p>
      </details>
    </div>
  );
}

/** The charges an item spell costs at a level: its cost, plus one per level above the item's own when it allows that. */
function chargesFor(spell: BattleSpell, level: number): number {
  return spell.item ? spell.item.cost + Math.max(0, level - spell.item.level) : 0;
}

/** The levels an item can cast its spell at: its own, and higher ones for more charges (no more than it allows, 9th at most). */
function itemLevels(spell: BattleSpell, chargesLeft: number): number[] {
  const it = spell.item!;
  if (!it.upcast || it.level === 0) return [it.level];
  const most = Math.max(it.cost, Math.min(it.maxCost ?? Infinity, chargesLeft));
  return Array.from({ length: Math.min(9, it.level + most - it.cost) - it.level + 1 }, (_, i) => it.level + i);
}

// ---- rests

/**
 * Hit dice by size: one pool per die (a fighter 5 / wizard 2 has 5 d10 and 2 d6). A single-class character keeps
 * the one count it always had; a multiclass character's spent dice are kept per size ("Hit Dice d10" in uses).
 */
function hitDiceOf(data: SheetData, state: CombatState, total: number) {
  const pools = data.hitDicePools?.length ? data.hitDicePools : [{ sides: data.hitDie ?? 8, count: total }];
  const multi = pools.length > 1;
  const key = (sides: number) => `Hit Dice d${sides}`;
  const leftOf = (sides: number) => {
    const count = pools.find((p) => p.sides === sides)?.count ?? 0;
    return Math.max(0, count - (multi ? (state.uses[key(sides)] ?? 0) : state.hitDiceSpent));
  };
  return { pools, multi, leftOf, key };
}

/** A rest, or a new day: dawn brings back what is once a day, and no rest does. */
export type RestKind = "short" | "long" | "dawn";

export function RestDialog({ kind, onClose, ctx, totalHitDice }: { kind: RestKind | null; onClose: () => void; ctx: Pick<Ctx, "data" | "model" | "state" | "updateCombat" | "updateMagic" | "effectCtx" | "pact">; totalHitDice: number }) {
  const { t } = useTranslation();
  const { data, model, state } = ctx;
  const [dice, setDice] = useState(0);
  const [rolled, setRolled] = useState<number[] | null>(null);
  const [size, setSize] = useState<number | null>(null);
  const { pools, multi, leftOf, key } = hitDiceOf(data, state, totalHitDice);
  const con = model.mod("CON");
  // a multiclass character picks which hit dice to spend (the biggest with some left, to start)
  const die = size ?? pools.find((p) => leftOf(p.sides) > 0)?.sides ?? pools[0]?.sides ?? 8;
  const left = leftOf(die);
  const averageHeal = dice * Math.max(0, Math.floor(die / 2) + 1 + con);
  const spent = (f: BattleFeature) => (state.uses[usesKeyOf(f)] ?? 0) > 0;
  // features' uses and spells' free casts
  const restables = restablesOf(model);
  const shortBack = restables.filter((f) => comesBackOn(f, "short") && spent(f));
  const longBack = restables.filter((f) => comesBackOn(f, "long") && spent(f));
  const dawnBack = restables.filter((f) => comesBackOn(f, "dawn") && spent(f));
  const close = () => {
    setDice(0);
    setRolled(null);
    onClose();
  };
  const finishShort = (healed: number) => {
    ctx.updateCombat((c) => {
      const rested = { ...restShort(c, restables, healed, dice), effects: (c.effects ?? []).filter((k) => effectFor(k, ctx.effectCtx)?.longLasting) };
      // a multiclass character's spent dice are kept by size too
      return multi && dice > 0 ? { ...rested, uses: { ...rested.uses, [key(die)]: (rested.uses[key(die)] ?? 0) + dice } } : rested;
    });
    if (ctx.pact) ctx.updateMagic(slotsShort);
    toast(t("rest.savingShort"));
    close();
  };
  const finishLong = () => {
    ctx.updateCombat((c) => {
      const rested = restLong(c, restables, totalHitDice, model.edition);
      if (!multi) return rested;
      // dice back by size, the biggest first: all of them (2024) or half the total (2014)
      let back = model.edition === "2024" ? Infinity : Math.max(1, Math.floor(totalHitDice / 2));
      const uses = { ...rested.uses };
      for (const p of pools) {
        const spent = c.uses[key(p.sides)] ?? 0;
        const regained = Math.min(spent, back);
        back -= regained;
        if (spent - regained > 0) uses[key(p.sides)] = spent - regained;
        else delete uses[key(p.sides)];
      }
      return { ...rested, uses };
    });
    ctx.updateMagic(slotsLong);
    toast(t("rest.savingLong"));
    close();
  };
  const finishDawn = () => {
    ctx.updateCombat((c) => newDay(c, restables));
    toast(t("rest.savingDawn"));
    close();
  };
  return (
    <Dialog open={kind !== null} onOpenChange={(o) => !o && close()}>
      <DialogContent>
        {kind === "dawn" ? (
          <>
            <DialogHeader>
              <DialogTitle>{t("rest.dawn")}</DialogTitle>
              <DialogDescription>{t("rest.dawnText")}</DialogDescription>
            </DialogHeader>
            <ul className="list-disc space-y-1 pl-5 text-sm">
              <li>{t("rest.comesBack", { list: dawnBack.length ? dawnBack.map((f) => f.title).join(", ") : t("rest.nothingDawn") })}</li>
            </ul>
            <DialogFooter>
              <Button onClick={finishDawn}>{t("rest.newDay")}</Button>
            </DialogFooter>
          </>
        ) : kind === "short" ? (
          <>
            <DialogHeader>
              <DialogTitle>{t("rest.short")}</DialogTitle>
              <DialogDescription>
                {t("rest.shortText", { sign: con >= 0 ? "+" : "−", con: Math.abs(con) })}{" "}
                {multi ? t("rest.youHaveMulti", { list: pools.map((p) => `${leftOf(p.sides)} d${p.sides}`).join(t("rest.and")) }) : t("rest.youHave", { left, total: totalHitDice, die })}
              </DialogDescription>
            </DialogHeader>
            {multi && (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("rest.whichDice")}>
                {pools.map((p) => (
                  <Button
                    key={p.sides}
                    size="sm"
                    variant={p.sides === die ? "default" : "outline"}
                    disabled={leftOf(p.sides) === 0}
                    onClick={() => {
                      setSize(p.sides);
                      setDice(0);
                      setRolled(null);
                    }}
                  >
                    {t("rest.poolLeft", { die: p.sides, left: leftOf(p.sides) })}
                  </Button>
                ))}
              </div>
            )}
            <div className="flex items-center gap-2">
              <Button size="icon" variant="outline" aria-label={t("rest.fewer")} onClick={() => setDice((d) => Math.max(0, d - 1))}>
                <MinusIcon />
              </Button>
              <span className="w-24 text-center text-lg font-semibold">
                {dice} d{die}
              </span>
              <Button size="icon" variant="outline" aria-label={t("rest.more")} onClick={() => setDice((d) => Math.min(left, d + 1))}>
                <PlusIcon />
              </Button>
            </div>
            {rolled && (
              <p className="text-sm">
                {t("rest.rolled")} {rolled.join(" + ")} {con !== 0 ? `${con > 0 ? "+" : "−"} ${Math.abs(con)} × ${dice}` : ""} = <strong>{rolled.reduce((s, r) => s + Math.max(0, r + con), 0)}</strong>
              </p>
            )}
            <ul className="text-sm text-muted-foreground">
              <li>{t("rest.comesBack", { list: (shortBack.length ? shortBack.map((f) => f.title).join(", ") : t("rest.nothingShort")) + (ctx.pact ? t("rest.pactSlots") : "") })}</li>
            </ul>
            <DialogFooter className="gap-2">
              <Button
                variant="outline"
                disabled={dice === 0}
                onClick={() => setRolled(Array.from({ length: dice }, () => rollDice({ dice: [{ count: 1, sides: die }], bonus: 0, type: "" })))}
              >
                {t("rest.roll", { dice, die })}
              </Button>
              <Button onClick={() => finishShort(rolled ? rolled.reduce((s, r) => s + Math.max(0, r + con), 0) : averageHeal)}>
                {dice > 0 ? (rolled ? t("rest.restWithRoll") : t("rest.restAverage", { n: averageHeal })) : t("rest.rest")}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{t("rest.long")}</DialogTitle>
              <DialogDescription>{t("rest.longText")}</DialogDescription>
            </DialogHeader>
            <ul className="list-disc space-y-1 pl-5 text-sm">
              <li>{t("rest.allHp")}</li>
              <li>{ctx.pact ? t("rest.allSlotsPact") : t("rest.allSlots")}</li>
              <li>{model.edition === "2024" ? t("rest.allDice") : t("rest.halfDice", { n: Math.max(1, Math.floor(totalHitDice / 2)) })}</li>
              <li>{t("rest.featuresBack", { list: longBack.length ? longBack.map((f) => f.title).join(", ") : t("rest.noneSpent") })}</li>
              {dawnBack.length > 0 && <li>{t("rest.atDawn", { list: dawnBack.map((f) => f.title).join(", ") })}</li>}
              {state.exhaustion > 0 && <li>{t("rest.exhaustionDown", { n: state.exhaustion - 1 })}</li>}
              {state.concentration && <li>{t("rest.concentrationEnds", { name: state.concentration })}</li>}
            </ul>
            <DialogFooter>
              <Button onClick={finishLong}>{t("rest.takeLong")}</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ---- the target (encounter mode)

type TargetPick = { campaignId: string; entryId: string; combatantId: string };

/** Spells that put a condition on their target, offered as a mark after casting. */
type MarkWhen = "dexSave" | "guidingBolt" | "hex" | "huntersMark" | "chaSave" | "wisSave" | "strSave" | "conSave" | "asleep" | "laughter" | "grovel" | "enfeeblement" | "blinded" | "knockedProne";
const SPELL_MARKS: Record<string, { condition: string; when: MarkWhen }> = {
  "faerie fire": { condition: "Faerie Fire", when: "dexSave" },
  "guiding bolt": { condition: "Guiding Bolt", when: "guidingBolt" },
  hex: { condition: "Hex", when: "hex" },
  "hunter's mark": { condition: "Hunter's Mark", when: "huntersMark" },
  "hunter’s mark": { condition: "Hunter's Mark", when: "huntersMark" },
  bane: { condition: "Bane", when: "chaSave" },
  "hold person": { condition: "Paralyzed", when: "wisSave" },
  "hold monster": { condition: "Paralyzed", when: "wisSave" },
  web: { condition: "Restrained", when: "dexSave" },
  entangle: { condition: "Restrained", when: "strSave" },
  "ensnaring strike": { condition: "Restrained", when: "strSave" },
  "cause fear": { condition: "Frightened", when: "wisSave" },
  fear: { condition: "Frightened", when: "wisSave" },
  "blindness/deafness": { condition: "Blinded", when: "conSave" },
  sleep: { condition: "Unconscious", when: "asleep" },
  "tasha's hideous laughter": { condition: "Prone", when: "laughter" },
  "tasha’s hideous laughter": { condition: "Prone", when: "laughter" },
  command: { condition: "Prone", when: "grovel" },
  "ray of enfeeblement": { condition: "Poisoned", when: "enfeeblement" },
  "color spray": { condition: "Blinded", when: "blinded" },
  "tidal wave": { condition: "Prone", when: "dexSave" },
  thunderwave: { condition: "Prone", when: "knockedProne" },
};

/** Why an attack has advantage or disadvantage, and a critical hit by itself. */
function RollNote({ roll }: { roll: AttackRoll }) {
  const { t } = useTranslation();
  if (roll.advantage === "normal" && !roll.for.length && !roll.against.length && !roll.autoCrit && !roll.notes.length) return null;
  const word = roll.advantage === "advantage" ? t("battle.roll.advantage") : roll.advantage === "disadvantage" ? t("battle.roll.disadvantage") : t("battle.roll.normalRoll");
  return (
    <p className={cn("mt-1.5 text-sm", roll.advantage === "advantage" ? "text-[var(--success)]" : roll.advantage === "disadvantage" ? "text-destructive" : "text-muted-foreground")}>
      <span className="font-semibold">{word}</span>
      {roll.for.length > 0 && ` · ${t("battle.roll.for", { list: roll.for.join(", ") })}`}
      {roll.against.length > 0 && ` · ${t("battle.roll.against", { list: roll.against.join(", ") })}`}
      {roll.autoCrit && ` · ${t("battle.roll.autoCrit")}`}
      {roll.notes.length > 0 && ` · ${roll.notes.join(", ")}`}
    </p>
  );
}

/**
 * Who the character attacks: a creature of a running fight in its campaigns (with the conditions the DM and party
 * marked, its armor class when the DM shares it), or a target described by hand (armor class and conditions).
 * Conditions marked here are marked in the fight for everyone.
 */
function TargetPanel(p: {
  me: string;
  fights: FightView[];
  pick: TargetPick | null;
  setPick: (t: TargetPick | null) => void;
  target: Combatant | null;
  conditions: FightCondition[];
  manualAc: number;
  setManualAc: (n: number) => void;
  advantage: Advantage;
  setAdvantage: (a: Advantage) => void;
  within5: boolean;
  setWithin5: (b: boolean) => void;
  rollFor: (melee: boolean) => AttackRoll;
  toggle: (name: string, on: boolean) => void;
  busy: boolean;
}) {
  const { t } = useTranslation();
  const cond = useConditionTerms();
  const value = p.pick ? `${p.pick.campaignId}|${p.pick.entryId}|${p.pick.combatantId}` : "";
  const melee = p.rollFor(true);
  const ranged = p.rollFor(false);
  const word = (r: AttackRoll) => (r.advantage === "advantage" ? t("battle.roll.advantageLower") : r.advantage === "disadvantage" ? t("battle.roll.disadvantageLower") : t("battle.roll.normalLower"));
  const myTurn = p.fights.find((f) => f.fight.turn && f.fight.combatants.find((c) => c.id === f.fight.turn)?.characterId === p.me);
  return (
    <Panel title={p.target ? t("battle.target.titleOf", { name: p.target.name }) : t("battle.target.title")} icon={<CrosshairIcon className="size-4 text-[var(--warning)]" />}>
      {p.fights.map((f) => {
        const current = f.fight.combatants.find((c) => c.id === f.fight.turn);
        return (
          <p key={f.entryId} className={cn("mb-2 text-sm", myTurn === f ? "font-semibold text-[var(--warning)]" : "text-muted-foreground")}>
            {t("battle.target.fight", { campaign: f.campaignName, title: f.title, round: f.fight.round })}
            {current ? ` · ${myTurn === f ? t("battle.target.yourTurn") : t("battle.target.theirTurn", { name: current.name })}` : ""}{" "}
            <Link to={`/campaigns/${f.campaignId}/fight/${f.entryId}`} className="underline decoration-white/30 hover:text-foreground">
              {t("battle.target.order")}
            </Link>
          </p>
        );
      })}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {p.fights.length > 0 && (
          <select
            aria-label={t("battle.target.title")}
            value={value}
            onChange={(e) => {
              const [campaignId, entryId, combatantId] = e.target.value.split("|");
              p.setPick(e.target.value ? { campaignId, entryId, combatantId } : null);
            }}
            className="h-7 max-w-64 rounded-md border border-border bg-muted px-1 text-foreground"
          >
            <option value="">{t("battle.target.someoneElse")}</option>
            {p.fights.map((f) => (
              <optgroup key={f.entryId} label={f.title}>
                {inOrder(f.fight.combatants)
                  .filter((c) => c.characterId !== p.me)
                  .map((c) => (
                    <option key={c.id} value={`${f.campaignId}|${f.entryId}|${c.id}`}>
                      {c.name}
                      {c.health ? ` (${c.health})` : ""}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        )}
        <label className="flex items-center gap-1.5 text-muted-foreground">
          {t("battle.target.ac")}
          {p.target?.ac != null ? (
            <span className="font-semibold text-foreground">{p.target.ac}</span>
          ) : (
            <Input aria-label={t("battle.target.targetAc")} inputMode="numeric" value={p.manualAc} onChange={(e) => p.setManualAc(Math.min(40, Math.max(0, Number(e.target.value.replace(/\D/g, "")) || 0)))} className="h-7 w-14 border-border bg-muted text-center text-foreground" />
          )}
        </label>
        <label className="flex items-center gap-1.5 text-muted-foreground">
          <input type="checkbox" checked={p.within5} onChange={(e) => p.setWithin5(e.target.checked)} /> {t("battle.target.within5")}
        </label>
        <span className="flex-1" />
        <span className="text-muted-foreground">{t("battle.target.yourOwn")}</span>
        <div className="flex overflow-hidden rounded-md border border-border" role="group" aria-label={t("battle.target.attackRolls")}>
          {(["disadvantage", "normal", "advantage"] as const).map((a) => (
            <button key={a} type="button" aria-pressed={p.advantage === a} onClick={() => p.setAdvantage(a)} className={cn("px-2 py-1 capitalize", p.advantage === a ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted")}>
              {a === "normal" ? t("battle.roll.normal") : a === "advantage" ? t("battle.roll.adv") : t("battle.roll.disadv")}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-1">
        {MARKS.map((m) => {
          const on = p.conditions.some((c) => c.name === m.name);
          const by = p.conditions.find((c) => c.name === m.name)?.by;
          return (
            <button
              key={m.name}
              type="button"
              aria-pressed={on}
              disabled={p.busy}
              title={`${m.note}${by ? ` · ${t("battle.target.markedBy", { name: by })}` : ""}`}
              onClick={() => p.toggle(m.name, !on)}
              className={cn("rounded-full border px-2 py-0.5 text-sm", on ? "border-violet-300/70 bg-violet-500/30 text-[var(--info)]" : "border-border text-muted-foreground hover:bg-muted")}
            >
              {cond.name(m.name)}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        {t("battle.target.melee")} <span className={melee.advantage === "advantage" ? "text-[var(--success)]" : melee.advantage === "disadvantage" ? "text-destructive" : ""}>{word(melee)}</span> · {t("battle.target.ranged")}{" "}
        <span className={ranged.advantage === "advantage" ? "text-[var(--success)]" : ranged.advantage === "disadvantage" ? "text-destructive" : ""}>{word(ranged)}</span>
        {p.target ? ` · ${t("battle.target.shared")}` : ""}
      </p>
    </Panel>
  );
}
