# Tech tile art

Original artwork for the scale42 tech tree. Every component and every hull has its own 64×64 tile, plus a 128×128 companion. The pictures were drawn for this project by `art/generate_icons.py`. They are not copied from, traced from, or derived from Stars! or craig-stars sprite sheets.

Each item's `image` field already points at the 64×64 file (`images/components/<id>.png` or `images/hulls/<id>.png`). `manifest.json` maps every id to both sizes.

## Regenerate

From the repository root, with Pillow installed (these tiles were produced with Pillow 13):

```bash
pip install pillow
python3 tech-tree/scale42/art/generate_icons.py
```

The script reads `components/` and `hulls/`, rewrites the PNGs, `manifest.json`, and `contact-sheet.png`, and stops if any item is missing a tile or if two tiles come out identical.
