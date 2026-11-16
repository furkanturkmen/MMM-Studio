# Design source files (`.dc.html`)

These are the original screens from the design canvas. They are **reference**, not runnable pages: they need the canvas runtime. Read them for exact markup, sizes and behavior.

How to read them:

- **Markup** sits inside `<x-dc>…</x-dc>`. Inline `style="…"` holds the exact values.
- **Placeholders** `{{name}}` are filled from the object returned by `renderVals()` in the `<script type="text/x-dc">` block at the bottom.
- **`<sc-for list="{{items}}" as="item">`** repeats its content for each item, and **`<sc-if value="{{flag}}">`** shows its content only when the flag is true.
- **`onClick="{{handler}}"`** binds a handler from `renderVals()`, and `this.setState(...)` updates the screen (React-style).
- **The `data-props` attribute** on the script tag lists the canvas "Tweaks" with their current defaults. In `Poster.dc.html` the selected preset is **Couture**.

Files:

- `Poster.dc.html`: the main portrait screen (1080 × 1920).
- `PosterLandscape.dc.html`: the landscape screen (1920 × 1080).
- `Settings.dc.html`: the phone settings page (390 wide). Interactive.
- `TouchSettings.dc.html`: the on-mirror touch panel (1080 × 1920). Interactive.

The theme logic in these files (presets, font fit, colors) is the same as `theme/mirror-theme.js`. In the module, use that shared file instead of copying the logic.
