import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { RichText } from "@/components/rich-text";
import { CompanionStatBlock } from "@/components/companion-stat-block";
import { WhyValue } from "@/components/why-value";
import { KeepFightFigures } from "@/components/keep-fight-figures";
import { ConcentrationPrompt } from "@/components/concentration-prompt";
import { Spinner } from "@/components/ui/spinner";
import { useSheetData } from "@/lib/api/sheet";
import { useCombat, useSaveCombat } from "@/lib/api/combat";
import { useMagic, useSaveMagic, useSpellcasting } from "@/lib/api/magic";
import { buildBattleModel, explainResource, restablesOf } from "@/lib/battle-model";
import {
  CONDITIONS,
  currentHitPoints,
  effectFor,
  effectiveArmorClass,
  effectiveSpeed,
  exhaustionEffect,
  gainTemporary,
  heal,
  maxHitPoints,
  signed,
  takeDamage,
  type BattleEffect,
  type CombatState,
  resourceTraceKey,
  usesKeyOf,
} from "@/lib/rules/battle";
import { removeFavoriteRoll, saveFavoriteRoll } from "@/lib/rules/favorite-rolls";
import { pactSlots } from "@/lib/rules/magic";
import { slugOf } from "@/lib/rules/trace";
import { Vitals, Status, RestDialog, type RestKind } from "@/pages/battle/battle-page";
import { FavoriteRolls } from "@/pages/battle/favorite-rolls";
import { MagicTab } from "../builder/magic-tab";
import { EquipmentTab } from "../builder/equipment-tab";

import { useUnits } from "@/components/units-provider";
import { useDefenseWords, useGameTerms } from "@/i18n/game-terms";
import { useContentNames } from "@/i18n/content-names";

// saving-throw keys name the ability ("saving-throw:dexterity")
const ABILITY_NAME: Record<string, string> = { STR: "strength", DEX: "dexterity", CON: "constitution", INT: "intelligence", WIS: "wisdom", CHA: "charisma" };
const toHitOf = (attack: string) => {
  const n = attack.replace(/−/g, "-").match(/[+-]?\d+/)?.[0];
  return n === undefined ? null : Number(n);
};
function Section({ id, title, children, open, onToggle }: { id: string; title: string; children: ReactNode; open: boolean; onToggle: (open: boolean) => void }) {
  return (
    <section id={id} className="surface p-4 sm:p-5">
      <details open={open} onToggle={(event) => onToggle(event.currentTarget.open)}>
        <summary className="section-heading py-2">{title}</summary>
        <div className="mt-4">{children}</div>
      </details>
    </section>
  );
}

/** Same character, inventory, magic and combat state as the builder and simulator; PDF remains a separate route. */
/** When a resource of the player's own comes back, in the sheet's words. */
const RECHARGE_KEYS = ["turn", "short", "long", "rage", "dawn", "never"] as const;
const SECTION_IDS = ["abilities", "skills", "attacks", "spellcasting", "inventory", "features", "resources"] as const;
const DEFENSE_KEYS = ["resistances", "immunities", "vulnerabilities"] as const;

export function InteractiveSheetPage() {
  const u = useUnits();
  const { t } = useTranslation();
  const terms = useGameTerms();
  const defenseWords = useDefenseWords();
  const names = useContentNames();
  const { id = "" } = useParams();
  const sheet = useSheetData(id);
  const combat = useCombat(id);
  const magic = useMagic(id);
  const casting = useSpellcasting(id);
  const saveCombat = useSaveCombat(id);
  const saveMagic = useSaveMagic(id);
  // Keep navigation state above loading guards: preparing spells can refresh dependent sheet queries.
  const [expanded, setExpanded] = useState<Record<string, boolean>>({ abilities: true, skills: true, attacks: true, resources: true, companions: true });
  const sectionProps = (sectionId: string) => ({
    open: expanded[sectionId] ?? false,
    onToggle: (open: boolean) => setExpanded((previous) => previous[sectionId] === open ? previous : { ...previous, [sectionId]: open }),
  });
  const [rest, setRest] = useState<RestKind | null>(null);
  if (sheet.error || combat.error || magic.error || casting.error)
    return (
      <div role="alert" className="mx-auto max-w-lg space-y-4 p-8">
        <h1 className="text-xl font-semibold">{t("play.unavailable")}</h1>
        <p>{t("play.unavailableHint")}</p>
        <Button asChild>
          <Link to="/characters">{t("play.back")}</Link>
        </Button>
      </div>
    );
  if (!sheet.data || !combat.data || !magic.data || !casting.data)
    return (
      <div role="status" className="p-12 text-center">
        <Spinner className="mx-auto" />
        {t("play.loading")}
      </div>
    );
  const data = sheet.data;
  const defenses = defenseWords(data.defenses);
  const explain = sheet.explain;
  const state = combat.data;
  // the sheet's features and the player's own resources, as the battle view lists them
  const model = buildBattleModel(data, state.resources);
  const effectCtx = { edition: model.edition, mod: model.mod, proficiencyBonus: data.proficiencyBonus, rageDamage: data.rageDamage ?? 0, resources: state.resources };
  const effects = (state.effects ?? []).map((key) => effectFor(key, effectCtx)).filter((e): e is BattleEffect => !!e);
  const ac = effectiveArmorClass(
    { total: data.armorClass, base: data.armor.base ?? data.armorClass, armorKind: data.armor.armorKind, shield: data.armor.hasShield },
    effects,
  );
  const maxHp = maxHitPoints(data.hitPoints ?? 0, state, model.edition) + effects.reduce((n, e) => n + (e.maxHpBonus ?? 0), 0);
  const hp = currentHitPoints(maxHp, state);
  const exhaustion = exhaustionEffect(state.exhaustion, model.edition);
  const speed =
    exhaustion.speedZero || CONDITIONS.some((c) => state.conditions.includes(c.name) && c.speedZero)
      ? 0
      : effectiveSpeed(Math.max(0, (exhaustion.speedHalved ? Math.floor(data.speeds.walk / 2) : data.speeds.walk) - exhaustion.speedPenalty), effects);
  // what play adds to the sheet's figures; "Why this value?" explains the sheet's figure and names these
  const hpChanges = [
    ...effects.filter((e) => e.maxHpBonus).map((e) => `${e.name} ${signed(e.maxHpBonus ?? 0)}`),
    ...(maxHitPoints(data.hitPoints ?? 0, state, model.edition) !== (data.hitPoints ?? 0) ? [t("play.exhaustion", { level: state.exhaustion })] : []),
  ];
  const speedChanges = [
    ...effects.filter((e) => e.speedBonus || e.speedMultiplier).map((e) => e.name),
    ...(state.exhaustion > 0 && (exhaustion.speedHalved || exhaustion.speedPenalty || exhaustion.speedZero) ? [t("play.exhaustion", { level: state.exhaustion })] : []),
    ...CONDITIONS.filter((c) => state.conditions.includes(c.name) && c.speedZero).map((c) => c.name),
  ];
  const why = (traceKey: string, label: string, shown: number | null, changes?: string[]) => (
    <WhyValue characterId={id} traceKey={traceKey} label={label} explain={explain} shown={shown} effects={changes} />
  );
  const failed = (e: Error) => toast.error(t("play.saveFailed"), { description: e.message });
  const updateCombat = (change: (s: CombatState) => CombatState) => saveCombat.update(change, failed);
  const ctx = {
    data,
    model,
    state,
    effectCtx,
    pact: pactSlots(casting.data.casters),
    updateCombat,
    updateMagic: (change: Parameters<typeof saveMagic.update>[0]) => saveMagic.update(change, failed),
  };
  const busy = saveCombat.isPending || saveMagic.isPending;
  return (
    <div className="character-sheet mx-auto max-w-7xl space-y-5 px-3 py-6 sm:px-6 3xl:max-w-[110rem]">
      {/* the DM's fight board shows these: opening the play sheet keeps them current, as the Battle view does */}
      <KeepFightFigures maxHp={maxHp} ac={ac.total} passive={data.passivePerception} state={state} ready={!!combat.data} update={updateCombat} />
      <ConcentrationPrompt state={state} conSave={data.saves.find((s) => s.abilityScoreAbbreviation === "CON")?.calculatedBonus ?? model.mod("CON")} features={data.features} update={updateCombat} />
      <header data-ornament="corner" className="surface flex flex-wrap items-center gap-4 p-4 sm:p-6">
        {data.portraitUrl && <img src={data.portraitUrl} alt="" className="size-20 rounded-xl object-cover" />}
        <div className="min-w-0 flex-1 basis-48">
          <p className="text-sm text-muted-foreground">{t("play.subtitle", { edition: data.edition })}</p>
          <h1 className="break-words text-3xl font-semibold">{data.name}</h1>
          <p>{names.inText(data.classLine)}</p>
          <p className="text-sm text-muted-foreground">{[data.background, data.alignment, data.player].filter(Boolean).join(" · ")}</p>
        </div>
        <nav aria-label={t("play.views")} className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link to={`/characters/${id}`}>{t("play.builder")}</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link to={`/battle/${id}`}>{t("play.battle")}</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link to={`/characters/${id}/sheet`}>{t("play.pdf")}</Link>
          </Button>
        </nav>
      </header>
      <nav aria-label={t("play.sectionsNav")} className="sheet-navigation grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {SECTION_IDS.map((name) => (
          <a key={name} href={`#${name}`} onClick={() => {
            setExpanded((previous) => ({ ...previous, [name]: true }));
          }}>
            {t(`play.nav.${name}`)}
          </a>
        ))}
      </nav>
      <p className="text-sm text-muted-foreground" role="status">
        {busy ? t("play.saving") : saveCombat.isError || saveMagic.isError
          ? t("play.saveError")
          : t("play.shared")}
      </p>
      <fieldset disabled={busy} className="min-w-0 space-y-5">
        <legend className="sr-only">{t("play.state")}</legend>
        <Vitals
          data={data}
          model={model}
          state={state}
          hp={hp}
          maxHp={maxHp}
          ac={ac}
          speed={speed}
          onDamage={(n) => {
            // a concentration save shows as a prompt at the top (ConcentrationPrompt)
            updateCombat((c) => takeDamage(c, n, maxHp));
          }}
          onHeal={(n) => updateCombat((c) => heal(c, n, maxHp))}
          onTemp={(n) => updateCombat((c) => gainTemporary(c, n))}
        />
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
          <span>{t("play.whyValues")}</span>
          <span className="inline-flex items-center">{t("play.ac")} {why("armor-class", t("play.ac"), ac.total, ac.changes)}</span>
          <span className="inline-flex items-center">{t("play.maxHp")} {why("hit-points", t("play.maxHp"), maxHp, hpChanges)}</span>
          <span className="inline-flex items-center">{t("play.speed")} {why("speed:walk", t("play.walkSpeed"), speed, speedChanges)}</span>
        </p>
        <Status data={data} state={state} edition={data.edition} exhaustionText={exhaustion.text} updateCombat={updateCombat} hp={hp} />
        {effects.length > 0 && (
          <p className="rounded-lg bg-muted p-3 text-sm">
            {t("play.activeEffects", { list: effects.map((e) => e.name).join(", ") })}{" "}
            <Link className="underline" to={`/battle/${id}`}>
              {t("play.manageInBattle")}
            </Link>
          </p>
        )}
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <Section {...sectionProps("abilities")} id="abilities" title={t("play.sections.abilities")}>
            <p className="mb-3 text-sm">
              {t("play.profBonus")} <strong>{signed(data.proficiencyBonus)}</strong>
              {why("proficiency-bonus", t("play.profBonus"), data.proficiencyBonus)} · {t("play.initiative")} <strong>{signed(data.initiative)}</strong>
              {data.initiativeAdvantage && ` ${t("play.withAdvantage")}`}
              {why("initiative", t("play.initiative"), data.initiative)}
            </p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {data.abilities.map((a) => (
                <div key={a.abilityScoreId} className="rounded-lg bg-muted p-3 text-center">
                  <p className="text-sm">{terms.ability(a.abbreviation, a.name)}</p>
                  <p className="text-2xl font-semibold">
                    {signed(a.calculatedModifier)}
                    {why(`ability-modifier:${slugOf(a.name)}`, t("play.modifier", { name: terms.ability(a.abbreviation, a.name) }), a.calculatedModifier)}
                  </p>
                  <p className="text-sm text-muted-foreground">{t("play.score", { score: a.calculatedScore })}</p>
                </div>
              ))}
            </div>
            <dl className="mt-4 grid gap-x-6 gap-y-2 sm:grid-cols-2">
              {data.saves.map((s) => (
                <div key={s.name} className="flex justify-between gap-2 text-sm">
                  <dt>
                    {terms.ability(s.abilityScoreAbbreviation, s.name)}
                    {s.proficiency !== "none" ? ` · ${t("play.proficient")}` : ""}
                  </dt>
                  <dd className="font-semibold">
                    {signed(s.calculatedBonus)}
                    {why(`saving-throw:${ABILITY_NAME[s.abilityScoreAbbreviation] ?? slugOf(s.name)}`, t("play.saveOf", { name: terms.ability(s.abilityScoreAbbreviation, s.name) }), s.calculatedBonus)}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-sm text-muted-foreground">{t("play.savesNote")}</p>
          </Section>
          <Section {...sectionProps("skills")} id="skills" title={t("play.sections.skills")}>
            <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
              {data.skills.map((s) => (
                <div key={s.name} className="flex items-start justify-between gap-2 text-sm">
                  <dt>
                    {terms.skill(s.name)}
                    <span className="block text-muted-foreground">
                      {terms.abilityAbbr(s.abilityScoreAbbreviation)}
                      {s.proficiency !== "none" ? ` · ${t(`play.prof.${s.proficiency}`)}` : ""}
                    </span>
                  </dt>
                  <dd className="font-semibold">
                    {signed(s.calculatedBonus)}
                    {why(`skill:${slugOf(s.name)}`, terms.skill(s.name), s.calculatedBonus)}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-sm">
              {t("play.passivePerception")} {data.passivePerception}
              {why("passive-perception", t("play.passivePerception"), data.passivePerception)} · {data.vision.join(", ") || t("play.normalVision")}
            </p>
            {defenses.length > 0 && <p className="mt-2 text-sm">{defenses.join(" · ")}</p>}
            <p className="mt-2 text-sm text-muted-foreground">{t("play.languages", { list: data.languages.join(", ") || t("play.noneSelected") })}</p>
          </Section>
        </div>
        <Section {...sectionProps("attacks")} id="attacks" title={t("play.sections.attacks")}>
          <div className="grid gap-3 sm:grid-cols-2">
            {data.attacks.map((a, i) => (
              <details key={`${a.name}:${i}`} className="rounded-lg bg-muted p-3">
                <summary className="py-1 font-semibold">
                  {a.name}
                  <span className="block text-sm font-normal">
                    {a.attack} · {a.damage}
                  </span>
                </summary>
                <p className="mt-2 text-sm">{u.range(a.range)}</p>
                {a.traceId && (
                  <p className="text-sm text-muted-foreground">
                    {t("play.attackBonus")} {why(`attack:${a.traceId}:to-hit`, t("play.attackBonusOf", { name: a.name }), toHitOf(a.attack))} · {t("play.damageBonus")}{" "}
                    {why(`attack:${a.traceId}:damage`, t("play.damageBonusOf", { name: a.name }), null)}
                  </p>
                )}
                <RichText text={a.description} />
              </details>
            ))}
          </div>
          {!data.attacks.length && <p>{t("play.noAttacks")}</p>}
          <p className="mt-3 text-sm text-muted-foreground">
            {t("play.baseValues")}{" "}
            <Link className="underline" to={`/battle/${id}`}>
              {t("play.useSimulator")}
            </Link>{" "}
            {t("play.simulatorFor")}
          </p>
        </Section>
        <Section {...sectionProps("spellcasting")} id="spellcasting" title={t("play.sections.spellcasting")}>
          {data.spellcasting.length > 0 && (
            <p className="mb-3 text-sm">
              {data.spellcasting.map((c, i) => (
                <span key={c.name} className="inline-flex flex-wrap items-center">
                  {i > 0 && <span className="mx-2">·</span>}
                  {t("battle.colon", { a: c.name, b: t("play.spellAttack") })} <strong className="ml-1">{signed(c.attackBonus)}</strong>
                  {why(`spell-attack:${slugOf(c.name)}`, t("play.spellAttackOf", { name: c.name }), c.attackBonus)}, {t("play.saveDc")} <strong className="ml-1">{c.saveDc}</strong>
                  {why(`spell-save-dc:${slugOf(c.name)}`, t("play.saveDcOf", { name: c.name }), c.saveDc)}
                </span>
              ))}
            </p>
          )}
          <MagicTab characterId={id} />
        </Section>
        <Section {...sectionProps("inventory")} id="inventory" title={t("play.sections.inventory")}>
          <EquipmentTab characterId={id} />
        </Section>
        <Section {...sectionProps("features")} id="features" title={t("play.sections.features")}>
          <div className="grid items-start gap-3 sm:grid-cols-2">
            {[...data.speciesTraits, ...data.features, ...(data.backgroundFeature ? [data.backgroundFeature] : [])].map((f, i) => (
              <details key={`${f.title}:${i}`} className="rounded-lg bg-muted p-3">
                <summary className="py-1 font-medium">{f.title}</summary>
                <p className="my-2 text-sm text-muted-foreground">{[f.action, f.usage].filter(Boolean).join(" · ")}</p>
                <RichText text={f.text} />
              </details>
            ))}
          </div>
          <p className="mt-4 text-sm">
            {t("play.armorProf", { list: data.proficiencies.armor.join(", ") || t("play.none") })} · {t("play.weaponsProf", { list: data.proficiencies.weapons.join(", ") || t("play.none") })} ·{" "}
            {t("play.toolsProf", { list: data.proficiencies.tools.join(", ") || t("play.none") })}
          </p>
          {Object.entries(data.defenses).map(([label, entries]) =>
            entries.length ? (
              <p key={label} className="mt-2 text-sm capitalize">
                {DEFENSE_KEYS.find((k) => k === label) ? t(`play.defenses.${label as (typeof DEFENSE_KEYS)[number]}`) : label} : {entries.join(", ")}
              </p>
            ) : null,
          )}
        </Section>
        {(data.companions?.length ?? 0) > 0 && (
          <Section {...sectionProps("companions")} id="companions" title={t("play.sections.companions")}>
            <div className="grid items-start gap-3 sm:grid-cols-2">
              {data.companions!.map((c) => (
                <CompanionStatBlock key={c.elementId} companion={c} />
              ))}
            </div>
          </Section>
        )}
        <Section {...sectionProps("resources")} id="resources" title={t("play.sections.resources")}>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setRest("short")}>
              {t("play.shortRest")}
            </Button>
            <Button onClick={() => setRest("long")}>{t("play.longRest")}</Button>
            <Button variant="outline" onClick={() => setRest("dawn")}>
              {t("play.dawn")}
            </Button>
          </div>
          <p className="my-3 text-sm text-muted-foreground">{t("play.restNote")}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {restablesOf(model)
              .filter((f) => f.parsedUsage?.kind === "count")
              .map((f) => {
                const usage = f.parsedUsage;
                if (usage?.kind !== "count") return null;
                const spent = state.uses[usesKeyOf(f)] ?? 0;
                return (
                  <div key={usesKeyOf(f)} className="rounded-lg bg-muted p-3">
                    <p className="font-medium">{f.title}</p>
                    <p className="text-sm">
                      {t("play.remaining", { left: Math.max(0, usage.max - spent), max: usage.max })} · {f.resource ? t("play.ownResource", { recharge: RECHARGE_KEYS.includes(usage.recharge) ? t(`play.recharge.${usage.recharge}`) : usage.recharge }) : f.usage}
                      {f.resource && (
                        <WhyValue characterId={id} traceKey={resourceTraceKey(f.resource.id)} label={t("play.maxUses", { name: f.title })} explain={explainResource(data, f.resource)} shown={usage.max} className="ml-1" />
                      )}
                    </p>
                  </div>
                );
              })}
          </div>
          <h3 className="mt-5 mb-2 font-medium">{t("play.favoriteRolls")}</h3>
          <FavoriteRolls rolls={state.favoriteRolls ?? []} onSave={(r) => updateCombat((c) => saveFavoriteRoll(c, r))} onRemove={(rollId) => updateCombat((c) => removeFavoriteRoll(c, rollId))} />
          <Button variant="link" asChild>
            <Link to={`/battle/${id}`}>{t("play.useInBattle")}</Link>
          </Button>
        </Section>
      </fieldset>
      <RestDialog kind={rest} onClose={() => setRest(null)} ctx={ctx} totalHitDice={data.level} />
    </div>
  );
}
