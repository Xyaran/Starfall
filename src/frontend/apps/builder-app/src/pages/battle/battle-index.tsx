/** The Battle Action Simulator's start: choose a character to take into a fight. */
import { useTranslation } from "react-i18next";
import { useContentNames } from "@/i18n/content-names";
import { SwordsIcon } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useCharacterList } from "@/lib/api/builder";
import { usePlayer } from "@/lib/player";
import { cn } from "@/lib/utils";

export function BattleIndexPage() {
  const { t } = useTranslation();
  const names = useContentNames();
  const { player } = usePlayer();
  const [everyone, setEveryone] = useState(!player);
  const list = useCharacterList(everyone ? null : player);
  const characters = [...(list.data?.characters ?? [])].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="relative min-h-[calc(100vh-4rem)] overflow-hidden">
      <BattleBackdrop />
      <div className="relative mx-auto max-w-5xl px-4 py-10 sm:py-16 3xl:max-w-7xl">
        <p className="text-sm font-semibold uppercase tracking-[0.3em] text-[var(--warning)]">{t("battle.index.kicker")}</p>
        <h1 className="mt-2 font-heading text-4xl tracking-wide text-foreground drop-shadow sm:text-5xl">{t("battle.header.title")}</h1>
        <p className="mt-3 max-w-2xl text-sm text-muted-foreground sm:text-base">
          {t("battle.index.intro")}
        </p>

        <div className="mt-8 flex flex-wrap items-center gap-2">
          {player && (
            <Button size="sm" variant={everyone ? "outline" : "secondary"} onClick={() => setEveryone(false)}>
              {t("battle.index.mine", { name: player })}
            </Button>
          )}
          <Button size="sm" variant={everyone ? "secondary" : "outline"} onClick={() => setEveryone(true)}>
            {t("battle.index.everyone")}
          </Button>
        </div>

        {list.isLoading ? (
          <Spinner className="mx-auto my-16 size-6 text-foreground" />
        ) : characters.length === 0 ? (
          <p className="mt-10 rounded-lg border border-border bg-muted p-6 text-muted-foreground backdrop-blur">
            {t("battle.index.none")}{" "}
            <Link to="/characters/create" className="underline">
              {t("battle.index.make")}
            </Link>
            .
          </p>
        ) : (
          <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 3xl:grid-cols-4">
            {characters.map((c) => (
              <li key={c.characterId}>
                <Link
                  to={`/battle/${c.characterId}`}
                  className={cn(
                    "group flex items-center gap-3 rounded-xl border border-border bg-muted p-3 text-foreground shadow-lg backdrop-blur-md transition",
                    "hover:border-amber-300/60 hover:bg-muted focus-visible:outline-2 focus-visible:outline-amber-300",
                  )}
                >
                  {c.portraitUrl ? (
                    <img src={c.portraitUrl} alt="" className="size-14 shrink-0 rounded-lg border border-border object-cover" />
                  ) : (
                    <span className="flex size-14 shrink-0 items-center justify-center rounded-lg border border-border bg-muted">
                      <SwordsIcon className="size-6 text-[var(--warning)]" />
                    </span>
                  )}
                  <span className="min-w-0">
                    <span className="block truncate font-heading text-lg tracking-wide group-hover:text-[var(--warning)]">{c.name}</span>
                    <span className="block truncate text-sm text-muted-foreground">
                      {t("battle.index.level", { level: c.level, build: names.inText(c.build) })}
                    </span>
                    {everyone && <span className="block truncate text-sm text-muted-foreground">{c.playerName}</span>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/** The simulator uses the same theme surface as the builder. */
export function BattleBackdrop() { return <div aria-hidden className="pointer-events-none absolute inset-0 bg-background" />; }
