# MMM-Studio

A theming and layout engine for MagicMirror². One full-screen poster layout made of named **slots**. You choose what goes in each slot: a built-in widget, or any other MagicMirror module. You restyle the whole mirror with presets, colours and fonts from a page on your phone.

- **Five presets** (Couture, Acid, Signal, Editorial, Electric), plus custom colours, 11 display fonts and 6 label fonts, weight, width, minutes style, corners, grid, night mode.
- **Portrait and landscape layouts.** `auto` follows the screen. The layout fills any screen size without bars.
- **Built-in widgets:** clock, spec line, greeting, sun & day, weather, now playing (Jellyfin), services (Uptime Kuma), ticker (brief + RSS), footer.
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
		lat: 52.3676, lon: 4.9041,      // weather and sunrise/sunset
		feeds: ["https://feeds.nos.nl/nosnieuwsalgemeen"],   // ticker headlines (RSS)
		uptime: { url: "http://uptime-kuma:3001", slug: "homelab", exclude: [] },
		settingsPin: "",                // ask for this PIN before the phone page saves

		// optional initial settings; once changed from the phone they are saved and win
		preset: "Couture",
		layout: "auto",                 // auto | portrait | landscape
		slots: { "cell-1": "module:MMM-SomeModule" }
	}
}
```

Secrets never go in `config.js`, because MagicMirror sends it to the browser. Set them as environment variables for the MagicMirror process:

| Variable | For |
|---|---|
| `JELLYFIN_URL`, `JELLYFIN_API_KEY` | Now playing |

## Slots

| Slot | Kind | Default |
|---|---|---|
| `header` | line | spec line |
| `hero` | hero | clock |
| `edge-left`, `edge-right` | edge (vertical) | greeting, sun & day |
| `half-left`, `half-right` | column | weather, agenda* |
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

## Credits

The theme logic in `theme/mirror-theme.js` comes from the design in `design/handoff/`. The fonts are from the Fontsource packages, all under the SIL Open Font License.
