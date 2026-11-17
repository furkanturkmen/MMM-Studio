# MMM-Studio: plan

Module and repo name: `MMM-Studio`.

A theming and layout engine for MagicMirror², built on the Poster design in `design/handoff/`. A **theme** has two swappable layers:

| Layer | Controls |
|---|---|
| **Tokens** | Colours, fonts, weights, width axis, corners, minutes style, grid, night: everything `mirror-theme.js` already handles |
| **Layout** | Named slots per orientation, each filled with a widget |

The handoff's five presets (Acid, Signal, Editorial, Electric, Couture) are the token presets. The handoff's portrait and landscape screens become the first two layouts.

## Decisions (agreed)

- **Scope comes from the handoff only.** Poster is the one visual style. No Glass or other styles.
- **Layout model: slot layouts (phases 1–4), moving to a snap grid (v2).** Each layout defines named slots; the user chooses which widget fills each. v2 replaces the fixed slots with tiles on a snap grid that can be moved and resized on the mirror itself (see "v2" below).
- **The engine places its own widgets and any MagicMirror module.** An existing or third-party module goes into a slot when its `.module` wrapper is moved into the engine's grid. It is restyled through MagicMirror's own CSS variables (`--color-text`, `--font-primary`, …) mapped onto the `--mm-*` tokens.
- **Settings UIs: both,** as in the handoff: the phone page (`Settings.dc.html`) and the touch panel (`TouchSettings.dc.html`), plus a **Layout** tab (slot → widget). They stay in sync through node_helper.
- **This repo holds only the engine and its built-in widgets.** Modules tied to one person's services stay separate repos. The engine places them like any other module.
- **User settings never go in the repo.** They are saved to `mirror-settings.json` in MagicMirror's `config/` folder.
- **Fonts are bundled locally** through Fontsource npm packages. No Google Fonts at runtime.

## How it builds on the handoff

`design/handoff/` describes one fixed screen. Here that screen becomes the default layout of the engine. All of its rules still apply.

- `theme/mirror-theme.js` is the **token layer**. Keep its presets, `sanitize()`, `applyChange()` and `resolveTheme()`. Extend it with a `layout` key and slot assignments rather than forking it.
- `theme/poster.css` is split into **layout CSS** (slot positions per layout) and **widget CSS** (how each widget looks), both driven only by `--mm-*` variables.
- `reference/design-source/*.dc.html` are the source for the portrait and landscape layouts, the phone settings page and the touch panel.

## Build order

1. **Engine core.** Fullscreen slot renderer, token application, settings persistence in node_helper (load, `sanitize`, save, broadcast), local fonts. The portrait layout comes first, built with the clock widget.
2. **Built-in widgets** from the handoff: clock (+ date, seconds, greeting, sun line), weather, agenda, transit, now playing, home, ticker. Each one is a standalone widget that can sit in any slot.
3. **Hosting MagicMirror modules in slots** (move the wrapper, theme it).
4. **Phone settings page:** Preset, Colors, Fonts, Type, Style, Display, Layout. PIN option.
5. **Touch panel**, the same tabs at touch size. Opens from a Customise button or a long-press on the clock; Cancel/Done; closes after 60 s idle.
6. Check every preset in every layout for text overflowing; check `prefers-reduced-motion`.

## Progress

- **Phase 1 (engine core): done.** `lib/studio-core.js` (layouts, slots, widget catalog, sanitize, sun times), `MMM-Studio.js` (fullscreen slot renderer, scaling, theme application), `node_helper.js` (settings in `config/studio-settings.json`, broadcast, `GET`/`POST /MMM-Studio/api/settings` with optional PIN), local fonts (`scripts/build-fonts.js` → `css/fonts.css`, 17 families). Widgets: header, clock, greeting, sun, footer. Checked in Couture, Acid, Signal and Electric.
- **Responsive:** `layout: "auto"` (default) picks portrait or landscape by screen shape. The design size is the minimum: the layout is scaled so it fits both ways, then stretched to the screen's proportions. The reflection zone and columns take the extra room, so there are no bars and no overflow. Grid lines are percentages. Landscape (from `PosterLandscape.dc.html`) uses the same slot ids as portrait, so slot choices carry over. Checked at 1910×913, 2560×1080, 1280×800, 1080×1920 and 820×1180.
- **Phase 2 (widgets), mostly done.** Providers run in node_helper only while a widget needs them, are shared between screens, and keep the last good data when a fetch fails (`providers/`: weather = Open-Meteo, jellyfin = env `JELLYFIN_URL`/`JELLYFIN_API_KEY`, uptime = Uptime Kuma status page, news = RSS). Widgets: weather (half; compact in landscape), nowplaying (cell), uptime "Services" (cell, takes the design's Home cell), ticker (band: rain brief, services down, headlines). Section numbers follow filled slots.
- **Phase 4 (phone page): done.** `/MMM-Studio/settings` (`public/settings.*`) after `Settings.dc.html`: live preview on the mirror's own tokens, sections 01–07 from the design, plus **08 — Layout** (Auto/Portrait/Landscape, a slot map, a widget picker per slot showing only widgets that fit). Changes stay on the phone until Apply; partial POST; optional PIN (kept for the session); follows changes made elsewhere while there are no unsaved edits. Tested end to end: preset + slot swap → Apply → mirror updates.
- **Slot editor on the phone page:** the layout map is the editor. Tap a slot → a sheet with the widgets (and modules) that fit; hold and drag to swap. Touch and mouse, tested with simulated touch.
- **Phase 3 (modules in slots): done.** `"module:<name>"` in a slot moves that module's own element into the slot (MagicMirror keeps updating it). It is scaled down to fit (columns have a height ceiling), labelled with the section number, and themed through MagicMirror's own CSS variables. It goes back when the slot changes. Modules fit columns, cells and the band. The API's catalog lists the placeable modules from `config.js`, so the phone page offers them. Tested with MMM-ProClubs (column) and the default clock (cell), portrait and landscape.
- **Studio-aware modules:** a module that sets `studioAware: true` is not scaled. It gets `STUDIO_HOSTED { identifier, name, kind, layout }` (and `STUDIO_RELEASED`), fills the slot, and draws itself in the theme. MMM-Homelab and MMM-ProClubs do this ("Poster mode", three densities by slot height: s < 190 px ≤ m < 340 px ≤ l). A module can only fill one slot; a second assignment stays empty. A layout forced against the screen's orientation is letterboxed again instead of stretched.
- **Restyle layer + skins: done.** `css/restyle.css` redraws any placed module in the theme (fonts, three text tones, hairlines, flat; icon fonts and media untouched); `css/skins.css` tunes MagicMirror's clock, calendar, weather (current + forecast; three days in a cell), newsfeed and compliments, sized per slot kind. Per-slot `restyle` setting (default on), switch at the top of the slot sheet (hidden for studioAware modules, detected server-side). Restyled modules take the slot's width; when too tall they are scaled and widened by the same factor. Every instance of a module is placeable (`module:<name>:2`). The sheet shows where a module is now; picking it moves it (the old slot is emptied). Tested on a separate instance (:8092) with all five default modules, Couture portrait and Acid landscape, restyle on and off.
- Providers retry a failed fetch after a minute instead of waiting a full interval.
- Still open in phase 2: transit (no stop chosen); its slot stays empty. The agenda exists since v2 step 1.
- Known: `-webkit-text-stroke` shows overlapping contours of variable fonts (outlined minutes in Acid, the greeting in Electric). Same in the design; fix later (for example a static instance of the font for outlined text).

## v2: data first, then tiles and editing on the mirror (agreed 2026-11-18)

The user wants to edit on the mirror itself, not only on the phone: resize tiles (a tile shows more when bigger), place any module anywhere, plus per-tile style, an on-screen theme panel, add/remove tiles, and pages. Decisions:

- **Input:** mouse now (any browser showing the mirror), the same code works by touch later. The phone page stays.
- **Layout:** a snap grid (like phone home-screen widgets): tiles snap to cells and resize by whole cells.
- **Sizes:** size classes (small / medium / large / wide), like iOS widgets: a smaller tile shows less, not smaller text.
- **Data first.** Size classes only work for tiles we draw, so the mirror fetches the data itself and draws it. Every source delivers one **shape** (`lib/shapes.js`); a widget draws a shape, so it works with any source of it.
- **Third-party modules: "Show as" per tile.** *Original* (as the module draws it, scaled), *In theme* (restyle layer), or *Native* (drawn by the mirror from the module's data: read from its broadcasts, or fetched by our own source). Native is offered only where possible. `studioAware` stays as an option for other module authors; MMM-Homelab and MMM-ProClubs move to sources + native widgets over time.

Build order:

1. **Data layer** (sources, shapes, reading MagicMirror modules' data). **Done**, see below.
2. Snap grid and tile model; existing settings migrated.
3. Size classes for every widget.
4. Edit mode on the mirror: move, resize, add, remove.
5. Per-tile style and the theme panel on screen.
6. Pages.
7. Extras the user picks from: stacks, conditional tiles, alerts, schedules, edit lock, undo, export/import.

### Step 1 — data layer: done

- `sources/`: one file per source type: `open-meteo` (weather, now + 12 h + 7 days), `ics` (calendar link, repeats expanded with node-ical), `rss`, `uptime-kuma`, `host` (this server), `jellyfin`, `qbittorrent`, `arr` (Sonarr + Radarr), `json` (one number from any JSON address, with history). Each declares its shape, interval and fields.
- `lib/source-store.js`: the configured sources in `config/studio-sources.json` (mode 600). Until that file exists, a starting set comes from `config.js` and the environment. Secret fields leave the server only as `__saved__`; sending that back keeps the stored value. A field may be `env:NAME`; defaults for keys are env references, so `.env` keeps working. Sources poll only while a screen uses them, keep the last good data on errors and retry after a minute.
- MagicMirror's own **calendar, newsfeed and weather** are read from their broadcasts (`CALENDAR_EVENTS`, `NEWS_FEED`, `WEATHER_UPDATED`) as `mm:<module>` sources, in the browser.
- Widgets declare the shapes they draw (`needs`); `settings.bind` picks the source per slot and shape, else the first source of that shape.
- New **agenda** widget (events, half column): by day, all-day and timed, drops rows that don't fit.
- Phone page **09 — Data**: list with status, add (pick a type, fill in, **Test**, Add), edit, delete (tap twice). Saved straight away. The slot sheet shows "… from" when a shape has several sources.
- API: `GET /api/sources`, `POST /api/sources` (whole list, PIN), `POST /api/sources/test`.
- Tested on :8092: every type fetches real data (Jellyfin playing, Sonarr/Radarr, Uptime Kuma, NOS, Google holiday calendar), the agenda draws the holidays from MagicMirror's calendar module, secret round trip, phone add/test flow, no console errors.

## Settled

- **Orientation:** the mirror is portrait; `auto` follows the screen, so landscape screens (desktop browsers) get the landscape layout.
- **No touchscreen yet.** Still build the touch panel, but the `touch` option defaults to `false`. The phone page is the main way to change settings.
- **Weather: Amsterdam** (52.3676, 4.9041), from Open-Meteo (no API key).

## Open questions

- Which calendar the user wants on the agenda (a calendar link added under 09 — Data), or MagicMirror's calendar module.
- Which extras of v2 step 7 to build.
- What fills the transit slot: a stop (OVapi), or another widget.
- Whether the engine should switch the user's `config.js` over once it works. Ask first; never edit `config.js` without asking.
