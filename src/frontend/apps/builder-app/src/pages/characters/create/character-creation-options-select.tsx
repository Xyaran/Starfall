import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { CharacterCreationOption, CharacterCreationOptions } from "@/lib/api/characters/queries";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";

export function CharacterCreationOptionsSelect({
  characterCreationOptions,
  onValueChange,
}: {
  characterCreationOptions: CharacterCreationOptions | undefined;
  onValueChange?: (value: string) => void;
}) {
  const { t } = useTranslation();
  const defaultValue = characterCreationOptions?.options[0]?.id;

  useEffect(() => {
    if (defaultValue && onValueChange) {
      onValueChange(defaultValue);
    }
  }, [defaultValue, onValueChange]);
  return (
    <>
      <Select onValueChange={onValueChange} defaultValue={defaultValue}>
        <SelectTrigger className="w-full" aria-label={t("create.option")}>
          <SelectValue placeholder={t("create.optionPlaceholder")} />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {characterCreationOptions?.options.map((option: CharacterCreationOption) => (
              <SelectItem key={option.id} value={option.id}>
                {option.name}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </>
  );
}
