# scale42 icon art sources

| File | What it is |
| --- | --- |
| `prompts.json` | One image prompt per component and hull (291), with the shared style block and per-category palettes. Each item also records the classic Stars! part it reinterprets (`stars_reference_tile`, a name only), a word description of that icon, and the item's own description. |
| `build_prompts.py` | Rebuilds `prompts.json` from the item JSON: `python3 tech-tree/scale42/art/build_prompts.py` |
| `mapping.py`, `stars-reference-ids.json` | Item to classic part name mapping (names only, no images). |
| `icon_desc_1.py` … `icon_desc_4.py` | Word descriptions of what each classic icon depicted, used inside the prompts. |
| `render-overrides.json` | Exact text added to a prompt for the items that were redrawn or got a "no markings" line. |
| `masters/` | 1024×1024 JPG master per item (about 43 MB total). |
| `build_tiles.py` | Builds the 64/128 PNG tiles, `images/manifest.json`, and `images/contact-sheet.png` from `masters/`. |

No Stars! or craig-stars artwork is stored in this repository.
