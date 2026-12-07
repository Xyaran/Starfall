# The PDF sheet's templates and fonts

Everything the character sheet PDF is made from, built into the web app so the sheet works straight after setup
(`lib/aurora-sheet.ts` places the pages and writes the character into their boxes).

- **Templates** (`Page.*`, `Aurora.Pages.*`, `Partial.*`): Aurora Builder's sheet pages, strips and cards, taken from its
  installer, with the drawing unchanged. Aurora Builder is by Bas Driessen ([aurorabuilder.com](https://www.aurorabuilder.com)); the
  sheet's artwork and the Dungeons & Dragons logos belong to their owners (Wizards of the Coast). Four pages
  (`Page.background`, `Page.details_2`, `Aurora.Pages.equipment_page`, `Aurora.Pages.notes_page`) came with complete
  copies of Myriad Pro or Calibri attached as their form boxes' default font. Those are removed (the boxes now name
  Helvetica): the sheet never used them, since it reads only the boxes' places, sizes and colours and writes the values
  with the fonts below. The pages carry only the small font subsets their drawing needs.
- **`sheet-text-*.ttf`**: Carlito (Calibri's metric twin) cut down to Latin, for features, traits and spell texts.
  SIL Open Font License 1.1, see `OFL-sheet-text.txt`.
- **`sheet-fields-regular.ttf`**: Adobe's Source Sans 3 Regular cut down to Latin, for the values in the form boxes.
  SIL Open Font License 1.1, see `OFL-sheet-fields.txt`.

The fonts are renamed (Starfall Sheet Text, Starfall Sheet Fields) because the license reserves the names Carlito
and Source for unchanged copies. Cut down with fonttools `pyftsubset` (Latin, Latin Extended, Greek, Cyrillic,
punctuation and symbols; no ligatures, which pdf-lib turned into gaps).

## French templates (`fr/`)

Copies of the templates above with their printed labels in French, used when the interface is in French (the
character's own language, else the app language: `lib/sheet-language.ts`, `i18n/`); a page without a French copy stays in English. The drawing and the form fields
are Aurora's, unchanged (same names, places and sizes); only the labels were written again, by
`tools/sheet-translation/` (see its README).

- **Terms**: D&D 2014 rules, as worded in the French *System Reference Document 5.1* by Wizards of the Coast LLC,
  available at https://dnd.wizards.com/resources/systems-reference-document, licensed under the Creative Commons
  Attribution 4.0 International License (https://creativecommons.org/licenses/by/4.0/legalcode).
- **Font of the labels**: Adobe's Source Sans 3 Regular and Bold (SIL Open Font License 1.1, see
  `fr/OFL-sheet-labels.txt`), embedded in each page as a WinAnsi subset. Aurora's Scala Sans subsets only carry the
  glyphs of the English labels (no accents, J, Q or ’).
- **Skills** are listed in French alphabetical order. Their rows keep the fields named after the English skills, so
  `detailsValues` writes each skill into the row where its French name stands (`SKILL_ROWS` in `lib/aurora-sheet.ts`).
