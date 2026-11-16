# Task: add the Poster style system to my existing MagicMirror² module

I already have a working MagicMirror² module (this repo / folder). I designed a new look for it, called **Poster**, plus two ways to restyle it: a phone settings page and a touch panel on the mirror. Everything you need is in the `mirror-handoff/` folder:

- `DESIGN.md`: the full spec. Read it first.
- `theme/mirror-theme.js`: the presets, fonts, palettes, theme maths, `applyChange()` and `sanitize()`. It works in both the browser and Node. Use it as-is, don't re-implement it.
- `theme/poster.css`: the portrait Poster layout, driven entirely by `--mm-*` CSS variables.
- `reference/poster-portrait.html`: a working plain-HTML version of the main screen. Serve the folder (`npx serve mirror-handoff` or `python3 -m http.server`) and open `/reference/poster-portrait.html?preset=Couture`.
- `reference/design-source/*.dc.html`: the original design files for all four screens. See the README in that folder for the format. Use them for exact markup and values for the landscape layout, the phone settings page and the touch panel.
- `settings/settings.default.json`: the default settings (Couture).

## Before you change anything

1. Read my module's code: the main `MMM-*.js`, `node_helper.js`, CSS and `package.json`, plus how it's configured in `~/MagicMirror/config/config.js`.
2. Tell me in a short plan how you'll fit this in. Keep my existing data sources and features: the Poster screen should show **my** real data instead of the sample copy in the design. Ask me before removing or renaming anything that already exists.

## What to build

1. **Poster screen** in my module's `getDom()`, matching `reference/poster-portrait.html`. Use the `fullscreen_above` position or whatever my module already uses. Add a `layout: "portrait" | "landscape"` option, with landscape built from `PosterLandscape.dc.html`.
2. **Theme:** load `mirror-theme.js` via `getScripts()` and `poster.css` via `getStyles()`. Call `MirrorTheme.applyTheme(root, MirrorTheme.resolveTheme(settings, layout))` whenever the settings change.
3. **Fonts bundled locally:** no Google Fonts at runtime (see DESIGN.md › Fonts). Include italics for Instrument Serif.
4. **Settings persistence in node_helper:**
   - On start, load `settings.json`, falling back to the `config.js` options and then `settings.default.json`.
   - Sanitize all input with `MirrorTheme.sanitize()`.
   - On every change, save the file and broadcast the new settings to the front end over socket notifications.
5. **Phone settings page:** a static page served from my module folder, matching `Settings.dc.html`, plus small JSON endpoints in node_helper on MagicMirror's built-in express server (`GET` / `POST` settings). It's LAN only. Add an optional `settingsPin` option that the page asks for before saving.
6. **Touch panel:** an overlay matching `TouchSettings.dc.html`, opened by the Customise button or a long-press on the clock. **Cancel** restores the snapshot; **Done** saves through node_helper; the panel closes after 60 s idle. Add a `touch: true | false` option (default `false`) so non-touch mirrors don't show the button.
7. **Config options**, documented in my README: `layout`, `touch`, `settingsPin`, and every setting key from DESIGN.md › Settings model as an initial default.

## Rules

- Keep the background black by default and don't add new colors outside the presets and palettes.
- Use only `--mm-*` variables in CSS. Never hard-code a theme color in JS or CSS.
- Remind me to add my phone's IP (or LAN range) to `ipWhitelist` in `config.js`, and that `address` must not be `localhost` for the phone page to work. Don't edit `config.js` without asking me.
- Test in the browser with MagicMirror's server-only mode if available, then on the Pi. Check that no text overflows when switching between all five presets, in portrait and landscape.
- Commit in small steps with clear messages if this is a git repo.

## Done when

- [ ] The mirror shows the Poster layout with my real data, in Couture, after a restart.
- [ ] Switching preset, colors, fonts, weight, width, minutes, corners, grid, night and clock format works from the phone page and the touch panel, and both stay in sync.
- [ ] Settings survive a reboot.
- [ ] Nothing that worked before is broken.
