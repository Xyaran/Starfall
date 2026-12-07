import { PaletteIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/components/theme-provider";
import { THEMES, type Theme } from "@/lib/themes";
import { useUnits } from "@/components/units-provider";
import { UNITS } from "@/lib/units";
import { SHEET_LANGUAGES, useSheetLanguage } from "@/lib/sheet-language";
import { InstallSteps } from "@/components/install-starfall";
import { useInstall } from "@/lib/install";
import { AppLanguagePicker } from "@/i18n/language-picker";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export function ModeToggle() {
  const { t } = useTranslation();
  const { theme, setTheme, previewTheme } = useTheme();
  const { units, setUnits } = useUnits();
  const [sheetLanguage, setSheetLanguage] = useSheetLanguage();
  const { installed } = useInstall();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Theme>(theme);
  function close(next: boolean) {
    setOpen(next);
    previewTheme(null);
    if (next) setDraft(theme);
  }
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t("settings.open")} title={t("settings.openTitle")}>
          <PaletteIcon />
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("settings.title")}</DialogTitle>
          <DialogDescription>{t("settings.description")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <h3 className="text-sm font-semibold">{t("language.app")}</h3>
          <AppLanguagePicker />
          <p className="text-xs text-muted-foreground">{t("language.note")}</p>
        </div>
        <div className="grid gap-3 border-t pt-4" role="group" aria-label={t("settings.themePreview")}>
          {THEMES.map((theme) => (
            <button
              type="button"
              key={theme.id}
              aria-pressed={draft === theme.id}
              onClick={() => {
                setDraft(theme.id);
                previewTheme(theme.id);
              }}
              className="flex min-h-20 items-center gap-4 rounded-xl border p-4 text-left hover:bg-muted aria-pressed:ring-2 aria-pressed:ring-ring"
            >
              <span className="flex shrink-0 -space-x-2" aria-hidden>
                {theme.colors.map((color) => (
                  <span key={color} className="size-7 rounded-full border border-black/20" style={{ background: color }} />
                ))}
              </span>
              <span>
                <span className="block font-semibold">{theme.name}</span>
                <span className="text-sm text-muted-foreground">{t(`settings.themes.${theme.id}`)}</span>
              </span>
            </button>
          ))}
          <Button
            variant="outline"
            aria-pressed={draft === "system"}
            onClick={() => {
              setDraft("system");
              previewTheme("system");
            }}
          >
            {t("settings.followDevice")}
          </Button>
        </div>
        {/* display only: the rules, saved characters, the PDF sheet and Aurora files keep feet and pounds */}
        <div className="grid gap-2 border-t pt-4">
          <h3 id="units-heading" className="text-sm font-semibold">{t("settings.units.heading")}</h3>
          <div role="group" aria-labelledby="units-heading" className="grid grid-cols-2 gap-2">
            {UNITS.map((u) => (
              <Button key={u} variant="outline" aria-pressed={units === u} onClick={() => setUnits(u)} className="h-auto flex-col gap-0 py-2 aria-pressed:ring-2 aria-pressed:ring-ring">
                <span className="font-semibold">{u === "imperial" ? t("settings.units.imperial") : t("settings.units.metric")}</span>
                <span className="text-xs font-normal text-muted-foreground">{u === "imperial" ? t("settings.units.imperialHint") : t("settings.units.metricHint")}</span>
              </Button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            {t("settings.units.note")}
          </p>
        </div>
        {/* the PDF sheet's printed labels only; the app and the rules content stay in English */}
        <div className="grid gap-2 border-t pt-4">
          <h3 id="sheet-language-heading" className="text-sm font-semibold">{t("settings.sheet.heading")}</h3>
          <div role="group" aria-labelledby="sheet-language-heading" className="grid grid-cols-2 gap-2">
            {SHEET_LANGUAGES.map((l) => (
              <Button key={l} variant="outline" aria-pressed={sheetLanguage === l} onClick={() => setSheetLanguage(l)} className="h-auto flex-col gap-0 py-2 aria-pressed:ring-2 aria-pressed:ring-ring">
                <span className="font-semibold">{l === "en" ? t("settings.sheet.english") : t("settings.sheet.french")}</span>
                <span className="text-xs font-normal text-muted-foreground">{l === "en" ? t("settings.sheet.englishHint") : t("settings.sheet.frenchHint")}</span>
              </Button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">{t("settings.sheet.note")}</p>
        </div>
        {!installed && (
          <details className="border-t pt-4">
            <summary className="text-sm font-semibold">{t("settings.install")}</summary>
            <div className="mt-3">
              <InstallSteps />
            </div>
          </details>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={() => close(false)}>
            {t("settings.cancel")}
          </Button>
          <Button
            onClick={() => {
              setTheme(draft);
              setOpen(false);
            }}
          >
            {t("settings.saveTheme")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
