/**
 * The homebrew monster form's challenge rating calculator: the 2014 Dungeon Master's Guide's "Creating a Monster"
 * method (lib/rules/monster-cr.ts), started from the stat block being written and changed by the DM. Only the CR it
 * hands back ("Use CR …") is saved with the monster; the calculator's own numbers last while the form is open.
 */
import { useTranslation } from "react-i18next";
import { CalculatorIcon, ChevronDownIcon } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { HomebrewMonster } from "@/lib/rules/homebrew";
import { challengeRating, crStep, damageOptions, damagePerRound, settledCr, startingInput, type CrInput } from "@/lib/rules/monster-cr";
import { cn } from "@/lib/utils";

type Toggle = "resistances" | "immunities" | "vulnerabilities" | "fliesAndRanged" | "magicResistance" | "usesSaves";
type Amount = "savingThrows" | "legendaryResistances" | "attackBonus" | "saveDc" | "extraHp" | "extraAc" | "extraAttack";

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : "±0");
const number = (text: string, min: number, max: number) => {
  const n = Number(text.replace(/[−–]/g, "-").replace(/[^\d.-]/g, ""));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : 0;
};

function Check({ on, onChange, children }: { on: boolean; onChange: (on: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm sm:min-h-8">
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="size-4 shrink-0" />
      <span>{children}</span>
    </label>
  );
}

function Amount({ label, value, onChange, min = 0, max = 99, hint }: { label: string; value: number; onChange: (n: number) => void; min?: number; max?: number; hint?: string }) {
  // the text as typed while the field is in use ("", "-" on the way to a number); the number follows each good value
  const [text, setText] = useState<string | null>(null);
  return (
    <label className="flex flex-wrap items-center gap-2 text-sm">
      <Input
        aria-label={label}
        inputMode={min < 0 ? "text" : "numeric"}
        value={text ?? String(value)}
        onChange={(e) => {
          setText(e.target.value);
          if (/\d/.test(e.target.value)) onChange(number(e.target.value, min, max));
        }}
        onBlur={() => setText(null)}
        className="h-9 w-16 px-1 text-center sm:h-8"
      />
      <span>
        {label}
        {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
      </span>
    </label>
  );
}

export function HomebrewCrCalculator({
  monster,
  onUse,
  defaultOpen = false,
  useLabel,
}: {
  monster: HomebrewMonster;
  /** hands the worked-out CR back (the form's field, or the monster saved with it) */
  onUse?: (cr: string) => void;
  defaultOpen?: boolean;
  useLabel?: string;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(defaultOpen);
  // what the DM changed; everything else follows the stat block as it is written
  const [changed, setChanged] = useState<Partial<Pick<CrInput, Toggle | Amount>>>({});
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [extraDamage, setExtraDamage] = useState(0);

  const options = useMemo(() => damageOptions(monster), [monster]);
  const start = useMemo(() => startingInput(monster, options), [monster, options]);
  const perRound = (key: string, fallback: number) => counts[key] ?? fallback;
  const input: CrInput = {
    ...start,
    ...changed,
    damagePerRound: damagePerRound(options, (o) => perRound(o.key, o.perRound)) + extraDamage,
  };
  const result = challengeRating(input);
  // the CR to hand back: the one that stays when it is the aim (the adjustments are sized by the aim)
  const settled = settledCr(input);
  const set = <K extends Toggle | Amount>(key: K, value: CrInput[K]) => setChanged((c) => ({ ...c, [key]: value }));
  const formCr = crStep(monster.cr) !== null ? monster.cr.trim() : null;

  return (
    <details open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)} className="group rounded-md border border-dashed p-3 sm:col-span-2">
      <summary className="flex cursor-pointer select-none list-none flex-wrap items-center gap-2 text-sm font-medium">
        <ChevronDownIcon className="size-4 transition-transform group-open:rotate-180" />
        <CalculatorIcon className="size-4 text-muted-foreground" /> {t("crCalc.title")}
        <span className="text-xs font-normal text-muted-foreground">
          ({t("crCalc.method", { cr: settled })}
          {formCr && formCr !== settled ? t("crCalc.formSays", { cr: formCr }) : ""})
        </span>
      </summary>
      {open && (
        <div className="mt-3 space-y-4">
          <p className="text-xs text-muted-foreground">
            {t("crCalc.intro")}
          </p>

          <section className="space-y-2" aria-labelledby="cr-defense">
            <h4 id="cr-defense" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {t("crCalc.defense")}
            </h4>
            <p className="text-sm">
              {t("crCalc.fromForm", { hp: monster.hp, ac: monster.ac, cr: result.expected.cr })}{" "}
              <span className="text-muted-foreground">
                ({result.expected.from === "form" ? t("crCalc.aimForm") : t("crCalc.aimHp")})
              </span>
            </p>
            <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
              <Check on={input.resistances} onChange={(on) => set("resistances", on)}>
                {t("crCalc.resistances")}
              </Check>
              <Check on={input.immunities} onChange={(on) => set("immunities", on)}>
                {t("crCalc.immunities")}
              </Check>
              <Check on={input.vulnerabilities} onChange={(on) => set("vulnerabilities", on)}>
                {t("crCalc.vulnerabilities")}
              </Check>
              <Check on={input.fliesAndRanged} onChange={(on) => set("fliesAndRanged", on)}>
                {t("crCalc.flies")}
              </Check>
              <Check on={input.magicResistance} onChange={(on) => set("magicResistance", on)}>
                {t("crCalc.magicResistance")}
              </Check>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <Amount label={t("crCalc.saves")} value={input.savingThrows} max={6} onChange={(n) => set("savingThrows", n)} hint={t("crCalc.savesHint")} />
              <Amount label={t("crCalc.legendaryResistance")} value={input.legendaryResistances} max={9} onChange={(n) => set("legendaryResistances", n)} />
              <Amount
                label={t("crCalc.extraHp")}
                value={input.extraHp}
                min={-999}
                max={999}
                onChange={(n) => set("extraHp", n)}
                hint={t("crCalc.extraHpHint")}
              />
              <Amount
                label={t("crCalc.extraAc")}
                value={input.extraAc}
                min={-10}
                max={10}
                onChange={(n) => set("extraAc", n)}
                hint={t("crCalc.extraAcHint")}
              />
            </div>
          </section>

          <section className="space-y-2" aria-labelledby="cr-offense">
            <h4 id="cr-offense" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {t("crCalc.offense")}
            </h4>
            {options.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("crCalc.noDamage")}</p>
            ) : (
              <ul className="space-y-1">
                {options.map((o) => (
                  <li key={o.key} className="flex flex-wrap items-center gap-2 text-sm">
                    <Input
                      aria-label={t("crCalc.usesARound", { name: o.name })}
                      inputMode="numeric"
                      value={perRound(o.key, o.perRound)}
                      onChange={(e) => setCounts({ ...counts, [o.key]: number(e.target.value, 0, 9) })}
                      className="h-9 w-12 px-1 text-center sm:h-8"
                    />
                    <span>×</span>
                    <span className="font-medium">{o.name}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {t("crCalc.damage", { n: o.average })}
                      {o.attackBonus !== undefined ? `, ${t("campaign.monster.toHit", { bonus: signed(o.attackBonus) })}` : ""}
                      {o.dc !== undefined ? `, ${t("crCalc.dc", { dc: o.dc })}` : ""}
                      {o.limit ? ` · ${o.limit}` : ""}
                      {o.section !== "action" ? ` · ${o.section === "bonus" ? t("crCalc.bonusAction") : o.section}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <Amount
              label={t("crCalc.extraDamage")}
              value={extraDamage}
              min={-999}
              max={999}
              onChange={setExtraDamage}
              hint={t("crCalc.extraDamageHint")}
            />
            <div className="grid gap-2 sm:grid-cols-2">
              <Amount label={t("crCalc.attackBonus")} value={input.attackBonus} min={-5} max={30} onChange={(n) => set("attackBonus", n)} />
              <Amount label={t("crCalc.saveDc")} value={input.saveDc} max={40} onChange={(n) => set("saveDc", n)} />
              <Amount
                label={t("crCalc.extraAttack")}
                value={input.extraAttack}
                min={-10}
                max={10}
                onChange={(n) => set("extraAttack", n)}
                hint={t("crCalc.extraAttackHint")}
              />
              <Check on={input.usesSaves} onChange={(on) => set("usesSaves", on)}>
                {t("crCalc.usesSaves")}
              </Check>
            </div>
          </section>

          <section aria-live="polite" className="space-y-2 rounded-md border p-2.5">
            <div className="grid gap-2 text-sm sm:grid-cols-2">
              <div>
                <p className="font-medium">{t("crCalc.defensive", { cr: result.defensive.cr })}</p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {t("crCalc.defensiveDetail", { hp: result.defensive.hp, cr: result.defensive.hpCr, ac: result.defensive.ac, expected: result.defensive.expectedAc })}{" "}
                  {result.defensive.steps === 0 ? t("crCalc.noChange") : `${signed(result.defensive.steps)}`}
                </p>
                {result.defensive.notes.length > 0 && <p className="text-xs text-muted-foreground">{result.defensive.notes.join("; ")}</p>}
              </div>
              <div>
                <p className="font-medium">{t("crCalc.offensive", { cr: result.offensive.cr })}</p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {t("crCalc.offensiveDetail", { damage: result.offensive.damage, cr: result.offensive.damageCr })}{" "}
                  {result.offensive.uses === "attack bonus" ? t("crCalc.usesAttack") : t("crCalc.usesDc")}{" "}
                  {result.offensive.uses === "attack bonus" ? signed(result.offensive.value) : result.offensive.value} {t("crCalc.against")}{" "}
                  {result.offensive.uses === "attack bonus" ? signed(result.offensive.expectedValue) : result.offensive.expectedValue}:{" "}
                  {result.offensive.steps === 0 ? t("crCalc.noChange") : signed(result.offensive.steps)}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className={cn("rounded-full bg-primary/10 px-2.5 py-0.5 text-sm font-semibold")}>{t("crCalc.final", { cr: result.final })}</span>
              {onUse && (
                <Button size="sm" variant="outline" disabled={formCr === settled} onClick={() => onUse(settled)}>
                  {formCr === settled ? t("crCalc.formIs", { cr: settled }) : `${useLabel ?? t("crCalc.use")} ${settled}`}
                </Button>
              )}
              {settled !== result.final && (
                <p className="basis-full text-xs text-muted-foreground">
                  {t("crCalc.settles", { final: result.final, settled })}
                </p>
              )}
              {Object.keys(changed).length + Object.keys(counts).length > 0 || extraDamage !== 0 ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setChanged({});
                    setCounts({});
                    setExtraDamage(0);
                  }}
                >
                  {t("crCalc.reset")}
                </Button>
              ) : null}
            </div>
          </section>
        </div>
      )}
    </details>
  );
}
