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
		agenda: { label: "Agenda", desc: "What's coming up, by day (from the calendar module)", kinds: ["half"], needs: ["events"] },
		nowplaying: { label: "Now playing", desc: "What's playing, with progress (from a module such as MMM-Homelab)", kinds: ["cell"], needs: ["media"] },
		uptime: { label: "Services", desc: "How many services are up, with the server's load (from a module such as MMM-Homelab)", kinds: ["cell"], needs: ["services", "host"] },
		ticker: { label: "Ticker", desc: "Scrolling brief and headlines", kinds: ["band"], needs: ["weather", "headlines", "services"] }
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
	const DEFAULTS = Object.assign({}, MirrorTheme.DEFAULTS, { layout: "auto", slots: {}, restyle: {}, bind: {} });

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
				if (w === EMPTY || fits(w, slot.kind)) out.slots[slot.id] = w;
			}
		}
		// bind: per slot, which source feeds each shape its widget draws ({ "half-right": { events: "work" } })
		out.bind = {};
		if (src.bind && typeof src.bind === "object") {
			for (const slot of layout.slots) {
				const b = src.bind[slot.id];
				if (!b || typeof b !== "object") continue;
				const clean = {};
				for (const shape of Object.keys(b)) {
					if (/^[a-z]{1,16}$/.test(shape) && typeof b[shape] === "string" && SOURCE_ID.test(b[shape])) clean[shape] = b[shape];
				}
				if (Object.keys(clean).length) out.bind[slot.id] = clean;
			}
		}
		out.restyle = {};
		if (src.restyle && typeof src.restyle === "object") {
			for (const slot of layout.slots) {
				if (typeof src.restyle[slot.id] === "boolean") out.restyle[slot.id] = src.restyle[slot.id];
			}
		}
		return out;
	}

	/* applyChange from the handoff, extended with the layout keys. */
	function applyChange(settings, key, value) {
		// slot ids are the same in every layout, so slot choices survive a layout change
		if (key === "layout") return sanitize(Object.assign({}, settings, { layout: value }));
		if (key === "slots") return sanitize(Object.assign({}, settings, { slots: Object.assign({}, settings.slots, value) }));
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
		isoWeek, dayOfYear, daysInYear, greeting, sunTimes
	};
});
