# Sheet template translation

Writes French labels into Aurora's sheet templates (`src/frontend/apps/builder-app/src/assets/sheet/`) without
touching their form fields; the result goes to `assets/sheet/fr/` under the same file name.

- `translate_page.py <in.pdf> <out.pdf> <table>`: removes the page's text and writes every label again in French at
  the same place, size, colour and alignment, in Source Sans 3. A label wider than its room is condensed (down to
  75 %) when the table gives a maximum width. Words set one glyph at a time along an arc are laid out again on the
  same arc.
- `fr_<template>.py`: the table for one template: English label → (French, alignment `l`/`c`/`r`, maximum width).
  Terms follow the French SRD 5.1 (D&D 2014).
- `compare_fields.py <original> <translated>`: checks that the form fields and widgets are identical (names, places,
  default appearance, alignment, flags). A translation must print `identical form + widgets: True`.

Run in a throwaway container (the host needs nothing installed):

```bash
docker run --rm -v "$PWD:/r" -w /r python:3.13-slim sh -c '
  pip -q install --target /tmp/py pymupdf pikepdf fonttools && export PYTHONPATH=/tmp/py FONT_DIR=/r/fonts
  cd tools/sheet-translation
  python translate_page.py ../../src/frontend/apps/builder-app/src/assets/sheet/Page.details_2.pdf \
    ../../src/frontend/apps/builder-app/src/assets/sheet/fr/Page.details_2.pdf fr_details_2
  python compare_fields.py ../../src/frontend/apps/builder-app/src/assets/sheet/Page.details_2.pdf \
    ../../src/frontend/apps/builder-app/src/assets/sheet/fr/Page.details_2.pdf'
```

`FONT_DIR` holds `SourceSans3-Regular.ttf` and `SourceSans3-Bold.ttf` from
https://github.com/adobe-fonts/source-sans (release branch, `TTF/`); they are not kept in the repository.
