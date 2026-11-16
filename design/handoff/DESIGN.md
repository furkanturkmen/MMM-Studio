# Poster mirror — design spec

The design was made on a design canvas. This file plus `theme/` and `reference/` are everything needed to rebuild it in a MagicMirror² module. Where this file and `reference/design-source/*.dc.html` disagree on a pixel value, the `.dc.html` source wins.

## 1. Principles

- **Black is glass.** On a two-way mirror every black pixel is invisible and only bright pixels show through. The background stays `#000000`. Any other background shows as a grey or tinted haze over the reflection.
- **Edges only.** Content sits at the top and bottom. The middle third stays empty for the viewer's face (the *reflection zone*).
- **One strong element.** A huge poster-style clock carries the layout. Everything else is small, structured and quiet.
- **Visible structure.** Hairline dividers, faint column grid, numbered section labels in a mono/label font ("01 — Weather").
- **Motion with a purpose only.** Blinking colon, music bars, scrolling brief ticker. Nothing else moves. Respect `prefers-reduced-motion`.

## 2. Screens

| Screen | Size (CSS px) | Source | Plain-HTML reference |
|---|---|---|---|
| Poster, portrait (main) | 1080 × 1920 | `design-source/Poster.dc.html` | `reference/poster-portrait.html` |
| Poster, landscape | 1920 × 1080 | `design-source/PosterLandscape.dc.html` | — build from source + `poster.css` vars |
| Phone settings page | 390 wide, scrolls | `design-source/Settings.dc.html` | — |
| Touch settings panel (on the mirror) | 1080 × 1920 overlay | `design-source/TouchSettings.dc.html` | — |

**Other resolutions:** the layout is drawn at 1080 × 1920. On a different screen, scale the root with `transform: scale(k)` where `k = min(innerWidth/1080, innerHeight/1920)` (see `fit()` in the reference page), or swap to landscape at 1920 × 1080.

## 3. Portrait layout (top → bottom, 64 px outer padding)

1. **Header spec line.** Label font, 16 px, uppercase. Left: "Mirror/OS — Vol.01" (ink). Middle: `WK {isoWeek} · Nº {dayOfYear}/365`. Right: `DD.MM.YY`. A 1 px `--mm-line` rule sits under it.
2. **Giant clock.** Starts 36 px below. Font-size `--mm-clock-size` (430 px × font fit × Clock size), line-height .78. Hours in ink. The colon is two accent squares sized in `em` that blink at 2 s. Minutes are outline, solid or italic in the accent color. In 12 h mode a small AM/PM label follows.
3. **Date line.** "Monday, 16 November" at 46 px/500. On the right, a seconds bar: "SEC", a 120 × 6 track, then the seconds number.
4. **Reflection zone** (`flex: 1`):
   - **Left edge:** the greeting set vertically (`writing-mode: vertical-rl`, rotated 180°), 66 px uppercase, outline-only in ink. It follows the time of day: Good morning (5–12), Good afternoon (12–17), Good evening (17–22), Good night (otherwise).
   - **Right edge:** a vertical label line, "↑ Sunrise 07:34 · {n}% of today · Sunset 16:13 ↓".
   - **Center:** empty. A dashed outline appears only when the reflection guide is on.
5. **Bottom block.** Dimmed to 38 % in night mode.
   - **Two columns** with a top rule and a divider between them:
     - **01 — Weather:** current temperature at 168 px, the condition, and H/L/Feels in the label font. Below that, a 12-hour bar chart of 7 bars, 34 px wide: the "now" bar in accent, rain hours hatched. Then a rain key line.
     - **02 — Agenda:** an accent pill "NEXT · in 17 min" with a live countdown, the next event title at 48 px, then its time and place. Under "TOMORROW ↓", rows of mono time + title with rules between them.
   - **Strip of 3 cells**, 176 px tall, divided by rules:
     - **03 — Transit:** a big accent number "03" plus MIN and the next departures.
     - **04 — Now playing:** title, a progress bar and 3 animated EQ bars.
     - **05 — Home:** indoor temperature and relative humidity.
   - **Ticker** (76 px, rules above and below): the brief and headlines scroll in uppercase at head weight, separated by an accent 8-point star. The content is duplicated so it loops seamlessly (38 s per loop).
   - **Footer** label line.

**Landscape** (1920 × 1080) uses the same parts in three columns:
- **Left (597 px):** the clock stacked as hours over minutes at base 340 px, with the colon squares and seconds beside it, and weather at the bottom.
- **Center:** the reflection zone, with the vertical greeting and the sun line.
- **Right (597 px):** agenda on top and the 3-cell strip at the bottom.
- **Across the full width at the bottom:** the ticker.

There are 5 grid lines at x = 363 / 661 / 960 / 1259 / 1557.

## 4. Theme tokens (CSS variables)

`mirror-theme.js → resolveTheme(settings, surface)` returns these, and `applyTheme(el, theme)` sets them on the root. `poster.css` only ever reads variables.

| Variable | Meaning |
|---|---|
| `--mm-bg` `--mm-ink` `--mm-muted` `--mm-line` `--mm-accent` | The five user colors |
| `--mm-accent-ink` | Black or white, whichever has more contrast on the accent (pill text) |
| `--mm-soft` / `--mm-bar` / `--mm-track` / `--mm-grid` | Ink at 72 / 85 / 14 / 7 % |
| `--mm-font-display` / `--mm-font-label` | Font stacks |
| `--mm-wdth` | Width axis (62–100), only used by fonts with a `wdth` axis |
| `--mm-clock-size` `--mm-clock-weight` `--mm-head-weight` `--mm-clock-track` | Clock sizing (auto-fit per font) and weights |
| `--mm-min-color` `--mm-min-stroke` `--mm-min-style` | Minutes: outline / solid / italic |
| `--mm-pill-radius` `--mm-dot-radius` `--mm-bar-radius` | Square vs round corners |
| `--mm-dim` | 1, or 0.38 in night mode |
| `--mm-zone-border` `--mm-zone-label` | Reflection guide (transparent when off) |

## 5. Presets

A preset sets all *style* keys at once. Touching any style key afterwards switches the preset to **Custom**. Display keys (clock size, grid, clock format, night, reflection guide) are never changed by a preset.

| Preset | Display font | Label font | Accent | Text | Weight | Width | Minutes | Corners |
|---|---|---|---|---|---|---|---|---|
| Acid | Bricolage Grotesque | Space Mono | `#cbff4d` | `#ffffff` | 800 | 85 | outline | square |
| Signal | Archivo | JetBrains Mono | `#ff5a1f` | `#f4f1ea` | 900 | 68 | solid | square |
| Editorial | Fraunces | IBM Plex Mono | `#e9a27c` | `#f0eee9` | 300 | 100 | solid | round |
| Electric | Unbounded | DM Mono | `#5b7cff` | `#ffffff` | 700 | 100 | solid | round |
| **Couture** (current choice) | Instrument Serif | Jost | `#d8c3a5` | `#f0eee9` | 400 | — | italic | square |

Full values, including muted and line colors, are in `theme/mirror-theme.js`.

## 6. Fonts

| Use | Fonts |
|---|---|
| Clock & headlines | Bricolage Grotesque\*, Archivo\*, Space Grotesk, Inter Tight, Syne, Unbounded, Fraunces, Anton†, Instrument Serif† (needs **italic**), Bodoni Moda, Playfair Display |
| Labels | Space Mono, JetBrains Mono, IBM Plex Mono, DM Mono, Geist Mono, Jost |

\* has a width axis, so the Width setting works. † single weight, so the Weight setting is disabled.

**Offline:** the Pi must not depend on Google Fonts at runtime. Bundle the font files inside the module, for example from the Fontsource npm packages or Google Fonts downloads. Load them with `@font-face`. For Bricolage and Archivo, make sure the width axis is included, and for Instrument Serif the italic. Every font is under the SIL Open Font License.

**Fit factors** (`FONTS[...].fit` in `mirror-theme.js`) keep the clock inside the width when you switch fonts. If a font you add overflows, lower its `fit`.

## 7. Settings model

One JSON object, persisted by node_helper (for example `settings.json` in the module folder). Defaults are in `settings/settings.default.json`.

```json
{ "preset": "Couture", "accent": "#d8c3a5", "background": "#000000", "text": "#f0eee9",
  "muted": "#8f8b84", "lines": "#2a2826", "displayFont": "Instrument Serif", "monoFont": "Jost",
  "weight": 400, "width": 100, "minutes": "italic", "corners": "square",
  "scale": 1, "grid": true, "clockFormat": "24h", "night": false, "showZone": false }
```

- `config.js` options are the **initial defaults**. The saved file wins once it exists.
- Always pass incoming settings through `MirrorTheme.sanitize()` before saving.
- Use `MirrorTheme.applyChange(settings, key, value)` in every editor, so the preset → Custom rule behaves the same everywhere.
- After a save, node_helper broadcasts the new settings to the mirror front end, the touch panel and any open phone pages, so all of them show the same thing.

## 8. Phone settings page (`Settings.dc.html`)

A dark, scrolling page served by the module on the LAN, e.g. `http://<pi>:8080/<module-path>/settings`.

- **Header:** "Mirror style" and a connection pill.
- **Live mini preview** of the mirror (204 px tall), using the same theme variables.
- **Sections:**
  1. Preset cards in a 2-column grid, each card drawn in its own colors and font.
  2. Colors: five rows, each with a swatch, name, hex and a native `<input type=color>` laid over the row.
  3. Clock & headline font: 2-column tiles, each showing "21:13" in that font.
  4. Label font: chips.
  5. Type: Weight, Width and Clock size sliders. Weight and Width are disabled with an explanation when the font doesn't support them.
  6. Style: segmented controls for Minutes (Outline / Solid / Italic), Corners, and Clock format.
  7. Display: switches for Grid lines, Night mode and Reflection guide.
- **Footer:** a status line ("Unsaved changes — not on the mirror yet" or "Live on mirror · applied HH:MM") with **Reset** and **Apply to mirror**.
- **Behavior:** changes stay local to the phone until Apply. Apply POSTs the settings; the server sanitizes, saves and broadcasts them.

## 9. Touch panel on the mirror (`TouchSettings.dc.html`)

For touchscreen mirrors. Opened by a discreet **Customise** button in the bottom-right, or by a long-press of about 1.5 s on the clock.

- **Live mirror on top:** header, clock and date stay visible and restyle instantly, so the mirror itself is the preview.
- **Bottom sheet:** `#111` background, 48 px top radius, a drag handle, the title "Customise" and the current preset name.
- **Five tabs** (80 px tall), with no scrolling inside any tab:
  - **Preset:** 2 × 3 cards, each 256 px tall.
  - **Colors:** first choose a slot (Accent, Text, Muted, Lines, Background). Then tap a 128 px swatch from `PALETTES[slot]`; the selected one shows a white ring and a check. A hint line explains each slot. The background swatches are black shades only.
  - **Fonts:** a 4-column grid of 148 px tiles and label-font chips (80 px).
  - **Style:** −/+ steppers with 96 px round buttons for Weight (±100), Width (±4) and Clock size (±5 %), plus segmented Minutes and Corners.
  - **Display:** large switches (120 × 68) and the clock format.
- **Footer:** **Cancel** restores the snapshot taken when the panel opened; **Done** saves and closes, with a short "Style saved · HH:MM" note.
- **Touch rules:** every target is at least 80 px. No hover-only states. Close automatically after about 60 s idle and discard the changes, the same as Cancel.

## 10. Data

All copy in the design is sample data: "Call back Alex", Line 7, Evening Mix, 6°, and so on. Replace it with the module's real sources. Text in `[square brackets]` is a placeholder for a feed. The countdown, greeting, week, day-of-year and the "% of today" figure are computed live.

## 11. Accessibility & contrast

- Muted text is at least 4.5 : 1 on black. Lighter greys read better through glass.
- Pill text uses `--mm-accent-ink`, which picks black or white for contrast.
- Real `<button>` elements and `role="switch"` / `aria-pressed` are used in both settings UIs.
- `prefers-reduced-motion` stops the blink, EQ bars and ticker.
