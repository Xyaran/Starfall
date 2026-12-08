import { CheckIcon, LanguagesIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { LANGUAGES, LANGUAGE_NAMES, useAppLanguage } from "./index";

/** The app language, as a drop-down in the top bar (each language by its own name); saved for this browser. */
export function AppLanguageMenu({ className }: { className?: string }) {
  const { t } = useTranslation();
  const [language] = useAppLanguage();
  const label = t("language.current", { name: LANGUAGE_NAMES[language] });
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          title={label}
          aria-label={label}
          className={cn("flex items-center gap-1.5 rounded-md border p-2 text-xs hover:bg-muted sm:px-2 sm:py-1", className)}
        >
          <LanguagesIcon aria-hidden className="size-4 sm:size-3.5" />
          {/* the code stays on a phone too, so the button reads as the language choice */}
          <span className="uppercase">{language}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        <AppLanguageMenuItems />
        <DropdownMenuSeparator />
        <p className="max-w-64 px-2 py-1.5 text-xs text-muted-foreground">{t("language.note")}</p>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The language choices, with a label: in the top bar's drop-down and in the phone menu. */
export function AppLanguageMenuItems({ itemClassName }: { itemClassName?: string }) {
  const { t } = useTranslation();
  const [language, setLanguage] = useAppLanguage();
  return (
    <>
      <DropdownMenuLabel className="flex items-center gap-2"><LanguagesIcon aria-hidden className="size-4" />{t("language.app")}</DropdownMenuLabel>
      <DropdownMenuSeparator />
      {LANGUAGES.map((l) => (
        <DropdownMenuItem key={l} lang={l} onSelect={() => setLanguage(l)} className={cn("justify-between", itemClassName)}>
          {LANGUAGE_NAMES[l]}
          {language === l && <CheckIcon aria-hidden className="size-4" />}
        </DropdownMenuItem>
      ))}
    </>
  );
}
