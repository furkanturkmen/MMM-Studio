# Mirror handoff

This folder hands over the Poster mirror design, to be built into a MagicMirror² module.

## Look at the design

From inside this folder, start a local server:

```
python3 -m http.server 8000
```

Then open http://localhost:8000/reference/poster-portrait.html. Use the box in the corner to switch presets. To start with a different one, add `?preset=Acid` (or Signal, Editorial, Electric, Couture) to the address.

## What's inside

| File | What it is |
|---|---|
| `TASK.md` | What to build, the rules, and when it's done |
| `DESIGN.md` | The full design spec: layout, presets, fonts, settings, both settings screens |
| `theme/mirror-theme.js` | Presets and theme logic, shared by the mirror, the phone page and the touch panel |
| `theme/poster.css` | The Poster layout, styled only through CSS variables |
| `reference/poster-portrait.html` | Working plain-HTML version of the main screen |
| `reference/design-source/` | Original design files for all four screens |
| `settings/settings.default.json` | Default settings (Couture) |
