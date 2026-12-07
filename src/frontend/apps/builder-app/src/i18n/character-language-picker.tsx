import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LanguagesIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { apiClient } from "@/lib/api-client";
import { LANGUAGES, LANGUAGE_NAMES, normalizeLanguage, type Language } from "./index";
import { CHARACTER_LANGUAGE_FIELD, characterLanguageOf, fetchStory, storyKey } from "./character-language";

/**
 * The character's own interface language, in the builder's header: "the app's" (it follows the app language) or a
 * language that wins on this character's pages. Saved in its story, like the portrait frame.
 */
export function CharacterLanguagePicker({ characterId }: { characterId: string }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const story = useQuery({ queryKey: storyKey(characterId), queryFn: () => fetchStory(characterId) });
  const [saving, setSaving] = useState(false);
  const value = characterLanguageOf(story.data) ?? "";

  async function save(next: Language | null) {
    setSaving(true);
    try {
      // the story is saved whole: take the latest, change only the language
      const { fields } = await fetchStory(characterId);
      const updated = { ...fields };
      if (next) updated[CHARACTER_LANGUAGE_FIELD] = next;
      else delete updated[CHARACTER_LANGUAGE_FIELD];
      await apiClient.put(`/api/characters/${characterId}/story`, { fields: updated });
      qc.setQueryData(storyKey(characterId), { fields: updated });
    } catch (e) {
      toast.error(t("language.saveFailed"), { description: (e as Error).message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <label className="flex items-center gap-1.5 text-sm text-muted-foreground">
      <LanguagesIcon aria-hidden className="size-4" />
      <span>{t("language.character")}</span>
      <select
        value={value}
        disabled={story.isLoading || saving}
        onChange={(e) => save(normalizeLanguage(e.target.value))}
        className="h-7 rounded-md border bg-background px-1.5 text-foreground"
      >
        <option value="">{t("language.followApp")}</option>
        {LANGUAGES.map((l) => (
          <option key={l} value={l} lang={l}>
            {LANGUAGE_NAMES[l]}
          </option>
        ))}
      </select>
    </label>
  );
}
