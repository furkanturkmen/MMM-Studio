# MMM-Studio

A theming and layout engine for MagicMirror². One full-screen poster layout made of named **slots**. You choose what goes in each slot: a built-in widget, or any other MagicMirror module. You restyle the whole mirror with presets, colours and fonts from a page on your phone.

- **Five presets** (Couture, Acid, Signal, Editorial, Electric), plus custom colours, 11 display fonts and 6 label fonts, weight, width, minutes style, corners, grid, night mode.
- **Portrait and landscape layouts.** `auto` follows the screen. The layout fills any screen size without bars.
- **Built-in widgets:** clock, spec line, greeting, sun & day, weather, agenda, now playing, services, ticker (brief + headlines), footer.
- **Its own data sources:** weather, calendar links, news feeds, Uptime Kuma, Jellyfin, qBittorrent, Sonarr/Radarr, this server, or a number from any JSON address. MagicMirror's own calendar, newsfeed and weather modules can feed the widgets too.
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
		lat: 52.3676, lon: 4.9041,      // sunrise/sunset, and the first weather source
		settingsPin: "",                // ask for this PIN before the phone page saves

		// optional: the first data sources (after that, manage them on the phone page)
		feeds: ["https://feeds.nos.nl/nosnieuwsalgemeen"],
		uptime: { url: "http://uptime-kuma:3001", slug: "homelab", exclude: [] },

		// optional initial settings; once changed from the phone they are saved and win
		preset: "Couture",
		layout: "auto",                 // auto | portrait | landscape
		slots: { "cell-1": "module:MMM-SomeModule" }
	}
}
```

Secrets never go in `config.js`, because MagicMirror sends it to the browser. Either enter them on the phone page (they are kept on the server only), or set environment variables for the MagicMirror process. The sources read these by default:

| Variable | For |
|---|---|
| `JELLYFIN_URL`, `JELLYFIN_API_KEY` | Jellyfin (now playing) |
| `QBIT_URL`, `QBIT_USER`, `QBIT_PASSWORD` | qBittorrent (downloads) |
| `SONARR_URL`, `SONARR_API_KEY`, `RADARR_URL`, `RADARR_API_KEY` | Sonarr & Radarr (coming soon) |

## Data

Widgets draw a kind of data (a **shape**: weather, calendar, headlines, services, server, now playing, downloads, coming soon, number), not one particular service. Any source of that shape can feed them.

| Source | Shape |
|---|---|
| Weather (Open-Meteo, free, no account) | weather |
| Calendar link (iCal: Google, iCloud, Outlook, holidays) | calendar |
| News feed (RSS or Atom) | headlines |
| Uptime Kuma (a public status page) | services |
| This server (load, memory, disk) | server |
| Jellyfin | now playing |
| qBittorrent | downloads |
| Sonarr & Radarr | coming soon |
| Number from a web address (JSON) | number |
| MagicMirror's calendar, newsfeed and weather modules | calendar, headlines, weather |

Manage sources under **09 — Data** on the phone page: add one, **Test** it, save it. They are saved in `config/studio-sources.json` on the server. Secret values (a private calendar link, a key, a password) never go back to the browser. A value can also be `env:NAME` to read an environment variable. Until you save any change there, the first sources come from `config.js` and the environment.

When a widget's shape has more than one source, choose which one in the slot's sheet ("Calendar from …"). Sources only run while a widget on some screen uses them.

To read MagicMirror's own modules, add them to `config.js` as usual (any position, or none for the calendar and newsfeed). Their broadcasts are picked up, so the agenda can show MagicMirror's calendar, for example.

## Slots

| Slot | Kind | Default |
|---|---|---|
| `header` | line | spec line |
| `hero` | hero | clock |
| `edge-left`, `edge-right` | edge (vertical) | greeting, sun & day |
| `half-left`, `half-right` | column | weather, agenda |
| `cell-1`, `cell-2`, `cell-3` | cell | transit*, now playing, services |
| `band` | band | ticker |
| `footer` | line | footer |

\* not built yet; the slot stays empty.

Each widget fits certain kinds of slot. MagicMirror modules fit columns, cells and the band.

### Placing other modules

Add the module to `config.js` as usual, with any `position`. Then pick it for a slot on the phone page, or set it in `slots` as `"module:<name>"` (the second instance of the same module is `"module:<name>:2"`, and so on). MMM-Studio moves the module's own element into the slot, and MagicMirror keeps updating it there. A module can fill only one slot.

**Restyle.** By default a placed module is redrawn in the theme: display and label fonts, the theme's text colours, hairlines, no backgrounds or shadows. Icons, images and charts are left alone. MagicMirror's own clock, calendar, weather, newsfeed and compliments have hand-made skins on top of that. If a module looks wrong restyled, switch **Restyle in the theme** off for its slot on the phone page (`restyle: { "<slot>": false }`); it then keeps its own look. A module that is too tall for its slot is scaled down to fit.

**Module authors:** set `studioAware: true` on your module to draw for the slot instead of being scaled. You then get the notification `STUDIO_HOSTED` with `{ identifier, name, kind, layout }` when placed, and `STUDIO_RELEASED` when taken out. Draw with the theme's CSS variables (`--mm-ink`, `--mm-muted`, `--mm-line`, `--mm-accent`, `--mm-font-display`, `--mm-font-label`, …).

## Phone settings page

Open `http://<mirror>:<port>/MMM-Studio/settings` on a phone on the same network. MagicMirror's `address` must not be `localhost`, and `ipWhitelist` must allow the phone. Changes show in the preview first; **Apply to mirror** saves them to `config/studio-settings.json` and updates every open screen.

To change what a slot shows, tap it on the layout map. To swap two slots, hold one and drag it onto the other.

The page uses a small JSON API, which you can also call yourself:

- `GET /MMM-Studio/api/settings`
- `POST /MMM-Studio/api/settings` with `{ "settings": { … }, "pin": "…" }`. Only the keys you send change.
- `GET /MMM-Studio/api/sources`: source types, shapes and the configured sources.
- `POST /MMM-Studio/api/sources` with `{ "sources": [ … ], "pin": "…" }` replaces the list; `POST /MMM-Studio/api/sources/test` with `{ "source": { … } }` fetches once.

## Credits

The theme logic in `theme/mirror-theme.js` comes from the design in `design/handoff/`. The fonts are from the Fontsource packages, all under the SIL Open Font License.
