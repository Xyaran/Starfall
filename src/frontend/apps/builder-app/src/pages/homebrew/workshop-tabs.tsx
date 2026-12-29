/**
 * The Homebrew page's spells, subclasses and classes: each becomes Aurora content the builder uses like a book's
 * (for characters with Homebrew ticked in their Sources). Everyone can read them; making them needs the admin.
 */
import { useTranslation } from "react-i18next";
import { PencilIcon, PlusIcon, Trash2Icon, XIcon } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { RichText } from "@/components/rich-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import {
  useHomebrewActions,
  useHomebrewClasses,
  useHomebrewSpells,
  useHomebrewSubclasses,
  useSubclassTargets,
  type HomebrewClass,
  type HomebrewFeature,
  fittingSpellMechanics,
  type HomebrewSpell,
  type HomebrewSubclass,
  type SpellRoll,
} from "@/lib/api/homebrew";
import i18n from "@/i18n";
import { useGameTerms } from "@/i18n/game-terms";
import { useOrdinal, useSchoolName } from "@/i18n/ordinal";
import { isAdmin } from "@/lib/player";
import { cn } from "@/lib/utils";
import { ReviewFooter } from "./edit-preview";
import { area, select } from "./form-styles";
import { Field } from "./homebrew-tabs";

import { useUnits } from "@/components/units-provider";
const ROLLS = [
  { value: "", key: "fromText" },
  { value: "ranged-attack", key: "ranged" },
  { value: "melee-attack", key: "melee" },
  { value: "save", key: "save" },
  { value: "none", key: "none" },
] as const satisfies readonly { value: SpellRoll | ""; key: string }[];
const SCHOOLS = ["Abjuration", "Conjuration", "Divination", "Enchantment", "Evocation", "Illusion", "Necromancy", "Transmutation"];
const ABILITIES = ["Strength", "Dexterity", "Constitution", "Intelligence", "Wisdom", "Charisma"];
const SKILLS = ["Acrobatics", "Animal Handling", "Arcana", "Athletics", "Deception", "History", "Insight", "Intimidation", "Investigation", "Medicine", "Nature", "Perception", "Performance", "Persuasion", "Religion", "Sleight of Hand", "Stealth", "Survival"];
const ARMOR = ["Light", "Medium", "Heavy", "Shields"];
const WEAPONS = ["Simple", "Martial"];
const BOOK_LISTS = ["Artificer", "Bard", "Cleric", "Druid", "Paladin", "Ranger", "Sorcerer", "Warlock", "Wizard"];
const CASTING = [
  { value: "None", key: "none" },
  { value: "Full", key: "full" },
  { value: "Half", key: "half" },
  { value: "Third", key: "third" },
  { value: "Pact", key: "pact" },
] as const;
const CASTER_KEYS = { Full: "full", Half: "half", Third: "third", Pact: "pact" } as const;
// the options keep their English values (the data's); these show them in the interface language
const OPTION_KEYS = {
  Light: "armor.light", Medium: "armor.medium", Heavy: "armor.heavy", Shields: "armor.shields", Simple: "weapons.simple", Martial: "weapons.martial",
  Artificer: "classes.artificer", Bard: "classes.bard", Cleric: "classes.cleric", Druid: "classes.druid", Paladin: "classes.paladin", Ranger: "classes.ranger",
  Sorcerer: "classes.sorcerer", Warlock: "classes.warlock", Wizard: "classes.wizard",
  Verbal: "comp.verbal", Somatic: "comp.somatic", Material: "comp.material", Concentration: "comp.concentration", Ritual: "comp.ritual",
  "Half damage on a successful save": "rolls.halfOnSave", "Adds the spellcasting modifier": "rolls.addsModifier",
} as const;
function useOptionLabel() {
  const { t } = useTranslation();
  return (o: string) => (o in OPTION_KEYS ? t(`hb.ws.${OPTION_KEYS[o as keyof typeof OPTION_KEYS]}`) : o);
}
/** An ability's full English name in the interface language. */
function useAbilityName() {
  const { ability } = useGameTerms();
  return (a: string) => ability(a.slice(0, 3), a);
}

type Kind = "spells" | "subclasses" | "classes";

function Checks({ label, options, value, onChange, hint, labelOf }: { label: string; options: string[]; value: string[]; onChange: (v: string[]) => void; hint?: string; labelOf?: (o: string) => string }) {
  return (
    <fieldset className="space-y-1.5 sm:col-span-2">
      <legend className="text-sm font-medium">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => {
          const on = value.includes(o);
          return (
            <label key={o} className={cn("inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-sm sm:min-h-8", on ? "border-primary/60 bg-primary/10" : "text-muted-foreground")}>
              <input type="checkbox" className="size-4" checked={on} onChange={(e) => onChange(e.target.checked ? [...value, o] : value.filter((v) => v !== o))} />
              {labelOf ? labelOf(o) : o}
            </label>
          );
        })}
      </div>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </fieldset>
  );
}

/** Features by level: what a class or subclass gains, each with its text. */
function Features({ value, onChange }: { value: HomebrewFeature[]; onChange: (v: HomebrewFeature[]) => void }) {
  const { t } = useTranslation();
  const set = (i: number, patch: Partial<HomebrewFeature>) => onChange(value.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  return (
    <div className="space-y-2 sm:col-span-2">
      <p className="text-sm font-medium">{t("hb.ws.featuresByLevel")}</p>
      {value.map((f, i) => (
        <div key={f.id ?? i} className="space-y-1.5 rounded-md border p-2">
          <div className="flex items-center gap-2">
            <Input
              aria-label={t("builder.page.level")}
              inputMode="numeric"
              value={f.level}
              onChange={(e) => set(i, { level: Math.min(20, Math.max(1, Number(e.target.value.replace(/\D/g, "")) || 1)) })}
              className="h-9 w-16 text-center"
            />
            <Input aria-label={t("hb.ws.featureName")} placeholder={t("hb.ws.featureName")} value={f.name} onChange={(e) => set(i, { name: e.target.value })} maxLength={100} />
            <Button size="icon-sm" variant="ghost" aria-label={t("campaign.fight.remove", { name: f.name || t("hb.ws.thisFeature") })} onClick={() => onChange(value.filter((_, j) => j !== i))}>
              <XIcon />
            </Button>
          </div>
          <textarea aria-label={t("hb.ws.featureDoes")} rows={3} className={area} placeholder={t("hb.ws.featureDoes")} value={f.description} onChange={(e) => set(i, { description: e.target.value })} maxLength={10000} />
        </div>
      ))}
      <Button size="sm" variant="outline" onClick={() => onChange([...value, { level: Math.max(1, ...value.map((f) => f.level)), name: "", description: "" }])}>
        <PlusIcon /> {t("hb.ws.addFeature")}
      </Button>
    </div>
  );
}

function Header({ text, newLabel, onNew }: { text: ReactNode; newLabel: string; onNew: () => void }) {
  const { t } = useTranslation();
  const admin = isAdmin();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p className="min-w-0 flex-1 text-sm text-muted-foreground">{text}</p>
      {admin ? (
        <Button onClick={onNew}>
          <PlusIcon /> {newLabel}
        </Button>
      ) : (
        <span className="text-sm text-muted-foreground">{t("hb.unlock")}</span>
      )}
    </div>
  );
}

function RowActions({ name, kind, id, warn, onEdit }: { name: string; kind: Kind; id: string; warn: string; onEdit: () => void }) {
  const { t } = useTranslation();
  const { deleteMade } = useHomebrewActions();
  if (!isAdmin()) return null;
  return (
    <>
      <Button size="icon-sm" variant="ghost" aria-label={t("campaign.page.edit", { name })} onClick={onEdit}>
        <PencilIcon />
      </Button>
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label={t("campaign.delete", { name })}
        onClick={() => {
          if (confirm(t("hb.ws.deleteConfirm", { name, warn }))) deleteMade.mutate({ kind, id }, { onError: (e) => toast.error(t("hb.deleteFailed"), { description: e.message }) });
        }}
      >
        <Trash2Icon />
      </Button>
    </>
  );
}

// after a save: the review footer shows what went wrong, if anything did
const saved = (name: string, close: () => void) => () => {
  toast.success(i18n.t("hb.saved", { name }));
  close();
};

// ---- spells ----

const NEW_SPELL: HomebrewSpell = {
  name: "", source: "Homebrew", level: 1, school: "Evocation", castingTime: "1 action", range: "60 feet", duration: "Instantaneous",
  verbal: true, somatic: true, material: false, concentration: false, ritual: false, lists: [], description: "",
};

export function HomebrewSpells({ startNew }: { startNew?: boolean }) {
  const { t } = useTranslation();
  const ord = useOrdinal();
  const schoolName = useSchoolName();
  const optLabel = useOptionLabel();
  const { data, isLoading } = useHomebrewSpells();
  const classes = useHomebrewClasses();
  const { saveSpell } = useHomebrewActions();
  // a tab mounts when it is shown: ?new=1 opens its form once
  const [editing, setEditing] = useState<HomebrewSpell | null>(() => (startNew && isAdmin() ? { ...NEW_SPELL } : null));
  const spells = data ?? [];
  const lists = [...BOOK_LISTS, ...(classes.data ?? []).map((c) => c.spellListName ?? c.name)];
  return (
    <div className="space-y-4">
      <Header
        text={t("hb.ws.spells.intro")}
        newLabel={t("hb.ws.spells.new")}
        onNew={() => setEditing({ ...NEW_SPELL })}
      />
      {isLoading && <Spinner className="mx-auto my-8 size-6" />}
      {!isLoading && spells.length === 0 && <p className="celestial-empty text-sm text-muted-foreground">{t("hb.ws.spells.none")}</p>}
      <div className="grid gap-3 md:grid-cols-2">
        {spells.map((s) => (
          <article key={s.id} className="rounded-lg border bg-background/60 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-medium">{s.name}</h3>
              <Badge variant="outline">{s.level === 0 ? t("terms.cantrip") : t("spells.level", { ord: ord(s.level) })}</Badge>
              <span className="text-xs text-muted-foreground">
                {schoolName(s.school)}
                {s.concentration ? ` · ${t("terms.concentration")}` : ""}
                {s.ritual ? ` · ${t("terms.ritual")}` : ""} · {s.lists.map(optLabel).join(", ") || t("hb.ws.spells.noList")}
              </span>
              <span className="flex-1" />
              <RowActions name={s.name} kind="spells" id={s.id!} warn={t("hb.ws.spells.warn")} onEdit={() => setEditing(s)} />
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {s.castingTime} · {s.range} · {s.duration} · {[s.verbal && "V", s.somatic && "S", s.material && `M (${s.materialText ?? ""})`].filter(Boolean).join(", ")}
            </p>
            <RichText text={s.description} className="mt-1 text-muted-foreground" />
          </article>
        ))}
      </div>
      {editing && <SpellDialog spell={editing} lists={lists} busy={saveSpell.isPending} onClose={() => setEditing(null)} onSave={(s) => saveSpell.mutateAsync(s).then(saved(s.name, () => setEditing(null)))} />}
    </div>
  );
}

function SpellDialog({ spell, lists, busy, onClose, onSave }: { spell: HomebrewSpell; lists: string[]; busy: boolean; onClose: () => void; onSave: (s: HomebrewSpell) => Promise<unknown> }) {
  const { t } = useTranslation();
  const ord = useOrdinal();
  const schoolName = useSchoolName();
  const optLabel = useOptionLabel();
  const u = useUnits();
  const [f, setF] = useState<HomebrewSpell>(spell);
  const set = (patch: Partial<HomebrewSpell>) => setF((x) => ({ ...x, ...patch }));
  // what is reviewed and saved: the mechanics that fit the roll and level (a review holds while the form is unchanged)
  const model = useMemo(() => fittingSpellMechanics(f), [f]);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{spell.id ? t("campaign.page.edit", { name: spell.name }) : t("hb.ws.spells.new")}</DialogTitle>
          <DialogDescription>{t("hb.ws.spells.dialog")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("campaign.settings.name")}>
            <Input value={f.name} onChange={(e) => set({ name: e.target.value })} maxLength={100} autoFocus />
          </Field>
          <Field label={t("hb.items.book")} hint={t("hb.items.bookHint")}>
            <Input value={f.source ?? ""} onChange={(e) => set({ source: e.target.value })} maxLength={100} />
          </Field>
          <Field label={t("builder.page.level")}>
            <select className={select} value={f.level} onChange={(e) => set({ level: Number(e.target.value) })}>
              {Array.from({ length: 10 }, (_, l) => (
                <option key={l} value={l}>
                  {l === 0 ? t("terms.cantrip") : t("spells.level", { ord: ord(l) })}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("spells.school")}>
            <select className={select} value={f.school} onChange={(e) => set({ school: e.target.value })}>
              {SCHOOLS.map((s) => (
                <option key={s} value={s}>
                  {schoolName(s)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("battle.spell.time")} hint={t("hb.ws.spells.castingHint")}>
            <Input value={f.castingTime} onChange={(e) => set({ castingTime: e.target.value })} maxLength={100} />
          </Field>
          <Field label={t("terms.range")} hint={t("hb.ws.spells.rangeHint") + (u.units === "metric" ? ` ${t("hb.monsters.inFeet")}` : "")}>
            <Input value={f.range} onChange={(e) => set({ range: e.target.value })} maxLength={100} />
          </Field>
          <Field label={t("terms.duration")} hint={t("hb.ws.spells.durationHint")}>
            <Input value={f.duration} onChange={(e) => set({ duration: e.target.value })} maxLength={100} />
          </Field>
          <Checks
            label={t("hb.ws.spells.components")}
            labelOf={optLabel}
            options={["Verbal", "Somatic", "Material", "Concentration", "Ritual"]}
            value={[f.verbal && "Verbal", f.somatic && "Somatic", f.material && "Material", f.concentration && "Concentration", f.ritual && "Ritual"].filter((x): x is string => !!x)}
            onChange={(v) => set({ verbal: v.includes("Verbal"), somatic: v.includes("Somatic"), material: v.includes("Material"), concentration: v.includes("Concentration"), ritual: v.includes("Ritual") })}
          />
          {f.material && (
            <Field label={t("hb.ws.spells.material")} wide>
              <Input value={f.materialText ?? ""} onChange={(e) => set({ materialText: e.target.value })} maxLength={300} placeholder={t("hb.ws.spells.materialPh")} />
            </Field>
          )}
          <Checks label={t("hb.ws.spells.lists")} labelOf={optLabel} options={[...new Set(lists)]} value={f.lists} onChange={(v) => set({ lists: v })} hint={t("hb.ws.spells.listsHint")} />
          <Field label={t("hb.items.whatItDoes")} hint={t("hb.ws.spells.doesHint")} wide>
            <textarea rows={7} className={area} value={f.description} onChange={(e) => set({ description: e.target.value })} maxLength={20000} />
          </Field>
          <Field label={t("hb.ws.spells.higher")} wide>
            <textarea rows={2} className={area} value={f.higherLevels ?? ""} onChange={(e) => set({ higherLevels: e.target.value || null })} maxLength={5000} />
          </Field>
          <SpellMechanicsFields f={f} set={set} />
        </div>
        <ReviewFooter kind="spells" model={model} busy={busy} ready={!!f.name.trim()} onClose={onClose} onSave={onSave} />
      </DialogContent>
    </Dialog>
  );
}

/** What a spell rolls, said outright: the battle view reads these instead of its text, so they never apply twice. */
function SpellMechanicsFields({ f, set }: { f: HomebrewSpell; set: (patch: Partial<HomebrewSpell>) => void }) {
  const { t } = useTranslation();
  const ord = useOrdinal();
  const optLabel = useOptionLabel();
  const abilityName = useAbilityName();
  return (
    <fieldset className="grid gap-3 rounded-md border p-3 sm:col-span-2 sm:grid-cols-2">
      <legend className="px-1 text-sm font-medium">{t("hb.ws.rolls.legend")}</legend>
      <p className="text-xs text-muted-foreground sm:col-span-2">{t("hb.ws.rolls.note")}</p>
      <Field label={t("hb.ws.rolls.roll")}>
        <select className={select} value={f.roll ?? ""} onChange={(e) => set({ roll: (e.target.value || null) as SpellRoll | null })}>
          {ROLLS.map((r) => (
            <option key={r.value} value={r.value}>
              {t(`hb.ws.rolls.${r.key}`)}
            </option>
          ))}
        </select>
      </Field>
      {f.roll === "save" && (
        <Field label={t("terms.savingThrow")}>
          <select className={select} value={f.saveAbility ?? ""} onChange={(e) => set({ saveAbility: e.target.value || null })}>
            <option value="">{t("hb.ws.rolls.chooseAbility")}</option>
            {ABILITIES.map((a) => (
              <option key={a} value={a}>
                {abilityName(a)}
              </option>
            ))}
          </select>
        </Field>
      )}
      {f.roll && (
        <>
          <Field label={t("terms.damage")} hint={t("hb.ws.rolls.damageHint")}>
            <Input value={f.damage ?? ""} onChange={(e) => set({ damage: e.target.value || null })} maxLength={200} />
          </Field>
          <Field label={t("hb.ws.rolls.healing")} hint={t("hb.ws.rolls.healingHint")}>
            <Input value={f.healing ?? ""} onChange={(e) => set({ healing: e.target.value || null })} maxLength={50} />
          </Field>
          {f.level === 0 ? (
            <Field label={t("hb.ws.rolls.cantripDice")} hint={t("hb.ws.rolls.cantripHint")}>
              <Input value={f.cantripScaling ?? ""} onChange={(e) => set({ cantripScaling: e.target.value || null })} maxLength={200} />
            </Field>
          ) : (
            <Field label={t("hb.ws.rolls.slotDice")} hint={t("hb.ws.rolls.slotHint", { ord: ord(f.level) })}>
              <Input value={f.slotScaling ?? ""} onChange={(e) => set({ slotScaling: e.target.value || null })} maxLength={50} />
            </Field>
          )}
          <Checks
            label={t("hb.ws.rolls.also")}
            labelOf={optLabel}
            options={[...(f.roll === "save" ? ["Half damage on a successful save"] : []), "Adds the spellcasting modifier"]}
            value={[f.roll === "save" && f.halfOnSave && "Half damage on a successful save", f.addsModifier && "Adds the spellcasting modifier"].filter((x): x is string => !!x)}
            onChange={(v) => set({ halfOnSave: v.includes("Half damage on a successful save"), addsModifier: v.includes("Adds the spellcasting modifier") })}
            hint={t("hb.ws.rolls.alsoHint")}
          />
        </>
      )}
    </fieldset>
  );
}

// ---- subclasses ----

export function HomebrewSubclasses({ startNew }: { startNew?: boolean }) {
  const { t } = useTranslation();
  const { data, isLoading } = useHomebrewSubclasses();
  const targets = useSubclassTargets();
  const { saveSubclass } = useHomebrewActions();
    const fresh = (): HomebrewSubclass => ({ name: "", source: "Homebrew", classSupports: "", className: "", description: "", features: [{ level: 3, name: "", description: "" }] });
// a tab mounts when it is shown: ?new=1 opens its form once
  const [editing, setEditing] = useState<HomebrewSubclass | null>(() => (startNew && isAdmin() ? fresh() : null));
  const subclasses = data ?? [];
  return (
    <div className="space-y-4">
      <Header
        text={t("hb.ws.subclasses.intro")}
        newLabel={t("hb.ws.subclasses.new")}
        onNew={() => setEditing(fresh())}
      />
      {isLoading && <Spinner className="mx-auto my-8 size-6" />}
      {!isLoading && subclasses.length === 0 && <p className="celestial-empty text-sm text-muted-foreground">{t("hb.ws.subclasses.none")}</p>}
      <div className="grid gap-3 md:grid-cols-2">
        {subclasses.map((s) => (
          <article key={s.id} className="rounded-lg border bg-background/60 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-medium">{s.name}</h3>
              <Badge variant="outline">{s.className || s.classSupports}</Badge>
              <span className="flex-1" />
              <RowActions name={s.name} kind="subclasses" id={s.id!} warn={t("hb.ws.subclasses.warn")} onEdit={() => setEditing(s)} />
            </div>
            <ul className="mt-1 space-y-0.5 text-sm text-muted-foreground">
              {s.features.map((f) => (
                <li key={f.id ?? f.name}>
                  {t("hb.ws.featureLine", { level: f.level, name: f.name })}
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
      {editing && (
        <Dialog open onOpenChange={(o) => !o && setEditing(null)}>
          <SubclassDialog subclass={editing} targets={targets.data ?? []} busy={saveSubclass.isPending} onClose={() => setEditing(null)} onSave={(s) => saveSubclass.mutateAsync(s).then(saved(s.name, () => setEditing(null)))} />
        </Dialog>
      )}
    </div>
  );
}

function SubclassDialog({
  subclass,
  targets,
  busy,
  onClose,
  onSave,
}: {
  subclass: HomebrewSubclass;
  targets: { className: string; source?: string | null; supports: string }[];
  busy: boolean;
  onClose: () => void;
  onSave: (s: HomebrewSubclass) => Promise<unknown>;
}) {
  const { t } = useTranslation();
  const [f, setF] = useState<HomebrewSubclass>(subclass);
  const set = (patch: Partial<HomebrewSubclass>) => setF((x) => ({ ...x, ...patch }));
  const label = (t: { className: string; source?: string | null }) => `${t.className}${t.source ? ` (${t.source})` : ""}`;
  return (
    <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>{subclass.id ? t("campaign.page.edit", { name: subclass.name }) : t("hb.ws.subclasses.new")}</DialogTitle>
        <DialogDescription>{t("hb.ws.subclasses.dialog")}</DialogDescription>
      </DialogHeader>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("campaign.settings.name")}>
          <Input value={f.name} onChange={(e) => set({ name: e.target.value })} maxLength={100} autoFocus />
        </Field>
        <Field label={t("hb.items.book")}>
          <Input value={f.source ?? ""} onChange={(e) => set({ source: e.target.value })} maxLength={100} />
        </Field>
        <Field label={t("terms.class")} hint={t("hb.ws.subclasses.classHint")} wide>
          <select
            className={select}
            value={f.classSupports}
            onChange={(e) => {
              const t = targets.find((x) => x.supports === e.target.value);
              set({ classSupports: e.target.value, className: t ? label(t) : "" });
            }}
          >
            <option value="">{t("hb.ws.subclasses.chooseClass")}</option>
            {targets.map((t) => (
              <option key={`${t.className}|${t.source}|${t.supports}`} value={t.supports}>
                {label(t)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("campaign.settings.descriptionField")} wide>
          <textarea rows={3} className={area} value={f.description} onChange={(e) => set({ description: e.target.value })} maxLength={20000} />
        </Field>
        <Features value={f.features} onChange={(features) => set({ features })} />
      </div>
      <ReviewFooter kind="subclasses" model={f} busy={busy} ready={!!f.name.trim() && !!f.classSupports && f.features.every((x) => x.name.trim())} onClose={onClose} onSave={onSave} />
    </DialogContent>
  );
}

// ---- classes ----

const NEW_CLASS: HomebrewClass = {
  name: "", source: "Homebrew", description: "", hitDie: 8, savingThrows: [], armor: ["Light"], weapons: ["Simple"], skillChoices: 2, skills: [],
  multiclassArmor: ["Light"], multiclassWeapons: [], multiclassAbility: null, subclassLevel: 3, asiLevels: [4, 8, 12, 16], epicBoon: true,
  features: [{ level: 1, name: "", description: "" }], casting: "None", castingAbility: null, spellLists: [], cantrips: 3,
};

export function HomebrewClasses({ startNew }: { startNew?: boolean }) {
  const { t } = useTranslation();
  const abilityName = useAbilityName();
  const { data, isLoading } = useHomebrewClasses();
  const { saveClass } = useHomebrewActions();
  // a tab mounts when it is shown: ?new=1 opens its form once
  const [editing, setEditing] = useState<HomebrewClass | null>(() => (startNew && isAdmin() ? { ...NEW_CLASS } : null));
  const classes = data ?? [];
  return (
    <div className="space-y-4">
      <Header
        text={t("hb.ws.classes.intro")}
        newLabel={t("hb.ws.classes.new")}
        onNew={() => setEditing({ ...NEW_CLASS })}
      />
      {isLoading && <Spinner className="mx-auto my-8 size-6" />}
      {!isLoading && classes.length === 0 && <p className="celestial-empty text-sm text-muted-foreground">{t("hb.ws.classes.none")}</p>}
      <div className="grid gap-3 md:grid-cols-2">
        {classes.map((c) => (
          <article key={c.id} className="rounded-lg border bg-background/60 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-medium">{c.name}</h3>
              <Badge variant="outline">d{c.hitDie}</Badge>
              <span className="text-xs text-muted-foreground">
                {c.casting in CASTER_KEYS ? t(`hb.ws.classes.caster.${CASTER_KEYS[c.casting as keyof typeof CASTER_KEYS]}`, { ability: abilityName(c.castingAbility ?? "") }) : t("hb.ws.classes.noCasting")} · {t("hb.ws.classes.subclassAt", { level: c.subclassLevel })}
              </span>
              <span className="flex-1" />
              <RowActions name={c.name} kind="classes" id={c.id!} warn={t("hb.ws.classes.warn")} onEdit={() => setEditing(c)} />
            </div>
            <ul className="mt-1 space-y-0.5 text-sm text-muted-foreground">
              {c.features.map((f) => (
                <li key={f.id ?? f.name}>
                  {t("hb.ws.featureLine", { level: f.level, name: f.name })}
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
      {editing && <ClassDialog cls={editing} busy={saveClass.isPending} onClose={() => setEditing(null)} onSave={(c) => saveClass.mutateAsync(c).then(saved(c.name, () => setEditing(null)))} />}
    </div>
  );
}

function ClassDialog({ cls, busy, onClose, onSave }: { cls: HomebrewClass; busy: boolean; onClose: () => void; onSave: (c: HomebrewClass) => Promise<unknown> }) {
  const { t } = useTranslation();
  const optLabel = useOptionLabel();
  const abilityName = useAbilityName();
  const { skill } = useGameTerms();
  const [f, setF] = useState<HomebrewClass>(cls);
  const set = (patch: Partial<HomebrewClass>) => setF((x) => ({ ...x, ...patch }));
  const [asiText, setAsiText] = useState(cls.asiLevels.join(", "));
  const nameOk = /^[\p{L}0-9 '’()-]{1,50}$/u.test(f.name.trim());
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{cls.id ? t("campaign.page.edit", { name: cls.name }) : t("hb.ws.classes.new")}</DialogTitle>
          <DialogDescription>{t("hb.ws.classes.dialog")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("campaign.settings.name")} hint={f.name && !nameOk ? t("hb.ws.classes.nameHint") : undefined}>
            <Input value={f.name} onChange={(e) => set({ name: e.target.value })} maxLength={50} autoFocus />
          </Field>
          <Field label={t("hb.items.book")}>
            <Input value={f.source ?? ""} onChange={(e) => set({ source: e.target.value })} maxLength={100} />
          </Field>
          <Field label={t("hb.ws.classes.hitDie")}>
            <select className={select} value={f.hitDie} onChange={(e) => set({ hitDie: Number(e.target.value) })}>
              {[6, 8, 10, 12].map((d) => (
                <option key={d} value={d}>
                  d{d}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("hb.ws.classes.subclassLevel")}>
            <Input inputMode="numeric" value={f.subclassLevel} onChange={(e) => set({ subclassLevel: Math.min(20, Math.max(1, Number(e.target.value.replace(/\D/g, "")) || 1)) })} />
          </Field>
          <Field label={t("campaign.settings.descriptionField")} wide>
            <textarea rows={3} className={area} value={f.description} onChange={(e) => set({ description: e.target.value })} maxLength={20000} />
          </Field>
          <Checks label={t("terms.savingThrows")} labelOf={abilityName} options={ABILITIES} value={f.savingThrows} onChange={(savingThrows) => set({ savingThrows })} hint={t("hb.ws.classes.usuallyTwo")} />
          <Checks label={t("hb.ws.classes.armor")} labelOf={optLabel} options={ARMOR} value={f.armor} onChange={(armor) => set({ armor, multiclassArmor: f.multiclassArmor.filter((a) => armor.includes(a)) })} />
          <Checks label={t("hb.ws.classes.weapons")} labelOf={optLabel} options={WEAPONS} value={f.weapons} onChange={(weapons) => set({ weapons, multiclassWeapons: f.multiclassWeapons.filter((w) => weapons.includes(w)) })} />
          <Checks label={t("hb.ws.classes.skills")} labelOf={skill} options={SKILLS} value={f.skills} onChange={(skills) => set({ skills })} />
          <Field label={t("hb.ws.classes.skillChoices")}>
            <Input inputMode="numeric" value={f.skillChoices} onChange={(e) => set({ skillChoices: Math.min(6, Math.max(0, Number(e.target.value.replace(/\D/g, "")) || 0)) })} />
          </Field>
          <Field label={t("hb.ws.classes.mcNeeds")}>
            <select className={select} value={f.multiclassAbility ?? ""} onChange={(e) => set({ multiclassAbility: e.target.value || null })}>
              <option value="">{t("hb.ws.classes.noAbility")}</option>
              {ABILITIES.map((a) => (
                <option key={a} value={a}>
                  {abilityName(a)}
                </option>
              ))}
            </select>
          </Field>
          <Checks label={t("hb.ws.classes.mcArmor")} labelOf={optLabel} options={f.armor} value={f.multiclassArmor} onChange={(multiclassArmor) => set({ multiclassArmor })} />
          <Checks label={t("hb.ws.classes.mcWeapons")} labelOf={optLabel} options={f.weapons} value={f.multiclassWeapons} onChange={(multiclassWeapons) => set({ multiclassWeapons })} hint={t("hb.ws.classes.mcHint")} />
          <Field label={t("hb.ws.classes.asi")} hint={t("hb.ws.classes.asiHint")}>
            <Input
              value={asiText}
              onChange={(e) => {
                setAsiText(e.target.value);
                set({ asiLevels: [...new Set(e.target.value.split(/[^\d]+/).map(Number).filter((n) => n >= 1 && n <= 20))] });
              }}
              placeholder="4, 8, 12, 16"
            />
          </Field>
          <Field label={t("hb.ws.classes.epicBoon")}>
            <select className={select} value={f.epicBoon ? "yes" : "no"} onChange={(e) => set({ epicBoon: e.target.value === "yes" })}>
              <option value="yes">{t("hb.ws.yes")}</option>
              <option value="no">{t("hb.ws.no")}</option>
            </select>
          </Field>
          <Field label={t("hb.ws.classes.spellcasting")} wide>
            <select className={select} value={f.casting} onChange={(e) => set({ casting: e.target.value, castingAbility: f.castingAbility ?? "Intelligence", cantrips: e.target.value === "Pact" || e.target.value === "Third" ? 2 : 3 })}>
              {CASTING.map((c) => (
                <option key={c.value} value={c.value}>
                  {t(`hb.ws.casting.${c.key}`)}
                </option>
              ))}
            </select>
          </Field>
          {f.casting !== "None" && (
            <>
              <Field label={t("hb.ws.classes.castingAbility")}>
                <select className={select} value={f.castingAbility ?? "Intelligence"} onChange={(e) => set({ castingAbility: e.target.value })}>
                  {ABILITIES.map((a) => (
                    <option key={a} value={a}>
                      {abilityName(a)}
                    </option>
                  ))}
                </select>
              </Field>
              {f.casting !== "Half" ? (
                <Field label={f.casting === "Third" ? t("hb.ws.classes.cantripsThird") : t("hb.ws.classes.cantrips")} hint={f.casting === "Third" ? t("hb.ws.classes.cantripsThirdHint") : t("hb.ws.classes.cantripsHint")}>
                  <Input inputMode="numeric" value={f.cantrips} onChange={(e) => set({ cantrips: Math.min(6, Math.max(0, Number(e.target.value.replace(/\D/g, "")) || 0)) })} />
                </Field>
              ) : (
                <span />
              )}
              <Checks
                label={t("hb.ws.classes.alsoLists")}
                labelOf={optLabel}
                options={BOOK_LISTS}
                value={f.spellLists}
                onChange={(spellLists) => set({ spellLists })}
                hint={t("hb.ws.classes.ownListHint", { list: f.spellListName ?? (f.name || t("hb.ws.classes.className")) })}
              />
            </>
          )}
          <Features value={f.features} onChange={(features) => set({ features })} />
        </div>
        <ReviewFooter
          kind="classes"
          model={f}
          busy={busy}
          ready={nameOk && f.features.every((x) => x.name.trim()) && (f.casting === "None" || f.spellLists.length > 0 || !!cls.id)}
          onClose={onClose}
          onSave={onSave}
        />
      </DialogContent>
    </Dialog>
  );
}
