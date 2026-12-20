# MMM-Studio: plan

Module and repo name: `MMM-Studio`.

A theming and layout engine for MagicMirror², built on the Poster design in `design/handoff/`. A **theme** has two swappable layers:

| Layer | Controls |
|---|---|
| **Tokens** | Colours, fonts, weights, width axis, corners, minutes style, grid, night: everything `mirror-theme.js` already handles |
| **Layout** | Named slots per orientation, each filled with a widget |

The handoff's five presets (Acid, Signal, Editorial, Electric, Couture) are the token presets. The handoff's portrait and landscape screens become the first two layouts.

## Decisions (agreed)

- **Styles: Poster and Nursery** (changed 2026-11-21 at the user's request; before that Poster was the only one). Poster is the handoff's. Nursery is the look of the user's "Baby X" e-ink display (InkyBoard), see "Nursery style" below. No Glass or other styles unless asked.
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
- **Data first, and MMM-Studio fetches nothing** (decided 2026-11-18, replacing the built-in sources of the first attempt). MMM-Studio only draws: layout, styling, editing. Other modules fetch, MMM-Studio draws their data. Every piece of data has a **shape** (`lib/shapes.js`); a widget draws a shape, so it works with any module that offers it.
  - MagicMirror's own weather, calendar and newsfeed are read through **translators** (their broadcasts `WEATHER_UPDATED`, `CALENDAR_EVENTS`, `NEWS_FEED`).
  - Other modules speak MMM-Studio's language: `studioProvides: [shapes]` and `sendNotification("STUDIO_PROVIDE", { shape, data })`. MMM-Homelab does this for services, host, media, transfers, upcoming. A data-only module needs no position.
  - Homelab services (Jellyfin, qBittorrent, Sonarr/Radarr, Uptime Kuma) belong in modules, never in MMM-Studio.
- **Third-party modules: "Show as" per tile.** *Original* (as the module draws it, scaled), *In theme* (restyle layer), or *Native* (drawn by MMM-Studio from the module's data, possible when there is a translator or the module provides data). `studioAware` stays as an option for module authors.

Build order:

1. **Data layer** (sources, shapes, reading MagicMirror modules' data). **Done**, see below.
2. Snap grid and tile model; existing settings migrated. **Done**, see below.
3. Size classes for every widget. **Done**, see below.
4. Edit mode on the mirror: move, resize, add, remove. **Done**, see below.
5. Per-tile style and the theme panel on screen. **Done**, see below.
6. Pages. **Done**, see below.
7. Extras. **Done** (a first set), see below.

### Step 1 — data layer: done

- `lib/shapes.js`: the shapes and their fields; translators for MagicMirror's weather, calendar and newsfeed; the `STUDIO_PROVIDE` contract; source ids `mm:calendar`, `mm:mmm-homelab.media`.
- node_helper lists which module offers what (translators for modules in `config.js`, plus `studioProvides` read from each module's file): `GET /MMM-Studio/api/sources`, socket `STUDIO_SOURCES`. A module that provides without declaring is added when its data arrives.
- Widgets declare the shapes they draw (`needs`); `settings.bind` picks the source per slot and shape, else the first one.
- New **agenda** widget (events, half column). Weather draws without the chart when the module has no hourly data.
- Phone page **09 — Data** lists the modules and what they offer; the slot sheet shows "… from" when a shape has several sources.
- MMM-Homelab hands over services, host, media, transfers and upcoming (never its demo data).
- A first attempt built fetching into MMM-Studio (sources/ for Open-Meteo, iCal, RSS, Uptime Kuma, Jellyfin, …); removed the same day at the user's request.
- Tested on :8092: weather and agenda from MagicMirror's modules, now playing and services from MMM-Homelab, no console errors.

### Modules page and editing modules (2026-11-18)

- **09 — Modules** on the phone page: every module on the mirror (MagicMirror's own and installed), what data it offers and how (read by a translator, or handed over), how it can be shown (Original, In theme, Native with which widgets), and where it is now.
- With `allowConfigEdit: true`: a Settings form per `config.js` entry (position, title, hand-made fields for weather, calendar, newsfeed, clock, compliments; "All settings" built from the module's defaults, read by running its file in a sandbox), Add to mirror, Remove (two taps). `lib/config-file.js` evaluates config.js without filling in `${VARS}`, refuses files with code, writes plain data, keeps 10 backups, never lets MMM-Studio be removed. Then the server exits and the restart policy starts it again; screens reload when it answers.
- On :8092 only for now (allowConfigEdit set there, restart policy set to unless-stopped). Tested: add helloworld → restart → present; remove → restart → gone.

### Step 2 — snap grid: done (2026-11-18)

- `lib/studio-core.js`: `LAYOUTS.<name>.cols/rows/area/tiles` (portrait 6 × 16, landscape 18 × 8), `settings.tiles.<layout>` = `[{ id, x, y, w, h, content }]`, sanitised (whole cells, inside the grid, no overlaps, unique ids, max 40). Without saved tiles a layout is built from the Poster design plus the old `slots` setting, keeping the old slot ids as tile ids, so `bind` and `restyle` (now keyed by tile id) carry over. `tileKind` derives the kind from the tile's size; `drawKind` picks the widget's version (else its own, scaled). New widget `zone` (the mirror zone, a tile like any other).
- Mirror: spec line and footer stay fixed; tiles in a CSS grid with Poster hairlines; a widget whose content is bigger than its tile is scaled down (ticker, agenda and modules size themselves). Section numbers in reading order; the frame (hero, edges, band) has none.
- Phone page 08: the tile map: tap = picker (widgets for this size first, others "scaled down to fit"; remove tile), hold-drag = move (drop on a same-size tile = swap), corner = resize, empty spot = add. Landscape map scrolls sideways; on Auto a toggle picks which layout to edit. The server merges `tiles` per layout on save.
- Tested on :8092 with simulated touch: swap, resize, add + fill a tile, apply → mirror shows it; then the user's settings restored.
- Empty tiles and the mirror zone are free space: moving or stretching a tile over them removes them.
- Two arrangements per orientation (user's request): **Poster spots** (`mode.<layout> = "template"`: the design's fixed spots, contents in `slots`, no dragging) and **Custom** (`"custom"`: free tiles in `tiles.<layout>`; first switch copies the spots; "Start from an empty screen"). Both kept when switching. `placeContent()` writes a tile's content in whichever mode. Old saved tiles without a mode count as custom.

### Step 3 — size classes: done (2026-11-18)

- `StudioWidgets.sizeClass(w, h)`: tall, strip, s, m, l, wide, from the tile's content box. The mirror measures every tile with a ResizeObserver, sets `data-size` on it and calls the widget's `onResize(size)`; `ctx.size()` gives `{ size, w, h }`.
- `css/sizes.css`: tiles are size containers. Per class each widget shows more or less; type and spacing are in `--u` (one pixel of the widget's design, set per class so the design fits the tile) or, for the clock, ems of a font size taken from the tile (`cqw`/`cqh`, times the Clock size setting via `--mms-scale`). Labels stay ≥ 11px.
- Clock: row / stack (by the tile's proportions) / strip. Weather: column (bars, or the coming days when there is no hourly data) / row for wide and strip tiles (days beside it). Agenda: rows by width, more rows when taller. Now playing: + subtitle and viewer in bigger tiles. Services: + the list of services. Ticker: scrolls in a strip, a list elsewhere. Greeting and sun: vertical in tall tiles, a line or row otherwise.
- The spec line and footer are not size containers (that collapsed them).
- Scaling a widget down stays as a last resort only. Checked with test layouts of every widget at several sizes, portrait and landscape.

### Step 4 — editing on the mirror: done (2026-11-18)

- `lib/editor.js` + `css/editor.css`. Into edit mode: hold the screen 0.6 s (pointer events, so finger or mouse), the settings button top right (shows on mouse move), or E. User's idea: like a phone home screen, every tile gets its own settings button.
- Overlay inside the grid (design pixels, scaled with the canvas): outlines, the tile's name and size, a settings button, a resize corner, empty spots to add. Same rules as the phone map (snap, filled tiles block, empty tiles and the mirror zone make room, swap on same size, a module starts at its own size).
- Toolbar (Undo, Cancel, PIN when set, Done) and side panel (layout: Poster spots / Custom / start empty; tile: Show as, what's in it, remove) outside the canvas. A draft is shown live; Done sends STUDIO_SAVE { settings, pin } (PIN checked server side); settings arriving meanwhile are kept for Cancel.
- Tested with mouse events: hold, settings button, move, resize, add + fill, undo, done → saved exactly; user's settings restored.

### Fixes before step 5 (2026-11-18)

- Outlined minutes and the greeting: the stroke sits behind a fill in the background colour (`paint-order: stroke fill`, twice as wide), so the overlap lines of variable fonts no longer show inside the letters.
- The one unexpected restart of the test container was a `docker restart` from a deploy (SIGTERM in the log), not a crash.
- While editing, the mirror makes room for the toolbar and panel (`fit()` uses the stage's size) and MagicMirror's own regions are hidden.

### Step 5 — tile style and the theme on the mirror: done (2026-11-18)

- `settings.tileStyle.<tile>`: `label: false`, `rules: false`, `dim: true`, `accent: "#rrggbb"`; applied on the tile (classes, and `--mm-accent` / `--mm-accent-ink` / `--mm-min-color` overridden on it).
- Editor panel: tabs Layout / Theme without a tile; Theme has presets, colours, fonts, weight, width, clock size, minutes, corners, clock format, grid, night, reflection guide (MirrorTheme's lists and locks). A tile's settings get a Style section. Sliders and colour pickers update live and make one Undo step when let go.
- Tested: preset, a custom accent (preset becomes Custom), a tile's title off + dimmed + own accent, undo, Done → saved exactly; user's settings restored.
- Not yet on the phone page: per-tile style (the theme is there already).

### Step 6 — pages: done (2026-11-18)

- `settings.pages` (max 8, always custom tiles) and `pageRotate`; core: `pageOf`, `pageIds`, `scheduledPage` (windows may pass midnight), `tilesChange` (main page → `tiles`, others → `pages`), `allTiles` (new tile ids unique across pages), `placeContent` / `resolveTiles` / `modeOf` take a page.
- Mirror: `pageId` on screen; swipe or drag sideways (120 px, mostly horizontal), arrow keys; dots in the footer row; a short fade. Rotation and the schedule run in the clock; the schedule acts only when its page changes; a page chosen by hand stays 2 minutes.
- Editor (Layout tab) and phone page (above the map): choose the page to edit, add, rename, time window, remove (twice), rotation. The Arrangement choice is for the main page only.
- Also: per-tile style on the phone page; "Lines" renamed "Divider lines".
- Tested: add + name + fill a page in the editor, Done → saved; swipe and arrow keys turn pages; on the phone a new page, its name, times and a tile.

### Step 7 — extras: done (2026-11-18)

Built (the user left the choice to me): scroll by itself (`tileStyle.autoscroll`, about 16 px/s, 4 s pause at the end, waits 30 s after a touch), only when there is something (`tileStyle.showWhen`; widgets give `isEmpty()`: now playing, services, agenda; also for modules shown Native), night mode in a window (`nightFrom` / `nightTo`, `nightNow()`), edit lock (`editLock`, set on the phone only), backup (save / load a file on the phone page). Not built: stacks (pages cover much of it) and alerts (they would lean on the user's own modules, which are on hold).
- Bug found in testing: night mode switching on by itself redrew, and the redraw checked night mode again before remembering it: endless recursion. The state is now kept before redrawing.
- Tested on the mirror: autoscroll moves, services and now playing hide when empty, night window dims, the lock refuses editing with a message; the phone page shows the new controls.

### Nursery style and the baby widgets (2026-11-21)

- `settings.style`: `poster` | `nursery`. Each style has its own presets; a preset brings its style, switching style picks that style's first preset (custom colours stay). Old settings get the style of their preset. Chosen under "Look" above the presets (phone page and the editor's Theme tab).
- Nursery presets Blush, Sage, Oat: InkyBoard's palettes on black (paper colour as text, ornament colour as accent). Fonts added: Cormorant Garamond, Quicksand, Manrope (display), Nunito, Manrope, Quicksand (labels). Rische (InkyBoard's font) is a demo licence, so it isn't used. The extra presets and fonts are added to mirror-theme.js's tables from studio-core.js; the file itself is unchanged.
- `css/nursery.css`: no hairlines, captions centred between two dashes in spaced capitals, no section numbers, lining figures, round bars, outlined text filled.
- New shape `baby` and widgets **Baby** (`babystats`) and **Baby photo** (`babyphoto`, several photos in turn with a crossfade, 2026-11-21), `css/baby.css`, size classes as the others. Data from the user's module **MMM-BabyMirror** (`~/projects/MMM-BabyMirror`, asked for by the user): phone page `/MMM-BabyMirror`, details in `config/baby-mirror.json`, photo in `config/baby-mirror/`. Native widget for that module: Baby.
- More baby widgets (2026-11-21, from the user's content mock-up): **Baby growth** (`babygrowth`, latest + change), **Baby development** (`babymilestones`), **Baby day plan** (`babyschedule`, done/now/later, by the browser's clock), **Baby next** (`babynext`, next feeding and sleep), **Baby tips** (`babytips`, this week's). `widgets/babycommon.js` (icons, day-plan state) and `widgets/babyplan.js`. All entered on MMM-BabyMirror's phone page.
- Pickers group widgets by module: a widget's `group` (module name), and that module's own entry joins the group (`StudioCore.groupPicks`), on the phone page and on the mirror.
- The Nursery look now uses InkyBoard's own paper palettes and Rische (from `fonts-local/`, not in git), no spec line, the date centred in the footer.
- Tested on :8092, portrait and landscape, Nursery (Blush) and Poster: every size of both widgets, live update after a save on the phone page, phone pages at 390 px. User's settings restored, demo baby data removed.

## Settled

- **Orientation:** the mirror is portrait; `auto` follows the screen, so landscape screens (desktop browsers) get the landscape layout.
- **No touchscreen yet.** Still build the touch panel, but the `touch` option defaults to `false`. The phone page is the main way to change settings.
- **Weather:** the place set in config.js, from Open-Meteo (no API key).

## Open questions

- Which calendar the user wants on the agenda (a calendar link in MagicMirror's calendar module).
- Widgets for downloads (transfers) and coming soon (upcoming).
- Which extras of v2 step 7 to build.
- What fills the transit slot: a stop (OVapi), or another widget.
- Whether the engine should switch the user's `config.js` over once it works. Ask first; never edit `config.js` without asking.
