import { LanguagesIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { LANGUAGES, LANGUAGE_NAMES, useAppLanguage } from "./index";

/** The app language, as a row of buttons (each language by its own name); saved for this browser. */
export function AppLanguagePicker({ className }: { className?: string }) {
  const { t } = useTranslation();
  const [language, setLanguage] = useAppLanguage();
  return (
    <div role="group" aria-label={t("language.app")} className={cn("flex flex-wrap items-center gap-1.5", className)}>
      <LanguagesIcon aria-hidden className="size-4 text-muted-foreground" />
      {LANGUAGES.map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          aria-pressed={language === l}
          onClick={() => setLanguage(l)}
          className="rounded-md border px-2.5 py-1 text-sm hover:bg-muted aria-pressed:border-[var(--ornament)] aria-pressed:bg-muted aria-pressed:font-semibold"
        >
          {LANGUAGE_NAMES[l]}
        </button>
      ))}
    </div>
  );
}
