/*
 * studio-core.js — the engine layer around theme/mirror-theme.js.
 *
 * Shared by the mirror front end, node_helper and the settings pages
 * (browser: window.StudioCore, Node: require). It adds what the handoff's
 * single screen doesn't have: layouts made of named slots, a catalog of
 * widgets that can fill them, and sanitising for those extra settings.
 * Theme maths (presets, fonts, tokens) stays in mirror-theme.js.
 */
(function (root, factory) {
	if (typeof module === "object" && module.exports) module.exports = factory(require("../theme/mirror-theme.js"));
	else root.StudioCore = factory(root.MirrorTheme);
})(typeof self !== "undefined" ? self : this, function (MirrorTheme) {
	"use strict";

	/*
	 * Slot kinds describe the shape a widget gets, so it can render to fit:
	 *   line  full width, one label line      hero  full width, big
	 *   edge  tall and narrow (vertical text)  half  half width column
	 *   cell  a third of the width, 176 px     band  full width, 76 px
	 * `numbered` slots give their widget a section number ("01 — Weather"),
	 * counted in slot order among the filled ones.
	 */
	const LAYOUTS = {
		portrait: {
			label: "Poster · portrait",
			size: [1080, 1920],
			surface: "portrait", // key into MirrorTheme.BASE_CLOCK
			slots: [
				{ id: "header", kind: "line" },
				{ id: "hero", kind: "hero" },
				{ id: "edge-left", kind: "edge" },
				{ id: "edge-right", kind: "edge" },
				{ id: "half-left", kind: "half", numbered: true },
				{ id: "half-right", kind: "half", numbered: true },
				{ id: "cell-1", kind: "cell", numbered: true },
				{ id: "cell-2", kind: "cell", numbered: true },
				{ id: "cell-3", kind: "cell", numbered: true },
				{ id: "band", kind: "band" },
				{ id: "footer", kind: "line" }
			],
			// The handoff's screen. Widgets that don't exist yet leave their slot empty.
			defaults: {
				header: "header",
				hero: "clock",
				"edge-left": "greeting",
				"edge-right": "sun",
				"half-left": "weather",
				"half-right": "agenda",
				"cell-1": "transit",
				"cell-2": "nowplaying",
				"cell-3": "uptime",
				band: "ticker",
				footer: "footer"
			}
		}
	};

	// Same slot ids and kinds as portrait, so a user's slot choices work in both.
	LAYOUTS.landscape = {
		label: "Poster · landscape",
		size: [1920, 1080],
		surface: "landscape",
		slots: LAYOUTS.portrait.slots,
		defaults: LAYOUTS.portrait.defaults
	};

	/* "auto" (the default) follows the screen: portrait when it is taller than wide. */
	const LAYOUT_CHOICES = ["auto"].concat(Object.keys(LAYOUTS));

	/*
	 * ---------- the tile grid ----------
	 *
	 * Between the fixed spec line (top) and footer (bottom), each layout is a
	 * grid of cells. Tiles sit on whole cells: { id, x, y, w, h, content }
	 * (content = a widget, "module:<name>[:n]", or "" for an empty tile).
	 * Each orientation has its own tiles (settings.tiles.portrait / .landscape).
	 * Tile ids are kept when tiles move, so per-tile settings (bind, restyle)
	 * follow them. The first tiles were the old slots, so they keep those ids.
	 *
	 * The grid area is about 952 x 1720 px in portrait (cells ~159 x 107) and
	 * 1792 x 910 in landscape (cells ~100 x 114).
	 */
	LAYOUTS.portrait.cols = 6;
	LAYOUTS.portrait.rows = 16;
	LAYOUTS.portrait.area = [952, 1720];
	LAYOUTS.portrait.tiles = [
		{ id: "hero", x: 0, y: 0, w: 6, h: 4, content: "clock" },
		{ id: "edge-left", x: 0, y: 4, w: 1, h: 5, content: "greeting" },
		{ id: "zone", x: 1, y: 4, w: 4, h: 5, content: "zone" },
		{ id: "edge-right", x: 5, y: 4, w: 1, h: 5, content: "sun" },
		{ id: "half-left", x: 0, y: 9, w: 3, h: 4, content: "weather" },
		{ id: "half-right", x: 3, y: 9, w: 3, h: 4, content: "agenda" },
		{ id: "cell-1", x: 0, y: 13, w: 2, h: 2, content: "" },
		{ id: "cell-2", x: 2, y: 13, w: 2, h: 2, content: "nowplaying" },
		{ id: "cell-3", x: 4, y: 13, w: 2, h: 2, content: "uptime" },
		{ id: "band", x: 0, y: 15, w: 6, h: 1, content: "ticker" }
	];
	LAYOUTS.landscape.cols = 18;
	LAYOUTS.landscape.rows = 8;
	LAYOUTS.landscape.area = [1792, 910];
	LAYOUTS.landscape.tiles = [
		{ id: "hero", x: 0, y: 0, w: 6, h: 4, content: "clock" },
		{ id: "half-left", x: 0, y: 4, w: 6, h: 3, content: "weather" },
		{ id: "edge-left", x: 6, y: 0, w: 1, h: 7, content: "greeting" },
		{ id: "zone", x: 7, y: 0, w: 4, h: 7, content: "zone" },
		{ id: "edge-right", x: 11, y: 0, w: 1, h: 7, content: "sun" },
		{ id: "half-right", x: 12, y: 0, w: 6, h: 5, content: "agenda" },
		{ id: "cell-1", x: 12, y: 5, w: 2, h: 2, content: "" },
		{ id: "cell-2", x: 14, y: 5, w: 2, h: 2, content: "nowplaying" },
		{ id: "cell-3", x: 16, y: 5, w: 2, h: 2, content: "uptime" },
		{ id: "band", x: 0, y: 7, w: 18, h: 1, content: "ticker" }
	];
	const MAX_TILES = 40;
	const TILE_ID = /^[a-z0-9][a-z0-9-]{0,23}$/;

	/* A tile's size in design pixels. */
	function tilePx(tile, layoutName) {
		const l = LAYOUTS[layoutName];
		return [tile.w * l.area[0] / l.cols, tile.h * l.area[1] / l.rows];
	}

	/*
	 * The kind of a tile, from its size: what shape a widget gets.
	 *   edge  tall and narrow     band  wide and one row     cell  small
	 *   half  a column            hero  big
	 * (Step 3 replaces this with size classes per widget.)
	 */
	function tileKind(tile, layoutName) {
		if (tile.content === "zone") return "zone";
		const [w, h] = tilePx(tile, layoutName);
		if (w < 180 && h >= 300) return "edge";
		if (h < 150 && w >= 400) return "band";
		if (w < 360 || h < 300) return "cell";
		if (w >= 560 && h >= 380 && tile.content === "clock") return "hero";
		return w >= 900 && h >= 380 ? "hero" : "half";
	}

	/* The kind a widget is drawn as in a tile: the tile's, or its own first kind (then scaled to fit). */
	function drawKind(widget, kind) {
		const kinds = (WIDGETS[widget] && WIDGETS[widget].kinds) || [];
		if (kinds.indexOf(kind) !== -1) return kind;
		if (kind === "hero" && kinds.indexOf("half") !== -1) return "half";
		if (kind === "half" && kinds.indexOf("hero") !== -1) return "hero";
		return kinds[0] || kind;
	}

	function overlaps(a, b) {
		return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
	}

	/* Does `tile` fit the grid without covering any of `others`? */
	function tileFits(tile, others, layoutName) {
		const l = LAYOUTS[layoutName];
		if (tile.x < 0 || tile.y < 0 || tile.w < 1 || tile.h < 1 || tile.x + tile.w > l.cols || tile.y + tile.h > l.rows) return false;
		return !others.some((o) => o.id !== tile.id && overlaps(o, tile));
	}

	function validContent(c) {
		return c === EMPTY || c === "zone" || Boolean(WIDGETS[c] && WIDGETS[c].kinds.indexOf("line") === -1) || MODULE_RE.test(c);
	}

	/* Untrusted tiles -> clean tiles: whole numbers, in the grid, no overlaps (later ones dropped), unique ids. */
	function sanitizeTiles(list, layoutName) {
		const out = [];
		const ids = {};
		for (const t of Array.isArray(list) ? list.slice(0, MAX_TILES) : []) {
			if (!t || typeof t !== "object" || !TILE_ID.test(String(t.id)) || ids[t.id]) continue;
			const tile = {
				id: String(t.id),
				x: Math.floor(Number(t.x)),
				y: Math.floor(Number(t.y)),
				w: Math.floor(Number(t.w)),
				h: Math.floor(Number(t.h)),
				content: validContent(t.content) ? t.content : EMPTY
			};
			if (![tile.x, tile.y, tile.w, tile.h].every(Number.isFinite) || !tileFits(tile, out, layoutName)) continue;
			ids[tile.id] = true;
			out.push(tile);
		}
		return out;
	}

	/* The first tiles of a layout, from the old slot settings (so an existing setup looks the same). */
	function tilesFromSlots(settings, layoutName) {
		const chosen = (settings && settings.slots) || {};
		const old = LAYOUTS.portrait.defaults;
		return LAYOUTS[layoutName].tiles.map((t) => {
			let content = t.content;
			if (Object.prototype.hasOwnProperty.call(chosen, t.id)) content = chosen[t.id];
			else if (old[t.id] !== undefined) content = WIDGETS[old[t.id]] ? old[t.id] : EMPTY;
			return Object.assign({}, t, { content: validContent(content) ? content : EMPTY });
		});
	}

	/*
	 * Two ways to arrange a layout (settings.mode.<layout>):
	 *   "template"  the Poster design's fixed spots; only what is in each spot is chosen
	 *               (settings.slots, shared by both orientations, as before tiles existed)
	 *   "custom"    free tiles (settings.tiles.<layout>), moved, resized, added, removed
	 * Both are kept, so switching back and forth loses nothing. A layout with saved
	 * custom tiles but no mode yet (saved before modes existed) is custom.
	 */
	const MODES = ["template", "custom"];

	/*
	 * ---------- pages ----------
	 * The main page is the layout above (Poster spots or Custom). Extra pages are
	 * always custom: settings.pages = [{ id, name, tiles: { portrait, landscape },
	 * from?, to? }]. A page with from/to ("18:00"–"23:00", may pass midnight) shows
	 * by itself in that time. settings.pageRotate: seconds between pages (0 = off).
	 */
	const MAIN = "main";
	const PAGE_ID = /^p-[a-z0-9]{1,12}$/;
	const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
	const MAX_PAGES = 8;

	function pageOf (settings, pageId) {
		return pageId && pageId !== MAIN ? ((settings && settings.pages) || []).find((pg) => pg.id === pageId) || null : null;
	}

	/* Every page id, the main page first. */
	function pageIds (settings) {
		return [MAIN].concat(((settings && settings.pages) || []).map((pg) => pg.id));
	}

	/* The page the schedule asks for now, or the main page. */
	function scheduledPage (settings, date) {
		const now = date.getHours() * 60 + date.getMinutes();
		const mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
		for (const pg of (settings && settings.pages) || []) {
			if (!pg.from || !pg.to) continue;
			const a = mins(pg.from);
			const b = mins(pg.to);
			if (a <= b ? now >= a && now < b : now >= a || now < b) return pg.id;
		}
		return MAIN;
	}

	/* Is night mode on now: switched on, or inside its time window? */
	function nightNow (settings, date) {
		if (settings && settings.night) return true;
		if (!settings || !settings.nightFrom || !settings.nightTo) return false;
		const now = date.getHours() * 60 + date.getMinutes();
		const mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
		const a = mins(settings.nightFrom);
		const b = mins(settings.nightTo);
		return a <= b ? now >= a && now < b : now >= a || now < b;
	}

	/* A new page id. */
	function newPageId (settings) {
		let n = 2;
		while (((settings && settings.pages) || []).some((pg) => pg.id === `p-${n}`)) n++;
		return `p-${n}`;
	}

	/* The settings change that stores `tiles` as a page's tiles for a layout: [key, value] for applyChange. */
	function tilesChange (settings, layoutName, pageId, tiles) {
		if (!pageOf(settings, pageId)) return ["tiles", { [layoutName]: tiles }];
		return ["pages", settings.pages.map((pg) => (pg.id === pageId ? Object.assign({}, pg, { tiles: Object.assign({}, pg.tiles, { [layoutName]: tiles }) }) : pg))];
	}

	/* Tile ids in use on any page (a new tile's id must be new everywhere: its style is kept by id). */
	function allTiles (settings) {
		let out = [];
		for (const name of Object.keys(LAYOUTS)) {
			out = out.concat(resolveTiles(settings, name));
			for (const pg of (settings && settings.pages) || []) out = out.concat((pg.tiles && pg.tiles[name]) || []);
		}
		return out;
	}

	function modeOf(settings, layoutName, pageId) {
		if (pageOf(settings, pageId)) return "custom";
		const m = settings && settings.mode && settings.mode[layoutName];
		if (MODES.indexOf(m) !== -1) return m;
		return settings && settings.tiles && settings.tiles[layoutName] ? "custom" : "template";
	}

	/* The tiles shown for a layout (of a page). A module exists once, so it only fills its first tile. */
	function resolveTiles(settings, layoutName, pageId) {
		const page = pageOf(settings, pageId);
		const saved = settings && settings.tiles && settings.tiles[layoutName];
		const tiles = page ? (page.tiles && page.tiles[layoutName]) || [] : modeOf(settings, layoutName) === "custom" && saved ? saved : tilesFromSlots(settings, layoutName);
		const placed = {};
		return tiles.map((t) => {
			if (t.content && MODULE_RE.test(t.content)) {
				if (placed[t.content]) return Object.assign({}, t, { content: EMPTY });
				placed[t.content] = true;
			}
			return t;
		});
	}

	/*
	 * Put `content` in a tile, in whichever mode the layout is: a settings change
	 * ({ slots } or { tiles }). A module exists once, so it leaves the tile it was in.
	 */
	function placeContent(settings, layoutName, tileId, content, pageId) {
		const isModule = Boolean(content) && MODULE_RE.test(content);
		if (pageOf(settings, pageId)) {
			const tiles = resolveTiles(settings, layoutName, pageId).map((t) => {
				if (t.id === tileId) return Object.assign({}, t, { content });
				if (isModule && t.content === content) return Object.assign({}, t, { content: EMPTY });
				return t;
			});
			return { pages: tilesChange(settings, layoutName, pageId, tiles)[1], tiles: { [layoutName]: tiles } };
		}
		if (modeOf(settings, layoutName) === "template") {
			const slots = Object.assign({}, settings.slots);
			if (isModule) {
				for (const t of resolveTiles(settings, layoutName)) if (t.content === content && t.id !== tileId) slots[t.id] = EMPTY;
			}
			if (tileId) slots[tileId] = content;
			return { slots };
		}
		const tiles = resolveTiles(settings, layoutName).map((t) => {
			if (t.id === tileId) return Object.assign({}, t, { content });
			if (isModule && t.content === content) return Object.assign({}, t, { content: EMPTY });
			return t;
		});
		return { tiles: { [layoutName]: tiles } };
	}

	/* A new tile id. */
	function newTileId(tiles) {
		let n = 1;
		while (tiles.some((t) => t.id === `tile-${n}`)) n++;
		return `tile-${n}`;
	}

	// widgets that are part of the poster's frame, not a section of it
	const UNNUMBERED = ["clock", "greeting", "sun", "zone", "ticker"];

	/* Section numbers ("01 — Weather") for filled tiles, in reading order; the frame (hero, edges, band) has none. */
	function tileNumbers(tiles, layoutName) {
		const numbers = {};
		let n = 0;
		tiles.slice().sort((a, b) => a.y - b.y || a.x - b.x).forEach((t) => {
			const kind = tileKind(t, layoutName);
			if (t.content && UNNUMBERED.indexOf(t.content) === -1 && ["hero", "edge", "band", "zone"].indexOf(kind) === -1) numbers[t.id] = String(++n).padStart(2, "0");
		});
		return numbers;
	}

	/*
	 * Widgets that exist: the slot kinds each one can draw itself in, and the
	 * shapes of data it draws (lib/shapes.js). Which source feeds a shape is
	 * chosen per slot (settings.bind), else the first source of that shape.
	 */
	const WIDGETS = {
		header: { label: "Spec line", desc: "Title, week number, day of the year, date", kinds: ["line"] },
		clock: { label: "Clock", desc: "The giant poster clock with date and seconds", kinds: ["hero"] },
		greeting: { label: "Greeting", desc: "Good morning … good night, set vertically", kinds: ["edge"] },
		sun: { label: "Sun & day", desc: "Sunrise, sunset and how much of the day has gone", kinds: ["edge"] },
		footer: { label: "Footer", desc: "Current preset and how many widgets are live", kinds: ["line"] },
		weather: { label: "Weather", desc: "Now, high and low, the next hours, when rain starts (from the weather module)", kinds: ["half"], needs: ["weather"] },
		agenda: { label: "Agenda", desc: "What's coming up, by day (from the calendar module)", kinds: ["half"], needs: ["events"], showWhen: "Only when something is on today" },
		nowplaying: { label: "Now playing", desc: "What's playing, with progress (from a module such as MMM-Homelab)", kinds: ["cell"], needs: ["media"], showWhen: "Only while something plays" },
		uptime: { label: "Services", desc: "How many services are up, with the server's load (from a module such as MMM-Homelab)", kinds: ["cell"], needs: ["services", "host"], showWhen: "Only when a service is down" },
		ticker: { label: "Ticker", desc: "Scrolling brief and headlines", kinds: ["band"], needs: ["weather", "headlines", "services"] },
		zone: { label: "Mirror zone", desc: "Kept clear for your reflection (outlined with Reflection guide on)", kinds: ["zone"] }
	};

	const EMPTY = ""; // a slot left empty on purpose
	const SOURCE_ID = /^mm:[a-z0-9][a-z0-9_.-]{0,80}$/; // as in lib/shapes.js

	/*
	 * Other MagicMirror modules can be placed in a slot as "module:<name>".
	 * Their own content is moved there and scaled down to fit, so only slots
	 * with room for a block of content take them.
	 */
	const MODULE_KINDS = ["half", "cell", "band"];
	// "module:<name>" is the first instance of a module, "module:<name>:2" the second, ...
	const MODULE_RE = /^module:[A-Za-z0-9_-]{1,64}(:[2-9]|:[1-9][0-9])?$/;
	// default modules that draw nothing worth placing
	const NOT_PLACEABLE = ["alert", "updatenotification", "MMM-Studio"];

	/*
	 * Studio settings = the handoff's settings + layout + slot assignments +
	 * restyle: per slot, whether a placed module is redrawn in the theme
	 * (default on; { "cell-1": false } leaves that module's own look).
	 */
	const DEFAULTS = Object.assign({}, MirrorTheme.DEFAULTS, { layout: "auto", mode: {}, slots: {}, tiles: {}, pages: [], pageRotate: 0, showAs: {}, tileStyle: {}, restyle: {}, bind: {} });

	/* The concrete layout id: "auto" resolves by screen shape (portrait when unknown). */
	function layoutId(settings, screenIsPortrait) {
		const want = settings && settings.layout;
		if (LAYOUTS[want]) return want;
		return screenIsPortrait === false ? "landscape" : "portrait";
	}

	function layoutOf(settings, screenIsPortrait) {
		return LAYOUTS[layoutId(settings, screenIsPortrait)];
	}

	/* The widget in every slot of the layout: the user's choice, else the layout default. */
	function resolveSlots(settings) {
		const layout = layoutOf(settings);
		const chosen = (settings && settings.slots) || {};
		const out = {};
		const placed = {}; // a module exists once, so it can only fill one slot: the first
		for (const slot of layout.slots) {
			let want = Object.prototype.hasOwnProperty.call(chosen, slot.id) ? chosen[slot.id] : layout.defaults[slot.id];
			if (want && MODULE_RE.test(want)) {
				if (placed[want]) want = EMPTY;
				else placed[want] = true;
			}
			out[slot.id] = fits(want, slot.kind) ? want : EMPTY;
		}
		return out;
	}

	function fits(widget, kind) {
		if (widget === EMPTY || widget == null) return false;
		if (WIDGETS[widget]) return WIDGETS[widget].kinds.indexOf(kind) !== -1;
		return MODULE_RE.test(widget) && MODULE_KINDS.indexOf(kind) !== -1;
	}

	/* The modules in a MagicMirror config that can go in a slot, as catalog entries. */
	function placeableModules (configModules) {
		const seen = {};
		const out = {};
		for (const m of configModules || []) {
			if (!m || !m.module || m.disabled || NOT_PLACEABLE.indexOf(m.module) !== -1) continue;
			// count every instance (MagicMirror does), but only ones with a position have an element
			const n = (seen[m.module] = (seen[m.module] || 0) + 1);
			if (!m.position) continue;
			const id = n === 1 ? `module:${m.module}` : `module:${m.module}:${n}`;
			const base = /^MMM-/.test(m.module)
				? m.module.replace(/^MMM-/, "").replace(/([a-z])([A-Z])/g, "$1 $2")
				: `${m.module.charAt(0).toUpperCase()}${m.module.slice(1)} (MagicMirror)`;
			out[id] = {
				// third-party "MMM-FooBar" -> "Foo Bar"; MagicMirror's own "clock" -> "Clock (MagicMirror)",
				// so it can't be mistaken for the built-in widget of the same name; a header wins
				label: m.header || (n === 1 ? base : `${base} · ${n}`),
				instance: n,
				desc: `MagicMirror module · ${m.module}`,
				kinds: MODULE_KINDS,
				module: m.module
			};
		}
		return out;
	}

	/* Is the module in this slot redrawn in the theme? (default yes) */
	function restyled (settings, slotId) {
		return !(settings && settings.restyle && settings.restyle[slotId] === false);
	}

	/*
	 * Modules MMM-Studio can draw itself ("Native"): module -> the widget that
	 * draws it. Weather, calendar and newsfeed share their data (lib/shapes.js);
	 * a clock needs none.
	 */
	const NATIVE = { weather: "weather", calendar: "agenda", newsfeed: "ticker", clock: "clock" };
	const SHOW_AS = ["original", "theme", "native"];

	/*
	 * How a module in a tile is shown (settings.showAs.<tile>):
	 *   original  as the module draws itself, scaled to fit
	 *   theme     redrawn in the theme (css/restyle.css + skins)
	 *   native    drawn by MMM-Studio's own widget, which adapts to the tile
	 * Default: native where possible, else in theme (or original, if restyle was switched off).
	 */
	function showAs (settings, tileId, moduleName) {
		const want = settings && settings.showAs && settings.showAs[tileId];
		if (want === "native" && !NATIVE[moduleName]) return restyled(settings, tileId) ? "theme" : "original";
		if (SHOW_AS.indexOf(want) !== -1) return want;
		if (NATIVE[moduleName]) return "native";
		return restyled(settings, tileId) ? "theme" : "original";
	}

	/* Section numbers for numbered slots, in slot order, skipping empty ones. */
	function sectionNumbers(settings) {
		const slots = resolveSlots(settings);
		const numbers = {};
		let n = 0;
		for (const slot of layoutOf(settings).slots) {
			if (slot.numbered && slots[slot.id]) numbers[slot.id] = String(++n).padStart(2, "0");
		}
		return numbers;
	}

	/* Everything coming from a UI or a file goes through here before it is used or saved. */
	function sanitize(input) {
		const src = input || {};
		// mirror-theme's sanitize keeps a preset's name but not its values; resolveStyle
		// fills them in, so what is saved (and shown in the settings UIs) is consistent.
		const out = MirrorTheme.resolveStyle(MirrorTheme.sanitize(src));
		out.layout = LAYOUT_CHOICES.indexOf(src.layout) !== -1 ? src.layout : DEFAULTS.layout;
		out.slots = {};
		const layout = layoutOf(out); // slot ids are the same in every layout
		if (src.slots && typeof src.slots === "object") {
			for (const slot of layout.slots) {
				if (!Object.prototype.hasOwnProperty.call(src.slots, slot.id)) continue;
				const w = src.slots[slot.id];
				// any widget may fill any spot now (made for another size, it is scaled to fit); the frame keeps its own
				if (slot.kind === "line") { if (w === EMPTY || fits(w, slot.kind)) out.slots[slot.id] = w; } else if (validContent(w)) out.slots[slot.id] = w;
			}
		}
		out.pages = [];
		if (Array.isArray(src.pages)) {
			const seen = {};
			for (const pg of src.pages.slice(0, MAX_PAGES)) {
				if (!pg || typeof pg !== "object" || !PAGE_ID.test(String(pg.id)) || seen[pg.id]) continue;
				seen[pg.id] = true;
				const clean = { id: pg.id, name: String(pg.name || "Page").trim().slice(0, 30) || "Page", tiles: {} };
				for (const name of Object.keys(LAYOUTS)) {
					if (pg.tiles && Array.isArray(pg.tiles[name])) clean.tiles[name] = sanitizeTiles(pg.tiles[name], name);
				}
				// each end on its own (while one is being set); the schedule needs both
				if (TIME.test(pg.from)) clean.from = pg.from;
				if (TIME.test(pg.to)) clean.to = pg.to;
				out.pages.push(clean);
			}
		}
		// night mode by itself in a time window; the editor on the mirror locked
		if (TIME.test(src.nightFrom)) out.nightFrom = src.nightFrom;
		if (TIME.test(src.nightTo)) out.nightTo = src.nightTo;
		out.editLock = src.editLock === true;
		const rot = Math.round(Number(src.pageRotate));
		out.pageRotate = Number.isFinite(rot) && rot >= 10 ? Math.min(3600, rot) : 0;
		out.mode = {};
		if (src.mode && typeof src.mode === "object") {
			for (const name of Object.keys(LAYOUTS)) if (MODES.indexOf(src.mode[name]) !== -1) out.mode[name] = src.mode[name];
		}
		// custom tiles per layout (kept while a layout is in template mode)
		out.tiles = {};
		if (src.tiles && typeof src.tiles === "object") {
			for (const name of Object.keys(LAYOUTS)) {
				if (Array.isArray(src.tiles[name])) out.tiles[name] = sanitizeTiles(src.tiles[name], name);
			}
		}
		// bind: per tile, which source feeds each shape its widget draws ({ "half-right": { events: "mm:calendar" } })
		out.bind = {};
		if (src.bind && typeof src.bind === "object") {
			for (const id of Object.keys(src.bind).slice(0, MAX_TILES * 2)) {
				if (!TILE_ID.test(id)) continue;
				const slot = { id };
				const b = src.bind[slot.id];
				if (!b || typeof b !== "object") continue;
				const clean = {};
				for (const shape of Object.keys(b)) {
					if (/^[a-z]{1,16}$/.test(shape) && typeof b[shape] === "string" && SOURCE_ID.test(b[shape])) clean[shape] = b[shape];
				}
				if (Object.keys(clean).length) out.bind[slot.id] = clean;
			}
		}
		out.showAs = {};
		if (src.showAs && typeof src.showAs === "object") {
			for (const id of Object.keys(src.showAs).slice(0, MAX_TILES * 2)) {
				if (TILE_ID.test(id) && SHOW_AS.indexOf(src.showAs[id]) !== -1) out.showAs[id] = src.showAs[id];
			}
		}
		/*
		 * tileStyle: per tile, its own look on top of the theme
		 *   label   false hides its section title ("01 — Weather")
		 *   accent  "#rrggbb": its own accent colour
		 *   dim     true: quieter (for things in the background)
		 *   rules   false: no hairlines around it
		 */
		out.tileStyle = {};
		if (src.tileStyle && typeof src.tileStyle === "object") {
			for (const id of Object.keys(src.tileStyle).slice(0, MAX_TILES * 2)) {
				const t = src.tileStyle[id];
				if (!TILE_ID.test(id) || !t || typeof t !== "object") continue;
				const clean = {};
				if (t.label === false) clean.label = false;
				if (typeof t.accent === "string" && /^#[0-9a-fA-F]{6}$/.test(t.accent)) clean.accent = t.accent.toLowerCase();
				if (t.dim === true) clean.dim = true;
				if (t.rules === false) clean.rules = false;
				if (t.autoscroll === true) clean.autoscroll = true; // long text rolls through by itself
				if (t.showWhen === true) clean.showWhen = true; // hidden while the widget has nothing to show
				if (Object.keys(clean).length) out.tileStyle[id] = clean;
			}
		}
		out.restyle = {};
		if (src.restyle && typeof src.restyle === "object") {
			for (const id of Object.keys(src.restyle).slice(0, MAX_TILES * 2)) {
				if (TILE_ID.test(id) && typeof src.restyle[id] === "boolean") out.restyle[id] = src.restyle[id];
			}
		}
		return out;
	}

	/* applyChange from the handoff, extended with the layout keys. */
	function applyChange(settings, key, value) {
		// slot ids are the same in every layout, so slot choices survive a layout change
		if (key === "layout") return sanitize(Object.assign({}, settings, { layout: value }));
		if (key === "slots") return sanitize(Object.assign({}, settings, { slots: Object.assign({}, settings.slots, value) }));
		if (["nightFrom", "nightTo", "editLock"].indexOf(key) !== -1) {
			const next = Object.assign({}, settings, { [key]: value });
			if (key !== "editLock" && !value) { delete next.nightFrom; delete next.nightTo; } // one end cleared clears both
			return sanitize(next);
		}
		if (key === "pages" || key === "pageRotate") return sanitize(Object.assign({}, settings, { [key]: value }));
		if (key === "tileStyle") {
			// { "<tile>": { accent: "#..." } } merges into that tile's style; null for a field drops it
			const all = Object.assign({}, settings.tileStyle);
			for (const id of Object.keys(value || {})) {
				const next = Object.assign({}, all[id], value[id]);
				for (const k of Object.keys(next)) if (next[k] === null) delete next[k];
				all[id] = next;
			}
			return sanitize(Object.assign({}, settings, { tileStyle: all }));
		}
		if (key === "showAs") return sanitize(Object.assign({}, settings, { showAs: Object.assign({}, settings.showAs, value) }));
		if (key === "mode") return sanitize(Object.assign({}, settings, { mode: Object.assign({}, settings.mode, value) }));
		if (key === "tiles") return sanitize(Object.assign({}, settings, { tiles: Object.assign({}, settings.tiles, value) }));
		if (key === "bind") {
			const bind = Object.assign({}, settings.bind);
			for (const slotId of Object.keys(value || {})) bind[slotId] = Object.assign({}, bind[slotId], value[slotId]);
			return sanitize(Object.assign({}, settings, { bind }));
		}
		if (key === "restyle") return sanitize(Object.assign({}, settings, { restyle: Object.assign({}, settings.restyle, value) }));
		const next = MirrorTheme.applyChange(settings, key, value);
		next.layout = settings.layout;
		next.slots = settings.slots;
		next.restyle = settings.restyle;
		next.bind = settings.bind;
		next.tiles = settings.tiles;
		next.mode = settings.mode;
		next.showAs = settings.showAs;
		next.tileStyle = settings.tileStyle;
		next.pages = settings.pages;
		for (const k of ["nightFrom", "nightTo"]) if (settings[k]) next[k] = settings[k];
		next.editLock = settings.editLock;
		next.pageRotate = settings.pageRotate;
		return next;
	}

	/*
	 * The source feeding `shape` in a slot: the slot's choice while that source
	 * exists, else the first source of that shape (sources: [{ id, shape }]).
	 */
	function boundSource (settings, slotId, shape, sources) {
		const want = settings && settings.bind && settings.bind[slotId] && settings.bind[slotId][shape];
		const list = (sources || []).filter((s) => s.shape === shape);
		if (want && list.some((s) => s.id === want)) return want;
		return list.length ? list[0].id : null;
	}

	/* ---------- time helpers used by several widgets ---------- */

	function isoWeek(n) {
		const d = new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()));
		d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
		return Math.ceil(((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7);
	}

	function dayOfYear(n) {
		return Math.floor((Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()) - Date.UTC(n.getFullYear(), 0, 0)) / 864e5);
	}

	function daysInYear(n) {
		const y = n.getFullYear();
		return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 366 : 365;
	}

	function greeting(h) {
		return h >= 5 && h < 12 ? "Good morning" : h >= 12 && h < 17 ? "Good afternoon" : h >= 17 && h < 22 ? "Good evening" : "Good night";
	}

	/*
	 * Sunrise and sunset for a date and place (the standard solar equations,
	 * as used by suncalc; within a minute or so). Local, so no network needed.
	 */
	function sunTimes(date, lat, lon) {
		const rad = Math.PI / 180;
		const J1970 = 2440588;
		const J2000 = 2451545;
		const noon = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
		const d = noon.valueOf() / 864e5 - 0.5 + J1970 - J2000;
		const lw = rad * -lon;
		const phi = rad * lat;
		const n = Math.round(d - 0.0009 - lw / (2 * Math.PI));
		const ds = 0.0009 + lw / (2 * Math.PI) + n;
		const M = rad * (357.5291 + 0.98560028 * ds);
		const C = rad * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
		const L = M + C + rad * 102.9372 + Math.PI;
		const dec = Math.asin(Math.sin(L) * Math.sin(rad * 23.4397));
		const transit = J2000 + ds + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);
		const cosW = (Math.sin(rad * -0.833) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec));
		if (cosW < -1 || cosW > 1) return null; // polar day or night
		const w = Math.acos(cosW);
		const set = J2000 + 0.0009 + (w + lw) / (2 * Math.PI) + n + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);
		const rise = transit - (set - transit);
		const toDate = (j) => new Date((j + 0.5 - J1970) * 864e5);
		return { sunrise: toDate(rise), sunset: toDate(set) };
	}

	return {
		LAYOUTS, LAYOUT_CHOICES, WIDGETS, DEFAULTS, EMPTY, MODULE_KINDS, NOT_PLACEABLE, boundSource, placeableModules, restyled,
		layoutId, layoutOf, resolveSlots, sectionNumbers, sanitize, applyChange,
		MAIN, pageOf, pageIds, scheduledPage, nightNow, newPageId, tilesChange, allTiles,
		MODES, modeOf, placeContent, NATIVE, SHOW_AS, showAs, resolveTiles, sanitizeTiles, tileKind, drawKind, tileFits, tilePx, tileNumbers, newTileId, validContent,
		isoWeek, dayOfYear, daysInYear, greeting, sunTimes
	};
});
