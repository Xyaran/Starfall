/**
 * The Homebrew page's own makers: magic items (become Aurora items the builder and campaigns can use) and monsters
 * (stat blocks a campaign's encounters can add). Everyone can read them; making and changing them needs the admin.
 */
import { useTranslation } from "react-i18next";
import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { HomebrewCrCalculator } from "@/components/homebrew-cr-calculator";
import { HomebrewStatBlock } from "@/components/homebrew-stat-block";
import { RichText } from "@/components/rich-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useHomebrewActions, useHomebrewItems, useHomebrewMonsters, type HomebrewItem } from "@/lib/api/homebrew";
import { isAdmin } from "@/lib/player";
import { ABILITY_KEYS, EMPTY_MONSTER, type HomebrewMonster } from "@/lib/rules/homebrew";
import { cn } from "@/lib/utils";
import { useGameTerms, useRarityName } from "@/i18n/game-terms";
import { area, select } from "./form-styles";

import { useUnits } from "@/components/units-provider";
import { WeightInput } from "@/components/weight-input";
const KINDS = ["Wondrous Item", "Weapon", "Armor", "Ring", "Potion", "Scroll", "Staff", "Wand", "Rod"];
const KIND_KEYS = { "Wondrous Item": "wondrous", Weapon: "weapon", Armor: "armor", Ring: "ring", Potion: "potion", Scroll: "scroll", Staff: "staff", Wand: "wand", Rod: "rod" } as const;
/** An item kind in the interface language (the data keeps the English name). */
function useItemKind() {
  const { t } = useTranslation();
  return (kind: string) => (kind in KIND_KEYS ? t(`hb.kinds.${KIND_KEYS[kind as keyof typeof KIND_KEYS]}`) : kind);
}
const RARITIES = ["Common", "Uncommon", "Rare", "Very Rare", "Legendary", "Artifact"];

export function Field({ label, hint, children, wide }: { label: string; hint?: string; children: ReactNode; wide?: boolean }) {
  return (
    <label className={cn("block space-y-1 text-sm", wide && "sm:col-span-2")}>
      <span className="font-medium">{label}</span>
      {children}
      {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
    </label>
  );
}

const NEW_ITEM: HomebrewItem = { name: "", source: "Homebrew", kind: "Wondrous Item", rarity: "Uncommon", attunement: false, description: "" };

export function HomebrewItems({ startNew }: { startNew?: boolean } = {}) {
  const { t } = useTranslation();
  const kindName = useItemKind();
  const rarityName = useRarityName();
  const { data, isLoading } = useHomebrewItems();
  const { saveItem, deleteItem } = useHomebrewActions();
  // a tab mounts when it is shown: ?new=1 opens its form once
  const [editing, setEditing] = useState<HomebrewItem | null>(() => (startNew && isAdmin() ? { ...NEW_ITEM } : null));
  const admin = isAdmin();
  const items = data ?? [];
  const books = [...new Set(items.map((i) => i.source ?? "Homebrew"))].sort();
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 text-sm text-muted-foreground">
          {t("hb.items.intro")}
        </p>
        {admin ? (
          <Button onClick={() => setEditing({ ...NEW_ITEM })}>
            <PlusIcon /> {t("campaign.items.new")}
          </Button>
        ) : (
          <span className="text-sm text-muted-foreground">{t("hb.unlock")}</span>
        )}
      </div>
      {isLoading && <Spinner className="mx-auto my-8 size-6" />}
      {!isLoading && items.length === 0 && <p className="celestial-empty text-sm text-muted-foreground">{t("hb.items.none")}</p>}
      {books.map((book) => (
        <section key={book} className="space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{book}</h2>
          <div className="grid gap-3 md:grid-cols-2">
            {items
              .filter((i) => (i.source ?? "Homebrew") === book)
              .map((i) => (
                <article key={i.id} className="rounded-lg border bg-background/60 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-medium">{i.name}</h3>
                    <Badge variant="outline">{rarityName(i.rarity)}</Badge>
                    <span className="text-xs text-muted-foreground">
                      {kindName(i.kind)}
                      {i.base ? ` (${i.base})` : ""}
                      {i.enhancement ? ` · +${i.enhancement}` : ""}
                      {i.damage ? ` · ${t("hb.items.damageLine", { damage: i.damage })}` : ""}
                      {i.attunement ? ` · ${t("builder.equipment.requiresAttunement")}${i.attunementBy ? ` ${i.attunementBy}` : ""}` : ""}
                      {i.charges ? ` · ${t("hb.items.charges", { count: i.charges })}` : ""}
                    </span>
                    <span className="flex-1" />
                    {admin && (
                      <>
                        <Button size="icon-sm" variant="ghost" aria-label={t("campaign.page.edit", { name: i.name })} onClick={() => setEditing(i)}>
                          <PencilIcon />
                        </Button>
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          aria-label={t("campaign.delete", { name: i.name })}
                          onClick={() => {
                            if (confirm(t("hb.items.deleteConfirm", { name: i.name })))
                              deleteItem.mutate(i.id!, { onError: (e) => toast.error(t("hb.deleteFailed"), { description: e.message }) });
                          }}
                        >
                          <Trash2Icon />
                        </Button>
                      </>
                    )}
                  </div>
                  <RichText text={i.description} className="mt-1 text-muted-foreground" />
                </article>
              ))}
          </div>
        </section>
      ))}
      {editing && (
        <ItemDialog
          item={editing}
          busy={saveItem.isPending}
          onClose={() => setEditing(null)}
          onSave={(item) =>
            saveItem.mutate(item, {
              onSuccess: () => {
                toast.success(t("hb.saved", { name: item.name }));
                setEditing(null);
              },
              onError: (e) => toast.error(t("hb.saveFailed"), { description: e.message }),
            })
          }
        />
      )}
    </div>
  );
}

function ItemDialog({ item, busy, onClose, onSave }: { item: HomebrewItem; busy: boolean; onClose: () => void; onSave: (i: HomebrewItem) => void }) {
  const { t } = useTranslation();
  const kindName = useItemKind();
  const rarityName = useRarityName();
  const u = useUnits();
  const [f, setF] = useState<HomebrewItem>(item);
  const set = (patch: Partial<HomebrewItem>) => setF((x) => ({ ...x, ...patch }));
  const num = (v: string) => (v.trim() === "" ? null : Number(v) || 0);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{item.id ? t("campaign.page.edit", { name: item.name }) : t("campaign.items.new")}</DialogTitle>
          <DialogDescription>{t("hb.items.dialog")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("campaign.settings.name")}>
            <Input value={f.name} onChange={(e) => set({ name: e.target.value })} maxLength={100} autoFocus />
          </Field>
          <Field label={t("hb.items.book")} hint={t("hb.items.bookHint")}>
            <Input value={f.source ?? ""} onChange={(e) => set({ source: e.target.value })} maxLength={100} />
          </Field>
          <Field label={t("campaign.dialog.kind")}>
            <select className={select} value={f.kind} onChange={(e) => set({ kind: e.target.value })}>
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {kindName(k)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("campaign.dialog.rarity")}>
            <select className={select} value={f.rarity} onChange={(e) => set({ rarity: e.target.value })}>
              {RARITIES.map((r) => (
                <option key={r} value={r}>
                  {rarityName(r)}
                </option>
              ))}
            </select>
          </Field>
          {(f.kind === "Weapon" || f.kind === "Armor") && (
            <Field label={f.kind === "Weapon" ? t("hb.items.fromWeapon") : t("hb.items.fromArmor")} hint={f.kind === "Weapon" ? t("hb.items.fromWeaponHint") : t("hb.items.fromArmorHint")} wide={f.kind === "Armor"}>
              <Input value={f.base ?? ""} onChange={(e) => set({ base: e.target.value })} maxLength={60} />
            </Field>
          )}
          {f.kind === "Weapon" && (
            <Field label={t("hb.items.damage")} hint={t("hb.items.damageHint")}>
              <Input value={f.damage ?? ""} onChange={(e) => set({ damage: e.target.value.replace(/[^\dd]/gi, "").toLowerCase() || null })} maxLength={6} placeholder={t("hb.items.asWeapon")} />
            </Field>
          )}
          {(f.kind === "Weapon" || f.kind === "Armor") && (
            <Field
              label={t("hb.items.magicBonus")}
              hint={f.base?.trim() ? t(f.kind === "Weapon" ? "hb.items.bonusWeapon" : "hb.items.bonusArmor") : t(f.kind === "Weapon" ? "hb.items.needsWeapon" : "hb.items.needsArmor")}
            >
              <select className={select} value={f.enhancement ?? 0} onChange={(e) => set({ enhancement: Number(e.target.value) || null })}>
                <option value={0}>{t("hb.items.noBonus")}</option>
                {[1, 2, 3].map((n) => (
                  <option key={n} value={n}>
                    +{n}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label={t("campaign.dialog.attunement")}>
            <select className={select} value={f.attunement ? "yes" : "no"} onChange={(e) => set({ attunement: e.target.value === "yes" })}>
              <option value="no">{t("hb.items.notNeeded")}</option>
              <option value="yes">{t("hb.items.requires")}</option>
            </select>
          </Field>
          {f.attunement ? (
            <Field label={t("hb.items.attunementBy")} hint={t("hb.items.attunementByHint")}>
              <Input value={f.attunementBy ?? ""} onChange={(e) => set({ attunementBy: e.target.value })} maxLength={60} />
            </Field>
          ) : (
            <span />
          )}
          <Field label={t("hb.items.chargesField")}>
            <Input inputMode="numeric" value={f.charges ?? ""} onChange={(e) => set({ charges: num(e.target.value.replace(/\D/g, "")) })} />
          </Field>
          <Field label={t("hb.items.weight", { unit: u.weightUnit })}>
            <WeightInput pounds={f.weight} onPounds={(weight) => set({ weight })} />
          </Field>
          <Field label={t("hb.items.whatItDoes")} hint={t("hb.items.whatItDoesHint")} wide>
            <textarea rows={8} className={area} value={f.description} onChange={(e) => set({ description: e.target.value })} maxLength={20000} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("campaign.ui.cancel")}
          </Button>
          <Button disabled={busy || !f.name.trim()} onClick={() => onSave(f)}>
            {busy && <Spinner />} {t("campaign.ui.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function HomebrewMonsters({ startNew }: { startNew?: boolean } = {}) {
  const { t } = useTranslation();
  const { data, isLoading } = useHomebrewMonsters();
  const { saveMonster, deleteMonster } = useHomebrewActions();
  // a tab mounts when it is shown: ?new=1 opens its form once
  const [editing, setEditing] = useState<HomebrewMonster | null>(() => (startNew && isAdmin() ? { ...EMPTY_MONSTER, abilities: { ...EMPTY_MONSTER.abilities } } : null));
  const admin = isAdmin();
  const monsters = [...(data ?? [])].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 text-sm text-muted-foreground">
          {t("hb.monsters.intro")}
        </p>
        {admin ? (
          <Button onClick={() => setEditing({ ...EMPTY_MONSTER, abilities: { ...EMPTY_MONSTER.abilities } })}>
            <PlusIcon /> {t("hb.monsters.new")}
          </Button>
        ) : (
          <span className="text-sm text-muted-foreground">{t("hb.unlock")}</span>
        )}
      </div>
      {isLoading && <Spinner className="mx-auto my-8 size-6" />}
      {!isLoading && monsters.length === 0 && <p className="celestial-empty text-sm text-muted-foreground">{t("hb.monsters.none")}</p>}
      <div className="grid gap-3 md:grid-cols-2">
        {monsters.map((m) => (
          <article key={m.id} id={`monster-${m.id}`} className="scroll-mt-24 rounded-lg border bg-background/60 p-3 target:ring-2 target:ring-primary">
            {admin && (
              <div className="float-right flex gap-1">
                <Button size="icon-sm" variant="ghost" aria-label={t("campaign.page.edit", { name: m.name })} onClick={() => setEditing(m)}>
                  <PencilIcon />
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={t("campaign.delete", { name: m.name })}
                  onClick={() => {
                    if (confirm(t("campaign.deleteConfirm", { name: m.name }))) deleteMonster.mutate(m.id!, { onError: (e) => toast.error(t("hb.deleteFailed"), { description: e.message }) });
                  }}
                >
                  <Trash2Icon />
                </Button>
              </div>
            )}
            <HomebrewStatBlock monster={m} level={2} />
          </article>
        ))}
      </div>
      {editing && (
        <MonsterDialog
          monster={editing}
          busy={saveMonster.isPending}
          onClose={() => setEditing(null)}
          onSave={(m) =>
            saveMonster.mutate(m, {
              onSuccess: () => {
                toast.success(t("hb.saved", { name: m.name }));
                setEditing(null);
              },
              onError: (e) => toast.error(t("hb.saveFailed"), { description: e.message }),
            })
          }
        />
      )}
    </div>
  );
}

function MonsterDialog({ monster, busy, onClose, onSave }: { monster: HomebrewMonster; busy: boolean; onClose: () => void; onSave: (m: HomebrewMonster) => void }) {
  const { t } = useTranslation();
  const { abilityAbbr } = useGameTerms();
  const u = useUnits();
  const [m, setM] = useState<HomebrewMonster>(monster);
  const set = (patch: Partial<HomebrewMonster>) => setM((x) => ({ ...x, ...patch }));
  const text = (key: keyof HomebrewMonster, label: string, hint?: string, rows = 3) => (
    <Field label={label} hint={hint} wide>
      <textarea rows={rows} className={area} value={(m[key] as string | undefined) ?? ""} onChange={(e) => set({ [key]: e.target.value })} maxLength={8000} />
    </Field>
  );
  const line = (key: keyof HomebrewMonster, label: string, hint?: string) => (
    <Field label={label} hint={hint}>
      <Input value={(m[key] as string | undefined) ?? ""} onChange={(e) => set({ [key]: e.target.value })} maxLength={300} />
    </Field>
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{monster.id ? t("campaign.page.edit", { name: monster.name }) : t("hb.monsters.new")}</DialogTitle>
          <DialogDescription>{t("hb.monsters.dialog")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("campaign.settings.name")}>
            <Input value={m.name} onChange={(e) => set({ name: e.target.value })} maxLength={100} autoFocus />
          </Field>
          {line("kind", t("hb.monsters.kind"), t("hb.monsters.kindHint"))}
          <Field label={t("terms.armorClass")}>
            <Input inputMode="numeric" value={m.ac} onChange={(e) => set({ ac: Number(e.target.value.replace(/\D/g, "")) || 0 })} />
          </Field>
          {line("acNote", t("hb.monsters.acNote"), t("hb.monsters.acNoteHint"))}
          <Field label={t("terms.hitPoints")}>
            <Input inputMode="numeric" value={m.hp} onChange={(e) => set({ hp: Number(e.target.value.replace(/\D/g, "")) || 0 })} />
          </Field>
          {line("hpFormula", t("hb.monsters.hitDice"), t("hb.monsters.hitDiceHint"))}
          {line("speed", t("terms.speed"), `${t("hb.monsters.speedHint")}${u.units === "metric" ? ` ${t("hb.monsters.inFeet")}` : ""}`)}
          {line("cr", t("hb.monsters.cr"), t("hb.monsters.crHint"))}
          <div className="grid grid-cols-6 gap-2 sm:col-span-2">
            {ABILITY_KEYS.map((k) => (
              <Field key={k} label={abilityAbbr(k)}>
                <Input inputMode="numeric" value={m.abilities[k]} onChange={(e) => set({ abilities: { ...m.abilities, [k]: Number(e.target.value.replace(/\D/g, "")) || 0 } })} className="text-center" />
              </Field>
            ))}
          </div>
          {line("saves", t("hb.monsters.saves"), t("hb.monsters.savesHint"))}
          {line("skills", t("hb.monsters.skills"), t("hb.monsters.skillsHint"))}
          {line("defenses", t("hb.monsters.defenses"))}
          {line("senses", t("hb.monsters.senses"), `${t("hb.monsters.sensesHint")}${u.units === "metric" ? ` ${t("hb.monsters.inFeet")}` : ""}`)}
          {line("languages", t("hb.monsters.languages"))}
          <span />
          {text("traits", t("campaign.monster.sections.trait"), t("hb.monsters.onePerLine"), 4)}
          {text("actions", t("campaign.monster.sections.action"), t("hb.monsters.onePerLine"), 5)}
          {text("bonusActions", t("hb.monsters.bonusActions"))}
          {text("reactions", t("hb.monsters.reactions"))}
          {text("legendary", t("hb.monsters.legendary"))}
          <HomebrewCrCalculator monster={m} onUse={(cr) => set({ cr })} />
          {text("notes", t("hb.monsters.notes"), t("hb.monsters.notesHint"))}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("campaign.ui.cancel")}
          </Button>
          <Button disabled={busy || !m.name.trim()} onClick={() => onSave(m)}>
            {busy && <Spinner />} {t("campaign.ui.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
