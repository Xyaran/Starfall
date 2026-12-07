import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { LanguagesIcon } from "lucide-react";
import { useMemo } from "react";
import { InfoCard } from "@/components/info-card";
import { Spinner } from "@/components/ui/spinner";
import { apiClient } from "@/lib/api-client";
import { summarizeProficiencies, type ProficiencyEntry, type ProficiencyRegistration } from "@/lib/rules/proficiencies";

// each group's title: builder.proficiencies.groups.<key>
const GROUPS: { key: keyof ReturnType<typeof summarizeProficiencies>; always?: boolean }[] = [
  { key: "savingThrows", always: true },
  { key: "skills", always: true },
  { key: "armor", always: true },
  { key: "weapons", always: true },
  { key: "tools", always: true },
  { key: "languages", always: true },
  { key: "other" },
];

/**
 * Everything the character is proficient in and the languages it speaks, like the Proficiencies & Languages box on
 * Aurora's sheet, with where each one comes from. Point at a name for what it covers.
 */
export function ProficienciesCard({ characterId }: { characterId: string }) {
  const { t } = useTranslation();
  const { data, isLoading } = useQuery({
    queryKey: ["builder", characterId, "registrations"],
    queryFn: () => apiClient.get<{ registrations: ProficiencyRegistration[] }>(`/api/characters/${characterId}/registrations`),
  });
  const summary = useMemo(() => (data ? summarizeProficiencies(data.registrations) : null), [data]);

  return (
    <section className="rounded-lg border bg-background/60">
      <h2 className="flex items-center gap-2 border-b px-4 py-3 font-heading text-lg tracking-wide">
        <LanguagesIcon className="size-5 text-muted-foreground" />
        {t("builder.proficiencies.title")}
      </h2>
      {isLoading || !summary ? (
        <Spinner className="m-4 size-4" />
      ) : (
        <div className="grid gap-x-6 gap-y-4 p-4 sm:grid-cols-2">
          {GROUPS.filter((g) => g.always || summary[g.key].length > 0).map((g) => (
            <div key={g.key} className="min-w-0">
              <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">{t(`builder.proficiencies.groups.${g.key}`)}</h3>
              {summary[g.key].length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("builder.proficiencies.none")}</p>
              ) : (
                <ul className="space-y-0.5 text-sm">
                  {summary[g.key].map((e) => (
                    <Entry key={e.name} entry={e} />
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function Entry({ entry }: { entry: ProficiencyEntry }) {
  const { t } = useTranslation();
  return (
    <li className="flex flex-wrap items-baseline gap-x-2">
      <InfoCard id={entry.elementId}>{entry.name}</InfoCard>
      {entry.expertise && (
        <span title={t("builder.proficiencies.expertiseTitle")} className="rounded border px-1 text-[11px] font-medium uppercase leading-4 tracking-wide text-muted-foreground">
          {t("builder.proficiencies.expertise")}
        </span>
      )}
      {entry.sources.length > 0 && <span className="text-xs text-muted-foreground">{entry.sources.join(" · ")}</span>}
    </li>
  );
}
