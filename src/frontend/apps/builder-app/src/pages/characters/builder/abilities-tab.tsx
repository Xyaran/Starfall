import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { MinusIcon, PlusIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { apiClient } from "@/lib/api-client";
import { refreshCharacter } from "@/lib/api/builder";
import { cn } from "@/lib/utils";
import { ProficienciesCard } from "./proficiencies-card";

interface AbilityScore {
  abilityScoreId: string;
  name: string;
  abbreviation: string;
  baseScore: number;
  additionalScore: number;
  calculatedScore: number;
  calculatedModifier: number;
}

type Method = "manual" | "array" | "pointbuy";

const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];
// point buy: score -> cost, 27 points to spend
const POINT_COST: Record<number, number> = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
const POINTS = 27;

const fmt = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

const ABILITY_KEYS = ["STR", "DEX", "CON", "INT", "WIS", "CHA"] as const;
type AbilityKey = (typeof ABILITY_KEYS)[number];
const abilityKey = (abbreviation: string): AbilityKey | null => ABILITY_KEYS.find((k) => k === abbreviation.toUpperCase()) ?? null;

/**
 * Base ability scores by manual entry, the standard array or point buy; bonuses from species, background, feats
 * and ability score improvements are added by the builder.
 */
export function AbilitiesTab({ characterId }: { characterId: string }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["builder", characterId, "abilities"],
    queryFn: () => apiClient.get<{ abilityScores: AbilityScore[] }>(`/api/characters/${characterId}/ability-scores`),
  });
  const [method, setMethod] = useState<Method>("manual");

  const setBase = useMutation({
    mutationFn: ({ id, value }: { id: string; value: number }) => apiClient.post(`/api/characters/${characterId}/ability-scores/${id}/base`, { value }),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["builder", characterId, "abilities"] }).catch(() => {});
      refreshCharacter(qc, characterId);
    },
    onError: (e) => toast.error(t("builder.abilities.changeFailed"), { description: e.message }),
  });

  if (isLoading || !data) return <Spinner className="mx-auto my-8 size-5" />;
  const scores = data.abilityScores;

  const spent = scores.reduce((sum, a) => sum + (POINT_COST[a.baseScore] ?? 99), 0);
  const pointBuyValid = scores.every((a) => a.baseScore in POINT_COST);
  const usedArray = scores.map((a) => a.baseScore);

  function apply(values: number[]) {
    scores.forEach((a, i) => {
      if (a.baseScore !== values[i]) setBase.mutate({ id: a.abilityScoreId, value: values[i] });
    });
  }

  return (
    <div className="max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ["manual", t("builder.abilities.manual")],
            ["array", t("builder.abilities.array")],
            ["pointbuy", t("builder.abilities.pointbuy")],
          ] as [Method, string][]
        ).map(([key, label]) => (
          <Button key={key} size="sm" variant={method === key ? "secondary" : "outline"} onClick={() => setMethod(key)}>
            {label}
          </Button>
        ))}
        {method === "array" && (
          <Button size="sm" variant="ghost" onClick={() => apply(STANDARD_ARRAY)}>
            {t("builder.abilities.resetArray")}
          </Button>
        )}
        {method === "pointbuy" && (
          <>
            <Button size="sm" variant="ghost" onClick={() => apply(scores.map(() => 8))}>
              {t("builder.abilities.startFrom8")}
            </Button>
            <span className={cn("ms-auto text-sm", pointBuyValid && spent <= POINTS ? "text-muted-foreground" : "text-destructive")}>
              {pointBuyValid ? t("builder.abilities.pointsLeft", { left: POINTS - spent, total: POINTS }) : t("builder.abilities.pointBuyRange")}
            </span>
          </>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {scores.map((a) => {
          const bonus = a.calculatedScore - a.baseScore;
          const key = abilityKey(a.abbreviation);
          const name = key ? t(`abilities.${key}.name`) : a.name;
          return (
            <div key={a.abilityScoreId} className="rounded-lg border bg-background/60 p-4">
              <div className="flex items-baseline justify-between">
                <h3 className="font-heading text-lg tracking-wide">{name}</h3>
                <span className="text-xs text-muted-foreground">{key ? t(`abilities.${key}.abbr`) : a.abbreviation}</span>
              </div>
              <div className="mt-3 flex items-center gap-4">
                <div className="flex-1">
                  <div className="text-xs text-muted-foreground">{t("builder.abilities.base")}</div>
                  {method === "manual" && (
                    <Input
                      type="number"
                      aria-label={`${a.name}, base score`}
                      min={1}
                      max={30}
                      defaultValue={a.baseScore}
                      key={a.baseScore}
                      onBlur={(e) => {
                        const value = Math.max(1, Math.min(30, Number(e.target.value) || a.baseScore));
                        if (value !== a.baseScore) setBase.mutate({ id: a.abilityScoreId, value });
                      }}
                      className="w-20"
                    />
                  )}
                  {method === "array" && (
                    <select
                      aria-label={`${a.name}, base score`}
                      value={a.baseScore}
                      onChange={(e) => setBase.mutate({ id: a.abilityScoreId, value: Number(e.target.value) })}
                      className="h-9 w-20 rounded-md border bg-background px-2 text-sm"
                    >
                      {[...new Set([a.baseScore, ...STANDARD_ARRAY])].sort((x, y) => y - x).map((v) => (
                        <option key={v} value={v} disabled={v !== a.baseScore && usedArray.filter((u) => u === v).length >= STANDARD_ARRAY.filter((s) => s === v).length}>
                          {v}
                        </option>
                      ))}
                    </select>
                  )}
                  {method === "pointbuy" && (
                    <div className="flex items-center gap-1">
                      <Button
                        size="icon-sm"
                        variant="outline"
                        aria-label={t("builder.abilities.lower", { ability: name })}
                        disabled={a.baseScore <= 8 || setBase.isPending}
                        onClick={() => setBase.mutate({ id: a.abilityScoreId, value: a.baseScore - 1 })}
                      >
                        <MinusIcon />
                      </Button>
                      <span className="w-8 text-center">{a.baseScore}</span>
                      <Button
                        size="icon-sm"
                        variant="outline"
                        aria-label={t("builder.abilities.raise", { ability: name })}
                        disabled={a.baseScore >= 15 || !pointBuyValid || spent - (POINT_COST[a.baseScore] ?? 0) + (POINT_COST[a.baseScore + 1] ?? 99) > POINTS || setBase.isPending}
                        onClick={() => setBase.mutate({ id: a.abilityScoreId, value: a.baseScore + 1 })}
                      >
                        <PlusIcon />
                      </Button>
                    </div>
                  )}
                </div>
                <div className="text-center">
                  <div className="text-xs text-muted-foreground">{t("builder.abilities.bonus")}</div>
                  <div className="text-lg">{bonus ? fmt(bonus) : "–"}</div>
                </div>
                <div className="text-center">
                  <div className="text-xs text-muted-foreground">{t("builder.abilities.score")}</div>
                  <div className="font-heading text-3xl">{a.calculatedScore}</div>
                </div>
                <div className="rounded-full border px-3 py-1 text-lg">{fmt(a.calculatedModifier)}</div>
              </div>
            </div>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">{t("builder.abilities.bonusNote")}</p>

      <ProficienciesCard characterId={characterId} />
    </div>
  );
}
