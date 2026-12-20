# MMM-Studio

A theming and layout engine for MagicMirror². One full-screen poster layout made of named **slots**. You choose what goes in each slot: a built-in widget, or any other MagicMirror module. You restyle the whole mirror with presets, colours and fonts from a page on your phone.

- **Five presets** (Couture, Acid, Signal, Editorial, Electric), plus custom colours, 11 display fonts and 6 label fonts, weight, width, minutes style, corners, grid, night mode.
- **Portrait and landscape layouts.** `auto` follows the screen. The layout fills any screen size without bars.
- **Built-in widgets:** clock, spec line, greeting, sun & day, weather, agenda, now playing, services, ticker (brief + headlines), footer.
- **Draws other modules' data in its own style.** MMM-Studio fetches nothing itself: MagicMirror's weather, calendar and newsfeed modules, and any module that speaks its language, hand their data over.
- **Any MagicMirror module in a slot.** It is moved in, scaled to fit, and labelled like the widgets.
- **Phone settings page** with a live preview and a tap-and-drag slot editor.
- Fonts are served locally. Nothing is loaded from Google Fonts.

## Install

```sh
cd ~/MagicMirror/modules
git clone https://github.com/<you>/MMM-Studio
cd MMM-Studio && npm install --omit=dev   # also builds css/fonts.css
```

## Config

```js
{
	module: "MMM-Studio",
	position: "fullscreen_above",
	config: {
		title: "Mirror/OS — Vol.01",   // left of the spec line
		locale: "en-GB",
		lat: 0, lon: 0,                 // your own place, for sunrise and sunset (calculated, not fetched)
		settingsPin: "",                // ask for this PIN before the phone page saves

		// optional initial settings; once changed from the phone they are saved and win
		preset: "Couture",
		layout: "auto",                 // auto | portrait | landscape
		slots: { "cell-1": "module:MMM-SomeModule" }
	}
}
```

## Data

MMM-Studio only draws: it lays out, styles and edits. **Other modules fetch the data**, and MMM-Studio draws it in its own widgets. Like a TV and its channels: the modules make the programmes, MMM-Studio shows them.

Widgets draw a kind of data (a **shape**), not one particular service:

| Shape | Drawn by | Comes from, for example |
|---|---|---|
| weather | Weather, Ticker | MagicMirror's `weather` module (use `weatherProvider: "openmeteo"` with `type: "hourly"` for the bar chart) |
| events | Agenda | MagicMirror's `calendar` module |
| headlines | Ticker | MagicMirror's `newsfeed` module |
| media | Now playing | MMM-Homelab (Jellyfin) |
| services, host | Services | MMM-Homelab (Uptime Kuma, the server) |
| transfers, upcoming | (widgets to come) | MMM-Homelab (qBittorrent, Sonarr & Radarr) |

A module only fetching data doesn't need a `position`. The phone page lists under **09 — Modules** every module on the mirror: what it fetches, and whether it can be shown as itself (Original), redrawn in the theme (In theme) or drawn by MMM-Studio (Native). When a shape has more than one source, choose one in the slot's sheet ("Weather from …").

### For module authors: hand your data to MMM-Studio

Declare what you offer, and broadcast it whenever it changes:

```js
Module.register("MMM-Foo", {
	studioProvides: ["media"],
	// ...
	somethingChanged (data) {
		this.sendNotification("STUDIO_PROVIDE", { shape: "media", data: { count: 1, playing: { title, subtitle, position, runtime, paused, at: Date.now() } } });
	}
});
```

The shapes and their fields are listed at the top of `lib/shapes.js`. A module that doesn't do this can still be placed in a slot (as itself, or redrawn in the theme), but not drawn natively.

## Editing other modules from the phone page

With `allowConfigEdit: true` in MMM-Studio's config, **09 — Modules** gets a **Settings** button per module and **Add to mirror** for installed modules that aren't in `config.js` yet. MagicMirror's own modules get hand-made forms (weather place and service, calendar links, news feeds, clock options); every other module gets a form built from its own default settings.

Saving rewrites `config.js` and restarts MagicMirror; every open screen reloads once it is back. Before each write the old file is kept as `config.js.studio-<time>` (the last 10). The rewrite keeps `${VAR}` placeholders but not comments or formatting. A `config.js` that holds code (functions, regular expressions) is never rewritten.

MagicMirror must run under something that starts it again when it exits: a Docker restart policy (`unless-stopped`), pm2 or systemd. The option is off by default.

## Tiles

Between the spec line at the top and the footer, the screen is a grid: 6 columns × 16 rows in portrait, 18 × 8 in landscape. Everything on it is a **tile** on whole cells. Portrait and landscape each have their own tiles. The first layout is the Poster design: clock, greeting, mirror zone, sun & day, weather, agenda, three cells and the ticker band.

Each orientation has two ways to arrange it (**08 — Layout → Arrangement**), and switching keeps both:

- **Poster spots:** the design's fixed spots. You only choose what goes in each spot.
- **Custom:** free tiles. It starts from the spots as they are, or tap **Start from an empty screen**.

In Custom, on the phone page (**08 — Layout**):

- **tap** a tile to choose what's in it (a widget, a module, or empty), or to remove the tile;
- **hold and drag** a tile to move it; drop it on a filled tile of the same size to swap the two. Empty tiles and the mirror zone count as free space: they make room for a tile dropped or stretched over them;
- **pull its corner** to resize it;
- **tap an empty spot** to add a tile.

Widgets lay themselves out for their tile, like phone widgets: a tile is **tall**, a **strip**, **small**, **medium**, **large** or **wide**, and type and spacing follow its size. For example:

| Widget | Small | Medium / large | Wide or strip | Tall |
|---|---|---|---|---|
| Clock | time (+ short date) | the big poster clock, date, seconds | time with the date beside it | hours over minutes |
| Weather | temperature, condition | + hourly bars, or the coming days | the row, with bars or days beside it | stacked |
| Agenda | the next events | more rows as the tile grows | the next event | time above title |
| Now playing | title, progress | + what it is and who watches | one line | wraps |
| Services | up / total | + every service, down ones first | one line | — |
| Ticker | — | the headlines as a list | scrolls | the list |
| Greeting, sun & day | a line | a line / a list | a row | vertical |

When content still doesn't fit, it is scaled down as a last resort. Modules placed in a tile can't change their layout: they are scaled to fit (or draw themselves, if they support MMM-Studio). Settings: `mode: { portrait: "template" | "custom", landscape: ... }`; Poster spots keep their contents in `slots` (shared by both orientations), custom tiles in `tiles: { portrait: [{ id, x, y, w, h, content }], landscape: [...] }`.

### Placing other modules

Add the module to `config.js` as usual, with any `position`. Then pick it for a tile on the phone page (as `"module:<name>"`; the second instance of the same module is `"module:<name>:2"`, and so on). MMM-Studio moves the module's own element into the tile, and MagicMirror keeps updating it there. A module can fill only one tile.

**Show as.** Per tile, a module is shown **Original** (as its maker drew it, on MagicMirror's own font and colours, scaled to fit), **In theme** (redrawn in the theme, see below) or **Native**: drawn by MMM-Studio's own widget from the module's data, so it adapts to the tile's size. Native is possible for MagicMirror's weather (Weather widget), calendar (Agenda), newsfeed (Ticker) and clock (Clock), and is their default. The module keeps running unseen and feeds the widget. Choose it in the tile's sheet on the phone page (`showAs: { "<tile>": "original" | "theme" | "native" }`).

**Restyle.** By default a placed module is redrawn in the theme: display and label fonts, the theme's text colours, hairlines, no backgrounds or shadows. Icons, images and charts are left alone. MagicMirror's own clock, calendar, weather, newsfeed and compliments have hand-made skins on top of that. If a module looks wrong restyled, switch **Restyle in the theme** off for its slot on the phone page (`restyle: { "<slot>": false }`); it then keeps its own look. A module put in a custom tile starts about its own size (the mirror measures each module and tells the phone page). In theme, a text module flows across the tile: its type (MagicMirror's font-size variables) follows the tile's size, and what doesn't fit fades out at the bottom. A module with pictures, or one shown Original, is scaled to fill its tile: down when it is too big (text no further than 75%), up (to 3×) when there is room, centred across it.

**Module authors:** set `studioAware: true` on your module to draw for the slot instead of being scaled. You then get the notification `STUDIO_HOSTED` with `{ identifier, name, kind, layout }` when placed, and `STUDIO_RELEASED` when taken out. Draw with the theme's CSS variables (`--mm-ink`, `--mm-muted`, `--mm-line`, `--mm-accent`, `--mm-font-display`, `--mm-font-label`, …).

## Extras

- **Scroll by itself** (a tile's style): text that doesn't fit rolls slowly through, pauses at the end and starts again; a touch makes it wait.
- **Only when there's something to show** (a tile's style): now playing only while something plays, services only when one is down, the agenda only when something is on today. The tile keeps its room.
- **Night mode by itself** in a time window (`nightFrom` / `nightTo`, may pass midnight).
- **Lock editing on the mirror** (`editLock`): holding the screen or the settings button only says it is locked; unlock on the phone page.
- **Backup** on the phone page: save everything to a file, or load one (into the preview; Apply sends it).

## Pages

The layout above is the **main page**. Add more pages (for an evening screen, say), each with its own tiles in portrait and landscape:

- on the mirror, swipe sideways (or drag the mouse, or the arrow keys) to turn the page; dots in the footer row show where you are;
- a page can turn up by itself in a time window (`from` / `to`, e.g. 18:00–23:00, may pass midnight), and all pages can turn by themselves every so often (`pageRotate`, seconds);
- a page you turn to by hand stays two minutes before the schedule or the rotation move on;
- add, rename, schedule and remove pages in the editor's Layout tab, or on the phone page above the map.

Settings: `pages: [{ id, name, tiles: { portrait, landscape }, from, to }]`, `pageRotate`.

## Scrolling

Text that doesn't fit its tile scrolls: a text module shown In theme, and the lists of the agenda, the ticker, services and the coming days. Swipe it with a finger, drag it with the mouse, or use the wheel; a flick keeps it sliding for a moment. A soft fade shows there is more above or below. After 30 seconds without a touch it glides back to the top.

## Editing on the mirror

Change the layout on the mirror itself, with a mouse now (and a touchscreen later):

- **hold the screen** for a moment (like a phone's home screen), or click the **settings button** that shows top right while the mouse moves, or press **E**;
- every tile gets an outline and its own **settings button**: drag a tile to move it, drag its corner to resize it, and its button (or a click) opens its settings in the side panel: what's in it, Show as, remove;
- a tile's settings also have its own **style**: title on or off, divider lines on or off, dimmed, and its own accent colour (`tileStyle: { "<tile>": { label: false, rules: false, dim: true, accent: "#rrggbb" } }`);
- click an empty spot to add a tile; with no tile selected the panel has two tabs: **Layout** (Poster spots or Custom, start empty) and **Theme** (presets, colours, fonts, weight, width, clock size, minutes, corners, clock format, grid lines, night mode, reflection guide);
- changes show live; **Done** saves (asks for the PIN when there is one), **Cancel** or Esc drops them, Ctrl+Z undoes, Delete removes the selected tile.

Switch it off with `edit: false`.

## Phone settings page

Open `http://<mirror>:<port>/MMM-Studio/settings` on a phone on the same network. MagicMirror's `address` must not be `localhost`, and `ipWhitelist` must allow the phone. Changes show in the preview first; **Apply to mirror** saves them to `config/studio-settings.json` and updates every open screen.

To change what a slot shows, tap it on the layout map. To swap two slots, hold one and drag it onto the other.

The page uses a small JSON API, which you can also call yourself:

- `GET /MMM-Studio/api/settings`
- `POST /MMM-Studio/api/settings` with `{ "settings": { … }, "pin": "…" }`. Only the keys you send change.
- `GET /MMM-Studio/api/sources`: the shapes, which module offers which data, and every module on the mirror with what MMM-Studio can do with it.

## Credits

The theme logic in `theme/mirror-theme.js` comes from the design in `design/handoff/`. The fonts are from the Fontsource packages, all under the SIL Open Font License.
