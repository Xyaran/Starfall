import { ArrowLeftIcon, ArrowRightIcon, CheckIcon, FastForwardIcon, ScrollTextIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import type { BuilderChoice } from "@/lib/api/builder";
import { cn } from "@/lib/utils";
import { AbilitiesTab } from "./abilities-tab";
import { MagicTab } from "./magic-tab";
import { useCharacterHeader } from "@/lib/api/builder";
import { stepChoices, type StepAsks } from "@/lib/rules/wizard-steps";
import { PortraitFramer } from "./portrait-framer";
import { StartingEquipment } from "./starting-equipment";

type StepId = "rules" | "class" | "species" | "background" | "abilities" | "equipment" | "spells" | "done";

/** a step's title and explanation are wizard.steps.<id>.title / .hint; `sections` are the server's choice names */
interface Step extends StepAsks {
  id: StepId;
}

const STEPS: Step[] = [
  { id: "rules" },
  { id: "class", sections: ["Class"] },
  { id: "species", sections: ["Species"] },
  { id: "background", sections: ["Background", "Alignment", "Deity"] },
  { id: "abilities" },
  { id: "equipment" },
  { id: "spells", spells: true },
  { id: "done" },
];

/**
 * The builder step by step for new players: rules, class, species, background, ability scores, the books'
 * starting equipment and spells, one at a time with a short explanation. The same choices as the full builder, so
 * anyone can skip to it at any point.
 */
export function Wizard({
  characterId,
  choices,
  renderChoice,
  rules,
  aside,
  onExit,
}: {
  characterId: string;
  choices: BuilderChoice[];
  renderChoice: (choice: BuilderChoice, hideLabel: boolean) => ReactNode;
  rules: ReactNode;
  aside: ReactNode;
  onExit: () => void;
}) {
  const { t } = useTranslation();
  const title = (s: Step) => t(`wizard.steps.${s.id}.title`);
  const [at, setAt] = useState(0);
  const portraitUrl = useCharacterHeader(characterId).data?.character.portraitUrl;
  const step = STEPS[at];
  const heading = useRef<HTMLElement>(null);
  const pills = useRef<HTMLOListElement>(null);
  const first = useRef(true);
  // a new step starts at its top (on a phone Next is far down the page), and its button slides into view in the strip
  useEffect(() => {
    pills.current?.querySelector<HTMLElement>("[aria-current=step]")?.scrollIntoView({ block: "nearest", inline: "center" });
    if (first.current) {
      first.current = false;
      return;
    }
    heading.current?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }, [at]);
  const asks = (s: Step) => !!(s.sections || s.spells);
  const open = (s: Step) => stepChoices(s, choices).filter((c) => !c.optional && !c.selected).length;
  const shown = stepChoices(step, choices);

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2">
        <p className="min-w-0 flex-1 text-sm">
          <span className="font-medium">{t("wizard.banner")}</span>
          <span className="hidden sm:inline">{t("wizard.bannerMore")}</span>
        </p>
        <Button size="sm" variant="outline" className="shrink-0" onClick={onExit}>
          <FastForwardIcon /> <span className="sm:hidden">{t("wizard.fullBuilderShort")}</span>
          <span className="hidden sm:inline">{t("wizard.skipToFull")}</span>
        </Button>
      </div>

      {/* Wrap the level steps at every width; no horizontal navigation strip. */}
      <ol ref={pills} className="flex flex-wrap gap-1.5 pb-1" aria-label={t("wizard.stepsLabel")}>
        {STEPS.map((s, i) => {
          const left = open(s);
          return (
            <li key={s.id} className="shrink-0">
              <button
                type="button"
                onClick={() => setAt(i)}
                aria-current={i === at ? "step" : undefined}
                className={cn("flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-sm", i === at ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}
              >
                <span className="tabular-nums opacity-70">{i + 1}</span> {title(s)}
                {asks(s) && (left === 0 ?<CheckIcon className="size-3.5" /> : <span className="rounded-full bg-amber-500/90 px-1.5 text-[11px] text-black">{left}</span>)}
              </button>
            </li>
          );
        })}
      </ol>

      <div className={cn("grid gap-6", !step.spells && "lg:grid-cols-[minmax(0,1fr)_24rem] xl:grid-cols-[minmax(0,1fr)_28rem]")}>
        <section className="min-w-0 space-y-4">
          <header ref={heading} className="scroll-mt-20">
            <h2 className="font-heading text-2xl font-semibold">
              {at + 1}. {title(step)}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">{t(`wizard.steps.${step.id}.hint`)}</p>
          </header>

          {step.id === "rules" && rules}
          {asks(step) &&
            !step.spells &&
            (shown.length === 0 ? (
              <p className="text-sm text-muted-foreground">{step.spells ? t("wizard.noSpells") : t("wizard.nothingYet")}</p>
            ) : (
              <div className="space-y-2 rounded-lg border p-3">{shown.map((c) => renderChoice(c, c.depth === 0 && !!step.sections?.includes(c.name)))}</div>
            ))}
          {step.id === "abilities" && <AbilitiesTab characterId={characterId} />}
          {step.id === "equipment" && <StartingEquipment characterId={characterId} choices={choices} />}
          {step.id === "spells" && <MagicTab characterId={characterId} spellChoices={shown} renderChoice={(c) => renderChoice(c, false)} />}
          {step.id === "done" && (
            <div className="space-y-3">
              {STEPS.filter((s) => asks(s) && open(s) > 0).map((s) => (
                <p key={s.id} className="text-sm text-amber-700 dark:text-amber-300">
                  {t("wizard.stillOpen", { step: title(s), count: open(s) })}{" "}
                  <button type="button" className="underline" onClick={() => setAt(STEPS.indexOf(s))}>
                    {t("wizard.goBack")}
                  </button>
                </p>
              ))}
              <div className="flex flex-wrap gap-2">
                <Button asChild>
                  <Link to={`/characters/${characterId}/play`}>
                    <ScrollTextIcon /> {t("wizard.seeSheet")}
                  </Link>
                </Button>
                <Button variant="outline" onClick={onExit}>
                  {t("wizard.openFull")}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">{t("wizard.fullHas")}</p>
              <section className="space-y-3 rounded-lg border p-3">
                <h3 className="font-medium">{t("wizard.portraitTitle")}</h3>
                {portraitUrl ? (
                  <PortraitFramer characterId={characterId} portraitUrl={portraitUrl} />
                ) : (
                  <p className="text-sm text-muted-foreground">{t("wizard.noPortrait")}</p>
                )}
              </section>
            </div>
          )}

          <div className="flex items-center gap-2 border-t pt-4">
            <Button variant="outline" disabled={at === 0} onClick={() => setAt(at - 1)}>
              <ArrowLeftIcon /> {t("wizard.back")}
            </Button>
            <span className="flex-1" />
            {at < STEPS.length - 1 && (
              <Button onClick={() => setAt(at + 1)}>
                {t("wizard.next", { step: title(STEPS[at + 1]) })} <ArrowRightIcon />
              </Button>
            )}
          </div>
        </section>
        {!step.spells && (asks(step) ? <aside className="hidden lg:block">{aside}</aside> : <div className="hidden lg:block" />)}
      </div>
    </div>
  );
}
