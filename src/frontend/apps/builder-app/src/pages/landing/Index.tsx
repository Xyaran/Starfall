import { Badge } from "@/components/ui/badge";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BookOpenIcon, ChevronRightIcon, SwordsIcon, UsersIcon } from "lucide-react";
import { HourlyBackdrop } from "@/components/hourly-backdrop";
import { BATTLE_BACKGROUND, ENCOUNTER_ART, HOMEBREW_TILE, LORE_BACKGROUND } from "@/lib/art";
import { CelestialDivider, OrnamentalCorner } from "@/components/ornaments";

function LandingTile({
  title,
  description,
  url,
  image,
  fallbackImage,
  imagePosition = "object-center",
  size = "lg",
  tag = undefined,
  enabled = true,
}: {
  title: string;
  description: string;
  url: string;
  image?: string;
  /** shown when the picture isn't there (a group's own picture the server may not have) */
  fallbackImage?: string;
  /** which part of the picture stays in view when the tile crops it */
  imagePosition?: "object-center" | "object-top" | "object-[50%_28%]";
  size?: "sm" | "lg";
  tag?: string;
  enabled?: boolean;
}) {
  const isLarge = size === "lg";

  return (
    <div className="relative h-full">
      <Link
        to={url}
        className={`ornament-hover block h-full relative overflow-hidden rounded-[0.7rem] group border border-[var(--ornament-line)] bg-[#101827] shadow-sm ${enabled ? "" : "pointer-events-none"} `}
      >
        {image ? (
          <img
            src={image}
            alt=""
            onError={(event) => {
              const img = event.currentTarget;
              if (fallbackImage && !img.src.endsWith(fallbackImage)) img.src = fallbackImage;
              else img.hidden = true;
            }}
            className={`absolute inset-0 w-full h-full object-cover ${imagePosition} transition-transform duration-500 scale-100 group-hover:scale-105 ${
              enabled ? "" : "grayscale-85 group-hover:grayscale-0 "
            }`}
          />
        ) : (
          <div className="absolute inset-0 bg-linear-to-br from-muted to-background" />
        )}

        <div className="absolute inset-0 bg-linear-to-t from-black/85 via-black/35 via-45% group-hover:from-black/75 to-transparent" />
        {/* 
        <div className="absolute rounded-lg rotate-160 w-20 h-20 -top-7 -right-5 bg-accent shadow-2xl"></div>
        <SwordsIcon className="absolute  top-1 right-4 size-6 rotate-0 opacity-20 mt-2.5 ms-2.5" /> */}

        <div
          className={`prose prose-neutral dark:prose-invert absolute text-white ${
            isLarge ? "left-2 right-2 bottom-2 sm:left-8 sm:right-8 sm:bottom-8" : "left-2 right-2 bottom-2 sm:left-4 sm:right-4 sm:bottom-4"
          }  `}
        >
          {isLarge ? (
            <>
              <h3 className="text-lg! sm:text-2xl! lg:text-[1.7rem]! uppercase tracking-wide text-white mb-0">{title}</h3>
              <p className="text-sm sm:text-base text-white/85 mb-0 max-w-xl pe-8">{description}</p>
            </>
          ) : (
            <>
              <h3 className="text-sm sm:text-base! lg:text-lg! uppercase tracking-wide text-white mb-0 mt-1 leading-tight">{title}</h3>
              <p className="text-xs sm:text-sm text-white/85 mb-0 pe-6">{description}</p>
            </>
          )}
        </div>
        <ChevronRightIcon aria-hidden className={`absolute text-white/80 transition-transform group-hover:translate-x-0.5 ${isLarge ? "right-3 bottom-3 size-6 sm:right-6 sm:bottom-7" : "right-2 bottom-2 size-5 sm:right-3 sm:bottom-3"}`} />
        <div className={` absolute ${isLarge ? "left-2 right-2 top-2 sm:left-8 sm:right-8 sm:top-8" : "left-2 top-2 sm:left-4 sm:right-4 sm:top-4"}  `}>
          {tag === undefined ? null : (
            <>
              <Badge variant={"outline"} className="backdrop-blur text-white border-white/50">
                {tag}
              </Badge>
            </>
          )}
        </div>
      </Link>
      {/* one subtle accent per tile: the feature tile also gets the opposite corner */}
      <OrnamentalCorner corner="tl" />
      {isLarge && <OrnamentalCorner corner="br" />}
    </div>
  );
}

// each tile's title and description: landing.tiles.<id>.title / .description
const tiles = [
  {
    id: "builder",
    url: "/characters",
    image: "/images/spiritdragon_olivierbernard_full.jpg",
  },
  {
    id: "battle",
    url: "/battle",
    image: BATTLE_BACKGROUND,
  },
  {
    id: "campaigns",
    url: "/campaigns",
    image: "/images/drow.jpg",
  },
  {
    id: "lore",
    url: "/lore",
    image: LORE_BACKGROUND,
  },
  {
    id: "homebrew",
    url: "/homebrew",
    image: HOMEBREW_TILE,
    imagePosition: "object-top" as const,
  },
  {
    id: "encounters",
    url: "/encounters",
    image: ENCOUNTER_ART,
    fallbackImage: BATTLE_BACKGROUND,
    // a wide strip: keep the creature's face and hands in view
    imagePosition: "object-[50%_28%]" as const,
  },
] as const;

// landing.support.<id>.title / .text
const SUPPORT = [
  { id: "characters", icon: UsersIcon },
  { id: "table", icon: SwordsIcon },
  { id: "reference", icon: BookOpenIcon },
] as const;

export function LandingPage2() {
  const { t } = useTranslation();
  const tile = (i: number) => {
    const { id, ...rest } = tiles[i];
    return { ...rest, title: t(`landing.tiles.${id}.title`), description: t(`landing.tiles.${id}.description`) };
  };
  return (
    <div className="landing-page pb-4 [--ornament-corner-size:3.25rem]">
      <HourlyBackdrop />
      {/* the brand block (the supplied D20 emblem over the live wordmark) beside the introduction */}
      <header className="mb-6 grid items-center gap-5 sm:grid-cols-[15rem_1fr] sm:gap-8 lg:mb-7">
        <h1 data-ornament className="starfall-brand mx-auto w-full max-w-[15rem]">
          <span aria-hidden className="starfall-emblem" />
          <span className="starfall-wordmark">Starfall</span>
        </h1>
        <div className="max-w-2xl text-center sm:text-left">
          <p className="fantasy-eyebrow justify-center sm:justify-start" data-rule>{t("landing.eyebrow")}</p>
          <p className="mt-3 text-base text-muted-foreground sm:text-lg">{t("landing.intro")}</p>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:grid-rows-2 lg:h-[31rem] 4xl:h-[38rem]">
        <div className="h-72 sm:col-span-2 lg:row-span-2 lg:h-auto">
          <LandingTile {...tile(0)} />
        </div>
        <div className="h-44 lg:h-auto">
          <LandingTile {...tile(1)} size="sm" />
        </div>
        <div className="h-44 lg:h-auto">
          <LandingTile {...tile(4)} size="sm" />
        </div>
        <div className="h-44 lg:h-auto">
          <LandingTile {...tile(2)} size="sm" />
        </div>
        <div className="h-44 lg:h-auto">
          <LandingTile {...tile(3)} size="sm" />
        </div>
      </div>
      <div className="mt-4 h-44 sm:h-52 lg:h-56">
        <LandingTile {...tile(5)} />
      </div>

      <CelestialDivider className="my-2.5" />
      <section aria-label={t("landing.whatItDoes")} className="grid gap-4 sm:grid-cols-3">
        {SUPPORT.map(({ id, icon: Icon }) => (
          <div key={id} data-ornament="corner" className="flex items-start gap-3 rounded-[0.7rem] border border-[var(--ornament-faint)] bg-card/50 px-4 py-4 lg:gap-4 lg:px-5">
            <Icon aria-hidden strokeWidth={1.4} className="mt-0.5 size-7 shrink-0 text-[var(--ornament)] lg:size-9" />
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-[0.2em] text-foreground">{t(`landing.support.${id}.title`)}</h2>
              <p className="mt-1.5 text-sm text-muted-foreground">{t(`landing.support.${id}.text`)}</p>
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
