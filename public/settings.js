/*
 * Phone settings page. Changes stay on the phone (and in the preview) until
 * Apply, which POSTs them; node_helper sanitizes, saves and pushes them to the
 * mirror. While there are no unsaved changes, the page follows changes made
 * elsewhere (another phone, the touch panel).
 */
(function () {
	"use strict";
	const T = window.MirrorTheme;
	const C = window.StudioCore;
	const API = "/MMM-Studio/api/settings";
	const SRC_API = "/MMM-Studio/api/sources";
	const MOD_API = "/MMM-Studio/api/modules";
	const app = document.getElementById("app");

	let server = null; // settings as saved on the mirror
	let state = null; // settings being edited here
	let catalog = null; // { layouts, widgets, pinRequired }
	let data = null; // { shapes, sources, modules }
	let modcfg = null; // { allowed, editable, reason, positions, entries, self, modules: { name: { builtIn, defaults } } }
	let restarting = false;
	let dirty = false;
	let online = true;
	let appliedAt = "";
	let message = "";
	let saving = false;

	const SLOT_NAMES = {
		header: ["Top line", "Spec line"],
		hero: ["Clock area", "The big one"],
		"edge-left": ["Left edge", "Vertical"],
		"edge-right": ["Right edge", "Vertical"],
		"half-left": ["Left column", "Below the mirror zone"],
		"half-right": ["Right column", "Below the mirror zone"],
		"cell-1": ["Strip · 1", "Small cell"],
		"cell-2": ["Strip · 2", "Small cell"],
		"cell-3": ["Strip · 3", "Small cell"],
		band: ["Ticker band", "Scrolls"],
		footer: ["Bottom line", "Footer"]
	};

	const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));
	const pad = (v) => String(v).padStart(2, "0");
	const clone = (o) => JSON.parse(JSON.stringify(o));
	const hhmm = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

	/* ---------- server ---------- */

	async function load () {
		if (restarting) return;
		const before = JSON.stringify([server, online, data, modcfg && modcfg.entries]);
		try {
			const [res, srcRes, modRes] = await Promise.all([API, SRC_API, MOD_API].map((u) => fetch(u, { cache: "no-store" })));
			if (!res.ok) throw new Error(res.status);
			const body = await res.json();
			if (srcRes.ok) data = await srcRes.json();
			if (modRes.ok) modcfg = await modRes.json();
			catalog = { layouts: body.layouts, widgets: body.widgets, pinRequired: body.pinRequired, moduleSizes: body.moduleSizes || {} };
			server = C.sanitize(body.settings);
			if (!dirty) state = clone(server);
			online = true;
		} catch {
			online = false;
		}
		// only redraw when something changed (a redraw would close an open picker)
		if (JSON.stringify([server, online, data, modcfg && modcfg.entries]) !== before || !app.querySelector(".card")) render();
	}

	async function apply () {
		if (saving) return;
		saving = true;
		message = "";
		render();
		const pinInput = document.getElementById("pin");
		const pin = pinInput ? pinInput.value : "";
		try {
			const res = await fetch(API, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ settings: state, pin })
			});
			const body = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(body.error || `Error ${res.status}`);
			server = C.sanitize(body.settings);
			state = clone(server);
			dirty = false;
			appliedAt = hhmm();
			online = true;
			if (pin) try { sessionStorage.setItem("studio-pin", pin); } catch { /* private mode */ }
		} catch (err) {
			message = err.message === "Failed to fetch" ? "Can't reach the mirror" : err.message;
		}
		saving = false;
		render();
	}

	/* ---------- edits ---------- */

	function change (key, value, { full = true } = {}) {
		state = C.applyChange(state, key, value);
		dirty = JSON.stringify(state) !== JSON.stringify(server);
		message = "";
		if (full) render();
		else paintPreview();
	}

	/* ---------- render ---------- */

	function render () {
		if (!state) {
			app.innerHTML = `<p class="boot">${online ? "Loading…" : "Can't reach the mirror. Is it running, and is this phone on the same network?"}</p>`;
			return;
		}
		const theme = T.resolveTheme(state, "phonePreview");
		const s = theme.settings;
		document.documentElement.style.setProperty("--ui-accent", s.accent);
		document.documentElement.style.setProperty("--ui-accent-ink", T.inkOn(s.accent));

		const scrollY = window.scrollY;
		const focused = document.activeElement?.id;
		app.innerHTML = [header(), preview(), presets(s), colors(s), fonts(s), labels(s), type(s, theme), style(s), display(s), layout(s), modulesCard(), backup(), applyBar()].join("");
		paintPreview(theme);
		window.scrollTo(0, scrollY);
		if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
	}

	function header () {
		const dot = online ? "" : " bad";
		const text = online ? `Connected · ${esc(location.host)}` : "Mirror offline";
		return `
			<header class="head">
				<div class="head-top">
					<span class="brand">MIRROR/OS</span>
					<span class="conn"><span class="dot${dot}"></span>${text}</span>
				</div>
				<h1>Mirror style</h1>
				<p class="lede">Changes show in the preview first. Tap Apply to send them to the mirror.</p>
			</header>`;
	}

	function preview () {
		return `
			<div class="pv" id="pv" role="img" aria-label="Preview of the mirror with the current style">
				<div class="pv-grid"></div><div class="pv-grid"></div><div class="pv-grid"></div>
				<div class="pv-zone"></div>
				<div class="pv-head"><span class="ink">MIRROR/OS — VOL.01</span><span id="pv-week"></span></div>
				<div class="pv-mid">
					<div class="pv-clock"><span id="pv-hh"></span><span class="pv-colon" aria-hidden="true"><i></i><i></i></span><span class="pv-min" id="pv-mm"></span></div>
				</div>
				<div class="pv-foot"><span class="pv-pill" id="pv-pill"></span><span class="pv-date" id="pv-date"></span></div>
			</div>`;
	}

	/* Preview only: cheap enough to run on every slider move. */
	function paintPreview (theme) {
		const pv = document.getElementById("pv");
		if (!pv || !state) return;
		theme = theme || T.resolveTheme(state, "phonePreview");
		T.applyTheme(pv, theme);
		const now = new Date();
		const h = now.getHours();
		document.getElementById("pv-hh").textContent = theme.is12h ? String((h % 12) || 12) : pad(h);
		document.getElementById("pv-mm").textContent = pad(now.getMinutes());
		document.getElementById("pv-week").textContent = `WK ${C.isoWeek(now)} · Nº ${C.dayOfYear(now)}`;
		document.getElementById("pv-pill").textContent = theme.settings.preset;
		document.getElementById("pv-date").textContent = now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short" });
	}

	function card (eyebrow, body, { value = "", cls = "" } = {}) {
		return `
			<section class="card ${cls}">
				<div class="card-head"><span class="eyebrow">${eyebrow}</span>${value ? `<span class="value">${esc(value)}</span>` : ""}</div>
				${body}
			</section>`;
	}

	function presets (s) {
		const cards = Object.keys(T.PRESETS).map((name) => {
			const p = T.PRESETS[name];
			const f = T.FONTS[p.displayFont];
			return `
				<button type="button" class="preset" data-act="preset" data-val="${name}" aria-pressed="${s.preset === name}"
					style="background:${p.background};color:${p.text}">
					<span class="swatches" aria-hidden="true"><span style="background:${p.accent}"></span><span style="background:${p.text}"></span><span style="background:${p.muted}"></span></span>
					<span class="preset-name" style="font-family:${esc(f.stack)};font-weight:${f.fixed || p.weight}">${name}</span>
				</button>`;
		}).join("");
		return card("01 — Preset", `<div class="grid-2">${cards}</div>`, { value: s.preset });
	}

	function colors (s) {
		const rows = [["accent", "Accent"], ["background", "Background"], ["text", "Text"], ["muted", "Muted text"], ["lines", "Lines"]].map(([key, label]) => `
			<label class="color-row" for="c-${key}">
				<span class="chip" style="background:${s[key]}" data-chip="${key}"></span>
				<span class="name">${label}</span>
				<span class="hex" data-hex="${key}">${s[key].toUpperCase()}</span>
				<input id="c-${key}" type="color" value="${s[key]}" data-act="color" data-key="${key}">
			</label>`).join("");
		return `
			<section class="card colors">
				<span class="eyebrow">02 — Colors</span>
				${rows}
				<p class="hint">Keep the background black on a mirror — any other color shows through the glass as a tint.</p>
			</section>`;
	}

	function fonts (s) {
		const tiles = Object.keys(T.FONTS).map((name) => {
			const f = T.FONTS[name];
			return `
				<button type="button" class="font" data-act="displayFont" data-val="${esc(name)}" aria-pressed="${s.displayFont === name}">
					<span class="sample" style="font-family:${esc(f.stack)};font-size:${Math.round(40 * Math.min(1.1, f.fit))}px;font-weight:${f.fixed || 700}">21:13</span>
					<span class="fname">${esc(name)}</span>
				</button>`;
		}).join("");
		return card("03 — Clock &amp; headline font", `<div class="grid-2">${tiles}</div>`);
	}

	function labels (s) {
		const chips = Object.keys(T.LABEL_FONTS).map((name) => `
			<button type="button" class="mono" data-act="monoFont" data-val="${esc(name)}" aria-pressed="${s.monoFont === name}" style="font-family:${esc(T.LABEL_FONTS[name])}">${esc(name)}</button>`).join("");
		return card("04 — Label font", `<div class="chips">${chips}</div>`);
	}

	function type (s, theme) {
		const slider = (id, label, out, attrs, disabled, note = "") => `
			<div class="slider">
				<div class="slider-top"><label for="${id}">${label}</label><output id="${id}-out" for="${id}">${out}</output></div>
				<input id="${id}" type="range" ${attrs} ${disabled ? "disabled" : ""}>
				${note ? `<span class="hint">${note}</span>` : ""}
			</div>`;
		return card("05 — Type",
			slider("weight", "Weight", theme.weightLocked ? "Fixed" : s.weight, `min="300" max="900" step="100" value="${s.weight}" data-act="weight"`, theme.weightLocked, theme.weightLocked ? "This font has one weight." : "")
			+ slider("width", "Width", theme.widthLocked ? "—" : s.width, `min="62" max="100" step="1" value="${s.width}" data-act="width"`, theme.widthLocked, theme.widthLocked ? "Only Bricolage Grotesque and Archivo can change width." : "")
			+ slider("scale", "Clock size", `${Math.round(s.scale * 100)}%`, `min="70" max="115" step="5" value="${Math.round(s.scale * 100)}" data-act="scale"`, false));
	}

	function segment (label, key, options, current) {
		const buttons = options.map(([val, text]) => `<button type="button" data-act="${key}" data-val="${val}" aria-pressed="${String(current) === String(val)}">${text}</button>`).join("");
		return `<div class="seg-block"><span class="seg-label" id="seg-${key}">${label}</span><div class="seg" role="group" aria-labelledby="seg-${key}">${buttons}</div></div>`;
	}

	function style (s) {
		return card("06 — Style",
			segment("Minutes", "minutes", [["outline", "Outline"], ["solid", "Solid"], ["italic", "Italic"]], s.minutes)
			+ segment("Corners", "corners", [["square", "Square"], ["round", "Round"]], s.corners)
			+ segment("Clock format", "clockFormat", [["24h", "24-hour"], ["12h", "12-hour"]], s.clockFormat));
	}

	function display (s) {
		const sw = (key, label, hint) => `
			<button type="button" class="switch" role="switch" aria-checked="${Boolean(key in s ? s[key] : state[key])}" data-act="toggle" data-key="${key}">
				<span class="switch-text"><span>${label}</span><span>${hint}</span></span>
				<span class="track" aria-hidden="true"><span class="knob"></span></span>
			</button>`;
		return `
			<section class="card toggles">
				<span class="eyebrow">07 — Display</span>
				${sw("grid", "Grid lines", "Faint column lines behind everything")}
				${sw("night", "Night mode", "Dims everything except the clock")}
				${sw("showZone", "Reflection guide", "Outlines the area kept clear for your face")}
				<div class="field night-field"><span>Night mode by itself</span><div class="time-row">
					<input type="time" value="${state.nightFrom || ""}" data-night="nightFrom" aria-label="From"><span>to</span>
					<input type="time" value="${state.nightTo || ""}" data-night="nightTo" aria-label="To"></div></div>
				${sw("editLock", "Lock editing on the mirror", "Nobody can change the layout on the mirror itself (holding or the settings button) until you switch this off")}
			</section>`;
	}

	/* ---------- 10 — Backup: the settings as a file ---------- */

	function backup () {
		return card("10 — Backup", `
			<p class="hint">Save all of the mirror's style, layout and pages as a file, or load one. Loading shows it in the preview first; Apply sends it to the mirror.</p>
			<div class="actions">
				<button type="button" class="btn btn-ghost" data-backup="save">Save to a file</button>
				<label class="btn btn-ghost backup-load">Load a file<input type="file" accept="application/json,.json" data-backup-load hidden></label>
			</div>`);
	}

	/* ---------- 08 — Layout: the tile map is the editor ---------- */

	// Tap a tile to choose what's in it, hold and drag it to move it, pull its corner
	// to resize it, tap an empty spot to add one. Tiles snap to the grid's cells.

	let mapView = "portrait"; // which layout the map edits while the mirror is on Auto

	function viewName () {
		return state.layout === "landscape" || state.layout === "portrait" ? state.layout : mapView;
	}

	let mapPage = C.MAIN; // the page the map edits
	const tilesOf = (view) => clone(C.resolveTiles(state, view, mapPage));
	const setTiles = (view, tiles) => {
		const [key, value] = C.tilesChange(state, view, mapPage, tiles);
		change(key, value);
	};
	const isCustom = (view) => C.modeOf(state, view, mapPage) === "custom";
	/* Put something in a tile, in whichever mode the layout is in. */
	function place (view, tileId, content) {
		const patch = C.placeContent(state, view, tileId, content, mapPage);
		if (patch.slots) return change("slots", patch.slots);
		// a module in a custom tile: the tile starts about as big as the module is by itself
		const natural = content && catalog.moduleSizes[content];
		if (natural) {
			const g = catalog.layouts[view];
			const cell = [g.area[0] / g.cols, g.area[1] / g.rows];
			// the tile's padding and the module's label take some room too
			const want = { w: Math.max(1, Math.ceil((natural[0] + 48) / cell[0])), h: Math.max(1, Math.ceil((natural[1] + 70) / cell[1])) };
			const tiles = patch.tiles[view];
			const t = tiles.find((x) => x.id === tileId);
			const solid = tiles.filter((x) => x.id !== tileId && x.content && x.content !== "zone");
			// as near that size as fits from where the tile is (shrinking first in width, then height)
			for (let w = Math.min(want.w, g.cols - t.x); w >= 1; w--) {
				let done = false;
				for (let h = Math.min(want.h, g.rows - t.y); h >= 1; h--) {
					const next = { ...t, w, h };
					if (C.tileFits(next, solid, view)) {
						const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
						// empty tiles (and the mirror zone) it now covers make room
						patch.tiles[view] = tiles.map((x) => (x.id === tileId ? next : x)).filter((x) => x.id === tileId || (x.content && x.content !== "zone") || !overlap(x, next));
						done = true;
						break;
					}
				}
				if (done) break;
			}
		}
		setTiles(view, patch.tiles[view]);
	}
	const contentLabel = (c) => (c ? (catalog.widgets[c] ? catalog.widgets[c].label.replace(/ \(MagicMirror\)$/, "") : c.replace(/^module:/, "")) : "");
	function tileName (t) {
		return SLOT_NAMES[t.id] ? SLOT_NAMES[t.id][0] : "Tile";
	}

	function layout (s) {
		const view = viewName();
		if (!C.pageIds(s).includes(mapPage)) mapPage = C.MAIN;
		const g = catalog.layouts[view];
		const tiles = C.resolveTiles(s, view, mapPage);
		const custom = isCustom(view);
		const page = C.pageOf(s, mapPage);
		const pages = s.pages || [];
		const pageBar = `<div class="seg-block"><span class="seg-label">Page</span><div class="seg seg-wrap" role="group" aria-label="Page">
			<button type="button" data-map-page="${C.MAIN}" aria-pressed="${!page}">Main</button>
			${pages.map((x) => `<button type="button" data-map-page="${esc(x.id)}" aria-pressed="${mapPage === x.id}">${esc(x.name)}</button>`).join("")}
			${pages.length < 8 ? "<button type=\"button\" data-page-add aria-label=\"Add a page\">+</button>" : ""}</div></div>`;
		const pageForm = page ? `
			<label class="field" for="pg-name"><span>Name</span><input id="pg-name" type="text" maxlength="30" value="${esc(page.name)}" data-page-name></label>
			<div class="field"><span>Show by itself</span><div class="time-row">
				<input type="time" value="${page.from || ""}" data-page-time="from" aria-label="From"><span>to</span>
				<input type="time" value="${page.to || ""}" data-page-time="to" aria-label="To"></div>
				<span class="hint">Leave empty to show it only when you swipe to it.</span></div>
			<button type="button" class="btn btn-ghost" data-page-remove>Remove this page</button>` : "";
		const rotate = pages.length ? `<label class="field" for="pg-rot"><span>Turn the page by itself</span><select id="pg-rot" data-page-rotate>
			${[[0, "Never"], [15, "Every 15 seconds"], [30, "Every 30 seconds"], [60, "Every minute"], [300, "Every 5 minutes"]].map(([v, t]) => `<option value="${v}" ${Number(s.pageRotate) === v ? "selected" : ""}>${t}</option>`).join("")}
			</select><span class="hint">On the mirror, swipe sideways (or the arrow keys) to turn the page yourself.</span></label>` : "";
		// cells as wide as the phone allows; landscape's 18 columns scroll sideways
		const colW = view === "landscape" ? 26 : 0;
		const ratio = g.area[1] / g.rows / (g.area[0] / g.cols); // a cell's height / width on the mirror
		const covered = new Set();
		for (const t of tiles) for (let x = t.x; x < t.x + t.w; x++) for (let y = t.y; y < t.y + t.h; y++) covered.add(`${x},${y}`);
		let free = "";
		for (let y = 0; custom && y < g.rows; y++) {
			for (let x = 0; x < g.cols; x++) {
				if (!covered.has(`${x},${y}`)) free += `<button type="button" class="free" data-cell="${x},${y}" style="grid-area:${y + 1} / ${x + 1}" aria-label="Empty spot: tap to add a tile"></button>`;
			}
		}
		const tileHtml = tiles.map((t) => {
			const label = contentLabel(t.content);
			return `<div class="tile${t.content ? " filled" : ""}" role="button" tabindex="0" data-tile="${esc(t.id)}"
				style="grid-column:${t.x + 1} / span ${t.w};grid-row:${t.y + 1} / span ${t.h}"
				aria-label="${esc(tileName(t))}, ${t.w} by ${t.h}: ${label ? esc(label) : "empty"}. Tap to change, hold and drag to move.">
				<span class="tile-w">${label ? esc(label) : "+"}</span>
				${custom ? "<span class=\"tile-grip\" data-grip aria-hidden=\"true\"></span>" : ""}
			</div>`;
		}).join("");
		const which = state.layout === "auto"
			? `<div class="seg map-view" role="group" aria-label="Edit the layout for">
				<button type="button" data-map-view="portrait" aria-pressed="${view === "portrait"}">Portrait</button>
				<button type="button" data-map-view="landscape" aria-pressed="${view === "landscape"}">Landscape</button></div>`
			: "";
		return card("08 — Layout",
			segment("Orientation", "layout", [["auto", "Auto"], ["portrait", "Portrait"], ["landscape", "Landscape"]], s.layout)
			+ which
			+ pageBar + pageForm + rotate
			+ (page ? "" : `<div class="seg-block"><span class="seg-label">Arrangement</span><div class="seg" role="group" aria-label="Arrangement">
				<button type="button" data-mode="template" aria-pressed="${!custom}">Poster spots</button>
				<button type="button" data-mode="custom" aria-pressed="${custom}">Custom</button></div></div>`)
			+ (custom
				? "<p class=\"hint\">Custom: tap a tile to choose what's in it. Hold and drag to move it, pull its corner to resize it, tap an empty spot to add a tile. Empty tiles and the mirror zone make room when you drop something on them.</p>"
				: "<p class=\"hint\">Poster spots: the design's fixed layout. Tap a spot to choose what's in it. Switch to Custom to move, resize, add or remove tiles.</p>")
			+ `<div class="map-scroll"><div class="tile-map is-${view}${custom ? "" : " is-template"}" id="tile-map" data-view="${view}"
				style="grid-template-columns:repeat(${g.cols},${colW ? `${colW}px` : "minmax(0,1fr)"});--ratio:${ratio.toFixed(3)};--rows:${g.rows};--cols:${g.cols}">
				${free}${tileHtml}
			</div></div>`
			+ (custom ? "<button type=\"button\" class=\"btn btn-ghost map-clear\" data-clear-map>Start from an empty screen</button>" : ""));
	}

	/* ---------- the picker sheet: what goes in a tile ---------- */

	let sheet = null;

	function openSheet (tileId) {
		closeSheet();
		const view = viewName();
		const tiles = tilesOf(view);
		const tile = tiles.find((t) => t.id === tileId);
		if (!tile) return;
		const current = tile.content;
		// a module can fill one tile: say where it is now, since picking it moves it here
		const where = {};
		for (const t of tiles) if (t.content && t.content.startsWith("module:") && t.id !== tileId) where[t.content] = t;
		const entries = Object.entries(catalog.widgets).filter(([, w]) => !w.kinds.includes("line"));
		// every widget lays itself out for the tile now, so one list
		const made = entries;
		const other = [];
		const item = (id, label, desc, elsewhere) => `
			<button type="button" class="pick" data-pick="${id}" aria-pressed="${current === id}">
				<span class="pick-name">${esc(label)}</span>
				<span class="pick-desc">${esc(desc)}${elsewhere ? ` · <span class="pick-where">now in another tile, moves here</span>` : ""}</span>
			</button>`;
		sheet = document.createElement("div");
		sheet.className = "sheet-wrap";
		sheet.innerHTML = `
			<div class="sheet-scrim" data-close></div>
			<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
				<div class="sheet-handle" aria-hidden="true"></div>
				<div class="sheet-head">
					<div><h2 id="sheet-title">${esc(contentLabel(current) || "Empty tile")}</h2><span class="hint">${esc(tileName(tile) === "Tile" ? "" : `${tileName(tile)} · `)}${tile.w} × ${tile.h} cells</span></div>
					<button type="button" class="sheet-close" data-close aria-label="Close">✕</button>
				</div>
				${restyleSwitch(tileId, current)}
				${bindPicker(tileId, current)}
				${current ? tileStyleBlock(tileId) : ""}
				<div class="picks">
					${made.map(([id, w]) => item(id, w.label, w.desc || "", where[id])).join("")}
					${item("", "Empty", "Leave this tile black")}
				</div>
				${other.length ? `<span class="mods-sub picks-sub">Made for another size: scaled down to fit</span>
				<div class="picks">${other.map(([id, w]) => item(id, w.label, w.desc || "")).join("")}</div>` : ""}
				${isCustom(view) ? "<button type=\"button\" class=\"btn btn-ghost sheet-remove\" data-remove-tile>Remove this tile</button>" : ""}
			</div>`;
		document.body.appendChild(sheet);
		document.body.classList.add("has-sheet");
		requestAnimationFrame(() => sheet && sheet.classList.add("is-open"));
		(sheet.querySelector(".pick[aria-pressed=true]") || sheet.querySelector(".pick")).focus({ preventScroll: true });
		// the tile's own accent colour: chosen with the colour picker
		sheet.addEventListener("change", (e) => {
			if (!e.target.matches("[data-taccent]")) return;
			change("tileStyle", { [tileId]: { accent: e.target.value } });
			sheet.querySelector("[data-tile-style]").outerHTML = tileStyleBlock(tileId);
		});

		let armed = false;
		sheet.addEventListener("click", (e) => {
			if (e.target.closest("[data-close]")) return closeSheet(tileId);
			const b = e.target.closest("[data-bind]");
			if (b) {
				// stays open, like the restyle switch
				b.parentElement.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
				change("bind", { [tileId]: { [b.dataset.shape]: b.dataset.bind } });
				return;
			}
			const ts = e.target.closest("[data-tstyle]");
			if (ts) {
				const key = ts.dataset.tstyle;
				const on = ts.getAttribute("aria-checked") !== "true";
				// stored only when it differs from the default (title and lines on, not dimmed)
				change("tileStyle", { [tileId]: { [key]: ["dim", "autoscroll", "showWhen"].includes(key) ? (on ? true : null) : (on ? null : false) } });
				sheet.querySelector("[data-tile-style]").outerHTML = tileStyleBlock(tileId);
				return;
			}
			if (e.target.closest("[data-taccent-reset]")) {
				change("tileStyle", { [tileId]: { accent: null } });
				sheet.querySelector("[data-tile-style]").outerHTML = tileStyleBlock(tileId);
				return;
			}
			const sa = e.target.closest("[data-show-as]");
			if (sa && !sa.disabled) {
				change("showAs", { [tileId]: sa.dataset.showAs });
				// redraw the sheet's choice (it stays open)
				const block = sa.closest(".seg-block");
				block.outerHTML = restyleSwitch(tileId, current);
				return;
			}
			const rm = e.target.closest("[data-remove-tile]");
			if (rm) {
				if (!armed) {
					armed = true;
					rm.textContent = "Tap again to remove";
					return;
				}
				closeSheet();
				return setTiles(view, tilesOf(view).filter((t) => t.id !== tileId));
			}
			const pick = e.target.closest("[data-pick]");
			if (!pick) return;
			closeSheet(tileId);
			// a module exists once, so it moves out of the tile it was in (widgets can be on screen twice)
			place(view, tileId, pick.dataset.pick);
			flash(tileId);
		});
	}

	/* For a module that doesn't draw itself: redraw it in the theme, or leave its own look. */
	/* A module in a tile: show it as itself, redrawn in the theme, or drawn by MMM-Studio (Native). */
	function restyleSwitch (tileId, current) {
		const w = current && catalog.widgets[current];
		if (!w || !w.module || w.aware) return "";
		const how = C.showAs(state, tileId, w.module);
		const native = C.NATIVE[w.module];
		const nativeLabel = native ? catalog.widgets[native]?.label : "";
		const opt = (val, text, disabled) => `<button type="button" data-show-as="${val}" aria-pressed="${how === val}" ${disabled ? "disabled" : ""}>${text}</button>`;
		const hint = {
			original: `As ${esc(w.label)} draws itself, scaled to fit the tile.`,
			theme: "Redrawn in the mirror's fonts and colours, scaled to fit the tile.",
			native: `Drawn by MMM-Studio's ${esc(nativeLabel)} widget from this module's data: it adapts to the tile's size.`
		}[how];
		return `
			<div class="seg-block sheet-bind"><span class="seg-label">Show as</span>
				<div class="seg">${opt("original", "Original")}${opt("theme", "In theme")}${opt("native", "Native", !native)}</div>
				<span class="hint">${hint}${native ? "" : " Native isn't possible: this module doesn't share its data."}</span>
			</div>`;
	}

	/* The "only when ..." option of what's in a tile (a module only when shown Native). */
	function showWhenText (tileId) {
		const t = tilesOf(viewName()).find((x) => x.id === tileId);
		let w = t && t.content;
		if (w && w.startsWith("module:")) {
			const name = w.split(":")[1];
			if (C.showAs(state, tileId, name) !== "native") return "";
			w = C.NATIVE[name];
		}
		return (w && C.WIDGETS[w] && C.WIDGETS[w].showWhen) || "";
	}

	/* A tile's own look on top of the theme: title, lines, dimmed, its own accent (as in the mirror's editor). */
	function tileStyleBlock (tileId) {
		const st = (state.tileStyle || {})[tileId] || {};
		const accent = st.accent || T.resolveTheme(state, "phonePreview").settings.accent;
		const sw = (key, label, hint, on) => `
			<button type="button" class="switch" role="switch" aria-checked="${on}" data-tstyle="${key}">
				<span class="switch-text"><span>${label}</span><span>${hint}</span></span>
				<span class="track" aria-hidden="true"><span class="knob"></span></span>
			</button>`;
		return `<div class="tile-style" data-tile-style>
			<span class="mods-sub">Style</span>
			${sw("label", "Title", "Its section title, like “01 — Weather”", st.label !== false)}
			${sw("rules", "Divider lines", "The thin lines between this tile and the ones next to it", st.rules !== false)}
			${sw("dim", "Dimmed", "Quieter, for things in the background", st.dim === true)}
			${sw("autoscroll", "Scroll by itself", "Text that doesn't fit rolls slowly through", st.autoscroll === true)}
			${showWhenText(tileId) ? sw("showWhen", showWhenText(tileId), "Hidden while there's nothing to show", st.showWhen === true) : ""}
			<label class="color-row" for="t-accent">
				<span class="chip" style="background:${accent}"></span>
				<span class="name">Accent${st.accent ? "" : " (the theme's)"}</span>
				<span class="hex">${accent.toUpperCase()}</span>
				<input id="t-accent" type="color" value="${accent}" data-taccent>
			</label>
			${st.accent ? "<button type=\"button\" class=\"btn btn-ghost\" data-taccent-reset>Use the theme's accent</button>" : ""}
		</div>`;
	}

	/* For a widget whose data can come from more than one source: which one. */
	function bindPicker (tileId, current) {
		const w = current && catalog.widgets[current];
		if (!w || !w.needs || !data) return "";
		return w.needs.map((shape) => {
			const list = data.sources.filter((x) => x.shape === shape);
			if (list.length < 2) return "";
			const chosen = C.boundSource(state, tileId, shape, data.sources);
			const name = data.shapes[shape]?.label || shape;
			return `<div class="seg-block sheet-bind"><span class="seg-label">${esc(name)} from</span>
				<div class="seg seg-wrap">${list.map((x) => `<button type="button" data-bind="${esc(x.id)}" data-shape="${shape}" aria-pressed="${x.id === chosen}">${esc(x.label)}</button>`).join("")}</div></div>`;
		}).join("");
	}

	function closeSheet (returnTo) {
		if (!sheet) return;
		const old = sheet;
		sheet = null;
		old.classList.remove("is-open");
		document.body.classList.remove("has-sheet");
		setTimeout(() => old.remove(), 250);
		if (returnTo) document.querySelector(`.tile[data-tile="${returnTo}"]`)?.focus({ preventScroll: true });
	}

	document.addEventListener("keydown", (e) => {
		if (e.key === "Escape" && sheet) closeSheet();
	});

	/* a short highlight on tiles that just changed */
	function flash (...ids) {
		requestAnimationFrame(() => ids.forEach((id) => {
			const el = document.querySelector(`.tile[data-tile="${id}"]`);
			if (!el) return;
			el.classList.add("is-changed");
			setTimeout(() => el.classList.remove("is-changed"), 700);
		}));
	}

	/* An empty spot was tapped: a new tile there, as big as fits (up to 2 × 2), then choose its content. */
	function addTileAt (x, y) {
		const view = viewName();
		const tiles = tilesOf(view);
		const id = C.newTileId(C.allTiles(state)); // new on every page: its style is kept by id
		for (const [w, h] of [[2, 2], [2, 1], [1, 2], [1, 1]]) {
			const t = { id, x, y, w, h, content: "" };
			if (C.tileFits(t, tiles, view)) {
				setTiles(view, tiles.concat(t));
				flash(id);
				return openSheet(id);
			}
		}
	}

	/* ---------- moving and resizing ---------- */

	// Empty tiles and the mirror zone show nothing, so they count as free space:
	// a tile moved or stretched over them takes their place. Only filled tiles are in the way.
	const solid = (tiles) => tiles.filter((t) => t.content && t.content !== "zone");
	const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

	const HOLD_MS = 350;
	const SLOP = 8; // px a finger may move before the hold counts as a scroll
	let drag = null; // { mode: "move"|"resize", id, el, x, y, active, mouse, grab: [dx, dy], ghost, next }
	// a drag ends with a click on the tile; ignore that one (a time, not a flag, so a later tap still counts)
	let suppressUntil = 0;

	/* The grid cell under a point, clamped to the map. */
	function cellAt (px, py) {
		const map = document.getElementById("tile-map");
		const g = catalog.layouts[viewName()];
		const r = map.getBoundingClientRect();
		const cx = Math.floor(((px - r.left) / r.width) * g.cols);
		const cy = Math.floor(((py - r.top) / r.height) * g.rows);
		return [Math.max(0, Math.min(g.cols - 1, cx)), Math.max(0, Math.min(g.rows - 1, cy))];
	}

	function startDrag (mode, el, x, y, mouse) {
		cancelDrag();
		if (!isCustom(viewName())) return; // the Poster spots stay where they are
		const tile = tilesOf(viewName()).find((t) => t.id === el.dataset.tile);
		if (!tile) return;
		const [cx, cy] = cellAt(x, y);
		drag = { mode, id: tile.id, tile, el, x, y, active: false, mouse, grab: [cx - tile.x, cy - tile.y] };
		if (mode === "resize") beginDrag();
		else if (!mouse) drag.timer = setTimeout(beginDrag, HOLD_MS);
	}

	function beginDrag () {
		if (!drag) return;
		drag.active = true;
		drag.el.classList.add("is-lifted");
		const ghost = document.createElement("div");
		ghost.className = "tile-ghost";
		document.getElementById("tile-map").appendChild(ghost);
		drag.ghost = ghost;
		moveDrag(drag.x, drag.y);
		if (navigator.vibrate) navigator.vibrate(10);
	}

	function moveDrag (px, py) {
		if (!drag || !drag.ghost) return;
		const view = viewName();
		const g = catalog.layouts[view];
		const tiles = tilesOf(view);
		const t = drag.tile;
		const [cx, cy] = cellAt(px, py);
		let next;
		if (drag.mode === "resize") {
			next = { ...t, w: Math.max(1, Math.min(g.cols - t.x, cx - t.x + 1)), h: Math.max(1, Math.min(g.rows - t.y, cy - t.y + 1)) };
		} else {
			next = { ...t, x: Math.max(0, Math.min(g.cols - t.w, cx - drag.grab[0])), y: Math.max(0, Math.min(g.rows - t.h, cy - drag.grab[1])) };
		}
		let ok = C.tileFits(next, solid(tiles), view);
		// held over another filled tile of the same size: the two swap places (a finger is never cell-exact)
		drag.swap = null;
		if (drag.mode === "move") {
			const overEl = document.elementFromPoint(px, py)?.closest(".tile");
			const over = overEl && overEl.dataset.tile !== t.id ? solid(tiles).find((o) => o.id === overEl.dataset.tile) : null;
			if (over && over.w === t.w && over.h === t.h) {
				next = { ...t, x: over.x, y: over.y };
				drag.swap = over.id;
				ok = true;
			}
		}
		drag.next = ok ? next : null;
		const s = drag.ghost.style;
		s.gridColumn = `${next.x + 1} / span ${next.w}`;
		s.gridRow = `${next.y + 1} / span ${next.h}`;
		drag.ghost.classList.toggle("is-blocked", !ok);
	}

	/* Ends a drag; returns true when it was a real drag (so it isn't also a tap). */
	function endDrag () {
		if (!drag) return false;
		const { active, next, swap, id, tile } = drag;
		cancelDrag();
		if (active && next && (next.x !== tile.x || next.y !== tile.y || next.w !== tile.w || next.h !== tile.h)) {
			const view = viewName();
			const tiles = tilesOf(view).map((t) => {
				if (t.id === id) return next;
				if (t.id === swap) return { ...t, x: tile.x, y: tile.y };
				return t;
			})
				// empty tiles (and the mirror zone) it now covers make room
				.filter((t) => t.id === id || t.id === swap || (t.content && t.content !== "zone") || !overlap(t, next));
			setTiles(view, tiles);
			flash(...[id, swap].filter(Boolean));
		}
		return active;
	}

	function cancelDrag () {
		if (!drag) return;
		clearTimeout(drag.timer);
		if (drag.ghost) drag.ghost.remove();
		if (drag.el) drag.el.classList.remove("is-lifted");
		drag = null;
	}

	// touch: holding still starts a move; moving first is a normal scroll. The corner resizes at once.
	app.addEventListener("touchstart", (e) => {
		const el = e.target.closest(".tile");
		if (!el || e.touches.length !== 1) return;
		const t = e.touches[0];
		startDrag(e.target.closest("[data-grip]") ? "resize" : "move", el, t.clientX, t.clientY, false);
	}, { passive: true });
	app.addEventListener("touchmove", (e) => {
		if (!drag || drag.mouse) return;
		const t = e.touches[0];
		if (!drag.active) {
			if (Math.hypot(t.clientX - drag.x, t.clientY - drag.y) > SLOP) cancelDrag();
			return;
		}
		e.preventDefault(); // dragging: keep the page still
		moveDrag(t.clientX, t.clientY);
	}, { passive: false });
	app.addEventListener("touchend", (e) => {
		if (endDrag()) {
			e.preventDefault(); // a finished drag is not a tap
			suppressUntil = Date.now() + 500;
		}
	});
	app.addEventListener("touchcancel", cancelDrag);
	app.addEventListener("contextmenu", (e) => {
		if (e.target.closest(".tile")) e.preventDefault(); // no long-press menu on tiles
	});

	// mouse: a move starts once it moves; the corner resizes
	app.addEventListener("mousedown", (e) => {
		const el = e.target.closest(".tile");
		if (el && e.button === 0) {
			startDrag(e.target.closest("[data-grip]") ? "resize" : "move", el, e.clientX, e.clientY, true);
			if (drag && drag.mode === "resize") e.preventDefault();
		}
	});
	window.addEventListener("mousemove", (e) => {
		if (!drag || !drag.mouse) return;
		if (!drag.active && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > SLOP) beginDrag();
		if (drag && drag.active) moveDrag(e.clientX, e.clientY);
	});
	window.addEventListener("mouseup", () => {
		if (!drag || !drag.mouse) return;
		if (endDrag()) suppressUntil = Date.now() + 500;
		else cancelDrag();
	});

	/* ---------- 09 — Modules: what each module can show and fetch, and how ---------- */

	// MagicMirror's own modules have no description of their own
	const BUILT_IN = {
		alert: "Shows pop-up notices sent by other modules",
		calendar: "Shows appointments from calendar links",
		clock: "Shows the time and date",
		compliments: "Shows a changing line of text",
		helloworld: "Shows a line of text (an example module)",
		newsfeed: "Shows headlines from news feeds",
		updatenotification: "Says when an update is available",
		weather: "Shows current weather or a forecast"
	};

	function modulesCard () {
		if (!data || !data.modules) return "";
		const view = viewName();
		const tiles = C.resolveTiles(state, view);
		// shape -> the built-in widgets that draw it
		const drawnBy = (shape) => Object.values(catalog.widgets).filter((w) => !w.module && (w.needs || []).includes(shape)).map((w) => w.label);
		const placedIn = (name) => tiles
			.filter((t) => t.content && new RegExp(`^module:${name}(:\d+)?$`).test(t.content))
			.map((t) => tileName(t));
		const fact = (label, value) => `<div class="mod-fact"><dt>${label}</dt><dd>${value}</dd></div>`;

		const one = (m) => {
			const used = m.instances.length > 0;
			const shown = m.instances.filter((i) => i.position);
			const desc = m.builtIn ? BUILT_IN[m.name] || "" : m.description;
			const facts = [];
			// fetches
			if (m.offers.length) {
				facts.push(fact("Data", m.offers.map((o) => `${esc(data.shapes[o.shape]?.label || o.shape)} <span class="mod-how">${o.how === "read" ? "MMM-Studio reads it" : "the module hands it over"}</span>`).join("<br>")));
			} else {
				facts.push(fact("Data", "<span class=\"mod-no\">Doesn't share its data</span>"));
			}
			// show as
			if (!m.placeable) {
				facts.push(fact("Show as", "<span class=\"mod-no\">Can't go in a tile (it shows notices)</span>"));
			} else {
				const ways = [];
				if (m.aware) ways.push("Draws itself in the theme");
				else ways.push("Original", "In theme");
				// Native in a tile: MMM-Studio's widget for this module; its data also feeds widgets elsewhere
				const own = C.NATIVE[m.name] && catalog.widgets[C.NATIVE[m.name]];
				const native = own ? [own.label] : [...new Set(m.offers.flatMap((o) => drawnBy(o.shape)))];
				if (native.length) ways.push(`Native: ${native.map(esc).join(", ")}`);
				facts.push(fact("Show as", ways.join(" · ")));
			}
			// where
			if (used) {
				const where = placedIn(m.name);
				const parts = [];
				if (where.length) parts.push(`In a tile: ${where.map(esc).join(", ")}`);
				else if (shown.length) parts.push("Not in a tile");
				if (shown.length < m.instances.length) parts.push(`${m.instances.length - shown.length} without a position (only fetches)`);
				facts.push(fact("Now", `${m.instances.length > 1 ? `${m.instances.length}× in config.js · ` : ""}${parts.join(" · ") || "In config.js"}`));
			} else {
				facts.push(fact("Now", "<span class=\"mod-no\">Installed, not in config.js. Add it there to use it.</span>"));
			}
			let actions = "";
			if (modcfg && modcfg.editable) {
				const entries = modcfg.entries.map((e, i) => [e, i]).filter(([e]) => e.module === m.name);
				actions = entries.length
					? entries.map(([e, i], n) => `<button type="button" class="btn btn-ghost mod-btn" data-entry="${i}">Settings${entries.length > 1 ? ` · ${esc(e.header || (e.position ? e.position.replace(/_/g, " ") : `#${n + 1}`))}` : ""}</button>`).join("")
					: `<button type="button" class="btn btn-ghost mod-btn" data-add-module="${esc(m.name)}">Add to mirror</button>`;
				actions = `<div class="mod-actions">${actions}</div>`;
			}
			return `
				<div class="mod${used ? "" : " is-unused"}">
					<div class="mod-top"><span class="mod-name">${esc(m.name)}</span><span class="mod-tag">${m.builtIn ? "MagicMirror" : "Installed"}</span></div>
					${desc ? `<p class="mod-desc">${esc(desc)}</p>` : ""}
					<dl class="mod-facts">${facts.join("")}</dl>
					${actions}
				</div>`;
		};
		const inUse = data.modules.filter((m) => m.instances.length);
		const unused = data.modules.filter((m) => !m.instances.length);
		return card("09 — Modules", `
			<p class="hint">Every module on this mirror. <b>Original</b>: as the module draws itself. <b>In theme</b>: redrawn in the mirror's fonts and colours. <b>Native</b>: MMM-Studio draws the module's data in its own widgets.</p>
			${modcfg && !modcfg.editable ? `<p class="hint">Changing modules' settings here is off: ${esc(modcfg.reason)}.</p>` : ""}
			<div class="mods">${inUse.map(one).join("")}</div>
			${unused.length ? `<span class="mods-sub">Installed, not in use</span><div class="mods">${unused.map(one).join("")}</div>` : ""}`);
	}

	/* ---------- a module's settings (rewrites config.js, then MagicMirror restarts) ---------- */

	const PROVIDERS = ["openmeteo", "openweathermap", "yr", "smhi", "buienradar", "weathergov", "envcanada", "ukmetofficedatahub", "weatherbit", "weatherapi", "weatherflow", "pirateweather", "fmi"];
	// hand-made fields for MagicMirror's own modules; everything else is under "All settings"
	const SPECS = {
		weather: [
			{ key: "weatherProvider", label: "Weather service", type: "select", options: PROVIDERS.map((x) => [x, x]) },
			{ key: "type", label: "Shows", type: "select", options: [["current", "Now"], ["forecast", "Next days"], ["hourly", "Next hours"]] },
			{ key: "lat", label: "Latitude", type: "number" },
			{ key: "lon", label: "Longitude", type: "number" },
			{ key: "location", label: "Place name", type: "text" },
			{ key: "units", label: "Units", type: "select", options: [["metric", "°C, km/h"], ["imperial", "°F, mph"]] },
			{ key: "apiKey", label: "API key", type: "text", hint: "Only for services that need one (not Open-Meteo)" }
		],
		calendar: [
			{ key: "calendars", label: "Calendars", type: "list", item: [["name", "Name"], ["url", "Link (iCal / .ics)"], ["symbol", "Icon"]], hint: "Google Calendar: settings → your calendar → Secret address in iCal format" },
			{ key: "maximumEntries", label: "How many appointments", type: "number" },
			{ key: "maximumNumberOfDays", label: "Days ahead", type: "number" }
		],
		newsfeed: [
			{ key: "feeds", label: "News feeds", type: "list", item: [["title", "Name"], ["url", "Feed address (RSS)"]] },
			{ key: "showSourceTitle", label: "Show the source", type: "bool" },
			{ key: "showPublishDate", label: "Show when published", type: "bool" }
		],
		clock: [
			{ key: "displayType", label: "Clock", type: "select", options: [["digital", "Digital"], ["analog", "Analog"], ["both", "Both"]] },
			{ key: "displaySeconds", label: "Seconds", type: "bool" },
			{ key: "showDate", label: "Date", type: "bool" },
			{ key: "showWeek", label: "Week number", type: "bool" }
		],
		compliments: [
			{ key: "compliments", label: "Texts per time of day", type: "json" }
		]
	};

	const pinValue = () => {
		const el = document.getElementById("pin");
		if (el && el.value) return el.value;
		try { return sessionStorage.getItem("studio-pin") || ""; } catch { return ""; }
	};

	function openSheetWith (title, sub, body, onClick) {
		closeSheet();
		sheet = document.createElement("div");
		sheet.className = "sheet-wrap";
		sheet.innerHTML = `
			<div class="sheet-scrim" data-close></div>
			<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
				<div class="sheet-handle" aria-hidden="true"></div>
				<div class="sheet-head">
					<div><h2 id="sheet-title">${esc(title)}</h2><span class="hint">${esc(sub)}</span></div>
					<button type="button" class="sheet-close" data-close aria-label="Close">✕</button>
				</div>
				${body}
			</div>`;
		document.body.appendChild(sheet);
		document.body.classList.add("has-sheet");
		requestAnimationFrame(() => sheet && sheet.classList.add("is-open"));
		sheet.addEventListener("click", (e) => {
			if (e.target.closest("[data-close]") && !restarting) return closeSheet();
			onClick(e);
		});
	}

	// a field's type from its default (or current) value
	const typeOf = (v) => (typeof v === "boolean" ? "bool" : typeof v === "number" ? "number" : v !== null && typeof v === "object" ? "json" : "text");
	const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

	function fieldHtml (f, value, def) {
		const id = `mf-${f.key}`;
		const label = esc(f.label || f.key);
		const hint = f.hint ? `<span class="hint">${esc(f.hint)}</span>` : "";
		const attrs = `id="${id}" data-mf="${esc(f.key)}" data-type="${f.type}"`;
		if (f.type === "bool") {
			const on = Boolean(value ?? def);
			return `<button type="button" class="switch" role="switch" aria-checked="${on}" ${attrs}>
				<span class="switch-text"><span>${label}</span>${f.hint ? `<span>${esc(f.hint)}</span>` : ""}</span>
				<span class="track" aria-hidden="true"><span class="knob"></span></span></button>`;
		}
		if (f.type === "select") {
			const cur = value ?? def;
			const opts = f.options.map(([v, t]) => `<option value="${esc(v)}" ${String(cur) === String(v) ? "selected" : ""}>${esc(t)}</option>`).join("");
			const extra = cur !== undefined && cur !== null && !f.options.some(([v]) => String(v) === String(cur)) ? `<option value="${esc(cur)}" selected>${esc(cur)}</option>` : "";
			return `<label class="field" for="${id}"><span>${label}</span><select ${attrs}>${extra}${opts}</select>${hint}</label>`;
		}
		if (f.type === "list") {
			const rows = (Array.isArray(value) ? value : Array.isArray(def) ? def : []).map((item) => listRow(f, item)).join("");
			return `<div class="field"><span>${label}</span><div class="mf-list" ${attrs}>${rows}</div>
				<button type="button" class="btn btn-ghost mf-add" data-list-add="${esc(f.key)}">+ Add</button>${hint}</div>`;
		}
		if (f.type === "json") {
			const v = value !== undefined ? value : def;
			return `<label class="field" for="${id}"><span>${label}</span><textarea rows="5" spellcheck="false" ${attrs}>${esc(JSON.stringify(v ?? null, null, 2))}</textarea>${hint || "<span class=\"hint\">In JSON</span>"}</label>`;
		}
		const ph = def !== undefined && def !== null && def !== "" ? String(def) : "";
		return `<label class="field" for="${id}"><span>${label}</span><input type="${f.type === "number" ? "number" : "text"}" ${f.type === "number" ? "inputmode=\"decimal\" step=\"any\"" : "autocomplete=\"off\""} ${attrs} value="${esc(value ?? "")}" placeholder="${esc(ph)}">${hint}</label>`;
	}

	function listRow (f, item = {}) {
		return `<div class="mf-row">${f.item.map(([k, t]) => `<input type="text" autocomplete="off" data-item="${esc(k)}" placeholder="${esc(t)}" aria-label="${esc(t)}" value="${esc(item[k] ?? "")}">`).join("")}
			<button type="button" class="mf-del" data-list-del aria-label="Remove">✕</button></div>`;
	}

	/* Edit config.js entry `index`, or add `newName` (index null). */
	function openEntrySheet (index, newName) {
		const entry = index === null ? { module: newName } : clone(modcfg.entries[index]);
		const name = entry.module;
		const info = modcfg.modules[name] || { defaults: {} };
		const defs = info.defaults || {};
		const cfg = entry.config || {};
		const spec = info.builtIn && SPECS[name] ? SPECS[name] : [];
		const specKeys = new Set(spec.map((f) => f.key));
		const rest = [...new Set([...Object.keys(defs), ...Object.keys(cfg)])].filter((k) => !specKeys.has(k)).sort();
		const fields = [...spec.map((f) => ({ ...f, main: true })), ...rest.map((k) => ({ key: k, type: typeOf(defs[k] ?? cfg[k]) }))];

		// Under MMM-Studio only modules in a tile are visible, so "where" is a tile.
		// The tile's id for this instance: module:<name>, module:<name>:2, ... (every enabled instance counts)
		const at = index === null ? modcfg.entries.length : index;
		const nth = 1 + modcfg.entries.slice(0, at).filter((e) => e.module === name && !e.disabled).length;
		const contentId = nth === 1 ? `module:${name}` : `module:${name}:${nth}`;
		// the tiles of the layout the map is editing
		const view = viewName();
		const viewTiles = C.resolveTiles(state, view);
		const currentTile = viewTiles.find((t) => t.content === contentId)?.id || "";
		const whereOpts = [
			...viewTiles.filter((t) => t.content !== "zone").map((t) => {
				const other = t.content && t.content !== contentId ? contentLabel(t.content) : "";
				return [t.id, `${tileName(t)} ${t.w}×${t.h}${other ? ` (replaces ${other})` : ""}`];
			}),
			["", "Not on the mirror: runs in the background"]
		];
		const posOpts = [["", "None"], ...modcfg.positions.map((x) => [x, x.replace(/_/g, " ")])];
		const body = `
			<div class="form">
				${name === modcfg.self ? "" : fieldHtml({ key: "__tile", label: "Where on the mirror", type: "select", options: whereOpts, hint: "Only modules in a tile are visible. In the background a module still fetches data for MMM-Studio's own widgets." }, currentTile)}
				${fieldHtml({ key: "__header", label: "Title above it", type: "text" }, entry.header)}
				${spec.length ? spec.map((f) => fieldHtml(f, cfg[f.key], defs[f.key])).join("") : ""}
				<details class="mf-more"><summary>MagicMirror position</summary>
					${fieldHtml({ key: "__position", label: "Position without MMM-Studio", type: "select", options: posOpts, hint: "Only matters if MMM-Studio is switched off. A module in a tile gets one automatically." }, entry.position ?? "")}
				</details>
				${rest.length ? `<details class="mf-more"${spec.length ? "" : " open"}><summary>All settings (${rest.length})</summary>
					${rest.map((k) => fieldHtml({ key: k, type: typeOf(defs[k] ?? cfg[k]) }, cfg[k], defs[k])).join("")}</details>` : ""}
				<p class="hint">Saving rewrites config.js (a backup is kept) and restarts MagicMirror: the mirror is black for a few seconds.</p>
				<p class="hint form-result" id="mf-result" aria-live="polite"></p>
				<div class="actions">
					${index !== null && name !== modcfg.self ? "<button type=\"button\" class=\"btn btn-ghost\" data-remove>Remove</button>" : ""}
					<button type="button" class="btn btn-primary" data-save>${index === null ? "Add and restart" : "Save and restart"}</button>
				</div>
			</div>`;

		const say = (text, bad) => {
			const el = sheet.querySelector("#mf-result");
			el.textContent = text;
			el.classList.toggle("is-bad", Boolean(bad));
		};

		/* The form back into a config.js entry; only changed settings are written. */
		const readEntry = () => {
			const out = { ...entry };
			delete out.position;
			delete out.header;
			let pos = sheet.querySelector('[data-mf="__position"]').value;
			// a module needs a position to have an element MMM-Studio can move into the tile
			const tile = sheet.querySelector('[data-mf="__tile"]')?.value;
			if (tile && !pos) pos = "middle_center";
			if (pos) out.position = pos;
			const head = sheet.querySelector('[data-mf="__header"]').value.trim();
			if (head) out.header = head;
			const next = { ...cfg };
			for (const f of fields) {
				const el = sheet.querySelector(`[data-mf="${CSS.escape(f.key)}"]`);
				if (!el) continue;
				let v;
				if (f.type === "bool") v = el.getAttribute("aria-checked") === "true";
				else if (f.type === "number") v = el.value.trim() === "" ? undefined : Number(el.value);
				else if (f.type === "list") {
					v = [...el.querySelectorAll(".mf-row")].map((row) => {
						const item = {};
						row.querySelectorAll("[data-item]").forEach((i) => { if (i.value.trim()) item[i.dataset.item] = i.value.trim(); });
						return item;
					}).filter((item) => Object.keys(item).length);
				} else if (f.type === "json") {
					try {
						v = JSON.parse(el.value);
					} catch {
						throw new Error(`${f.label || f.key}: not valid JSON`);
					}
				} else v = el.value.trim() === "" ? undefined : el.value;
				if (f.type === "number" && v !== undefined && !Number.isFinite(v)) throw new Error(`${f.label || f.key}: not a number`);
				// a value equal to the module's default isn't written, unless it was there already
				if (v === undefined || (same(v, defs[f.key]) && !(f.key in cfg))) delete next[f.key];
				else next[f.key] = v;
			}
			if (Object.keys(next).length) out.config = next;
			else delete out.config;
			return out;
		};

		// put this module in a tile (or none), in the layout the map is editing; the server merges per layout
		const saveTile = async (tileId) => {
			// into the chosen tile (and out of its old one), as spots or custom tiles, whichever the layout uses
			const patch = tileId ? C.placeContent(server, view, tileId, contentId) : C.placeContent(server, view, currentTile, "");
			const res = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ settings: patch, pin: pinValue() }) });
			const out = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(out.error || `Error ${res.status}`);
			server = C.sanitize(out.settings);
			if (!dirty) state = clone(server);
		};

		const send = async (entries) => {
			try {
				const res = await fetch(MOD_API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ modules: entries, pin: pinValue() }) });
				const out = await res.json().catch(() => ({}));
				if (!res.ok) throw new Error(out.error || `Error ${res.status}`);
				waitForRestart();
			} catch (err) {
				say(err.message === "Failed to fetch" ? "Can't reach the mirror" : err.message, true);
			}
		};

		let armed = false;
		openSheetWith(name, index === null ? "Add to config.js" : entry.header || (entry.position ? entry.position.replace(/_/g, " ") : "In the background"), body, (e) => {
			const sw = e.target.closest(".switch[data-mf]");
			if (sw) return sw.setAttribute("aria-checked", String(sw.getAttribute("aria-checked") !== "true"));
			const add = e.target.closest("[data-list-add]");
			if (add) {
				const f = fields.find((x) => x.key === add.dataset.listAdd);
				sheet.querySelector(`.mf-list[data-mf="${CSS.escape(f.key)}"]`).insertAdjacentHTML("beforeend", listRow(f));
				return;
			}
			const del = e.target.closest("[data-list-del]");
			if (del) return del.closest(".mf-row").remove();
			if (e.target.closest("[data-save]")) {
				let next;
				try {
					next = readEntry();
				} catch (err) {
					return say(err.message, true);
				}
				const entries = clone(modcfg.entries);
				if (index === null) entries.push(next);
				else entries[index] = next;
				say("Saving…");
				const tileEl = sheet.querySelector('[data-mf="__tile"]');
				const tile = tileEl ? tileEl.value : currentTile;
				if (tileEl && tile !== currentTile) {
					// out of its old tile, into the new one
					return saveTile(tile).then(() => send(entries), (err) => say(err.message, true));
				}
				return send(entries);
			}
			const rm = e.target.closest("[data-remove]");
			if (rm) {
				if (!armed) {
					armed = true;
					rm.textContent = "Tap again to remove";
					return;
				}
				say("Removing…");
				const rest = modcfg.entries.filter((_, i) => i !== index);
				return (currentTile ? saveTile("") : Promise.resolve()).then(() => send(rest), (err) => say(err.message, true));
			}
		});
	}

	/* MagicMirror restarts after config.js changed: wait until it answers again. */
	function waitForRestart () {
		restarting = true;
		if (sheet) {
			sheet.querySelector(".sheet").innerHTML = `<div class="restart"><span class="dot warn"></span><h2>Restarting the mirror…</h2>
				<p class="hint">config.js is saved. MagicMirror starts again with the new settings; this takes a few seconds.</p></div>`;
		}
		const started = Date.now();
		const poll = async () => {
			try {
				const res = await fetch(API, { cache: "no-store" });
				if (res.ok && Date.now() - started > 3000) {
					restarting = false;
					closeSheet();
					return load();
				}
			} catch { /* still down */ }
			if (Date.now() - started > 120000) {
				restarting = false;
				if (sheet) sheet.querySelector(".restart h2").textContent = "The mirror didn't come back";
				return;
			}
			setTimeout(poll, 1500);
		};
		setTimeout(poll, 2500);
	}

	function applyBar () {
		let dot = "";
		let text = appliedAt ? `Live on mirror · applied ${appliedAt}` : "Live on mirror";
		if (!online) { dot = " bad"; text = "Mirror offline — changes can't be sent"; }
		else if (message) { dot = " bad"; text = esc(message); }
		else if (dirty) { dot = " warn"; text = "Unsaved changes — not on the mirror yet"; }
		let stored = "";
		try { stored = sessionStorage.getItem("studio-pin") || ""; } catch { /* private mode */ }
		const pin = catalog.pinRequired
			? `<div class="pin"><label for="pin">PIN</label><input id="pin" type="password" inputmode="numeric" autocomplete="off" value="${esc(stored)}"></div>`
			: "";
		return `
			<section class="card apply">
				<div class="status"><span class="dot${dot}"></span><span>${text}</span></div>
				${pin}
				<div class="actions">
					<button type="button" class="btn btn-ghost" data-act="reset">Reset</button>
					<button type="button" class="btn btn-primary" data-act="apply" ${saving || !online ? "disabled" : ""}>${saving ? "Applying…" : "Apply to mirror"}</button>
				</div>
			</section>`;
	}

	/* ---------- events (delegated) ---------- */

	app.addEventListener("click", (e) => {
		const ent = e.target.closest("[data-entry]");
		if (ent) return openEntrySheet(Number(ent.dataset.entry));
		const addMod = e.target.closest("[data-add-module]");
		if (addMod) return openEntrySheet(null, addMod.dataset.addModule);
		const tile = e.target.closest(".tile");
		if (tile) {
			if (Date.now() < suppressUntil) return;
			return openSheet(tile.dataset.tile);
		}
		const free = e.target.closest("[data-cell]");
		if (free) {
			const [x, y] = free.dataset.cell.split(",").map(Number);
			return addTileAt(x, y);
		}
		if (e.target.closest('[data-backup="save"]')) {
			const blob = new Blob([`${JSON.stringify(state, null, 2)}
`], { type: "application/json" });
			const a = document.createElement("a");
			a.href = URL.createObjectURL(blob);
			a.download = `mirror-settings-${new Date().toISOString().slice(0, 10)}.json`;
			a.click();
			setTimeout(() => URL.revokeObjectURL(a.href), 1000);
			return;
		}
		const mp = e.target.closest("[data-map-page]");
		if (mp) {
			mapPage = mp.dataset.mapPage;
			return render();
		}
		if (e.target.closest("[data-page-add]")) {
			const id = C.newPageId(state);
			mapPage = id;
			return change("pages", (state.pages || []).concat({ id, name: `Page ${(state.pages || []).length + 2}`, tiles: {} }));
		}
		const pr = e.target.closest("[data-page-remove]");
		if (pr) {
			if (pr.dataset.armed !== "1") { pr.dataset.armed = "1"; pr.textContent = "Tap again to remove this page"; return; }
			const gone = mapPage;
			mapPage = C.MAIN;
			return change("pages", (state.pages || []).filter((x) => x.id !== gone));
		}
		const md = e.target.closest("[data-mode]");
		if (md) {
			const view = viewName();
			const want = md.dataset.mode;
			if (want === C.modeOf(state, view)) return;
			// the first time Custom: start from the spots as they are now
			if (want === "custom" && !(state.tiles && state.tiles[view])) state = C.applyChange(state, "tiles", { [view]: clone(C.resolveTiles(state, view)) });
			return change("mode", { [view]: want });
		}
		const clr = e.target.closest("[data-clear-map]");
		if (clr) {
			if (clr.dataset.armed !== "1") {
				clr.dataset.armed = "1";
				clr.textContent = "Tap again: remove every tile";
				return;
			}
			return setTiles(viewName(), []);
		}
		const mv = e.target.closest("[data-map-view]");
		if (mv) {
			mapView = mv.dataset.mapView;
			return render();
		}
		const el = e.target.closest("[data-act]");
		if (!el || el.tagName === "INPUT" || el.tagName === "SELECT") return;
		const act = el.dataset.act;
		if (act === "apply") return apply();
		if (act === "reset") {
			// back to the defaults, keeping the layout and slots; not sent until Apply
			state = C.sanitize({ layout: state.layout, mode: state.mode, slots: state.slots, tiles: state.tiles, showAs: state.showAs, bind: state.bind, restyle: state.restyle });
			dirty = JSON.stringify(state) !== JSON.stringify(server);
			return render();
		}
		if (act === "toggle") return change(el.dataset.key, !state[el.dataset.key]);
		change(act, el.dataset.val);
	});

	// sliders and colour pickers: live preview while dragging, full redraw when let go
	app.addEventListener("input", (e) => {
		const el = e.target;
		const act = el.dataset.act;
		if (act === "weight" || act === "width") {
			change(act, Number(el.value), { full: false });
			document.getElementById(`${act}-out`).textContent = el.value;
		} else if (act === "scale") {
			change("scale", Number(el.value) / 100, { full: false });
			document.getElementById("scale-out").textContent = `${el.value}%`;
		} else if (act === "color") {
			change(el.dataset.key, el.value, { full: false });
			app.querySelector(`[data-chip="${el.dataset.key}"]`).style.background = el.value;
			app.querySelector(`[data-hex="${el.dataset.key}"]`).textContent = el.value.toUpperCase();
		}
	});

	app.addEventListener("change", (e) => {
		const el = e.target;
		if (el.matches("[data-page-name], [data-page-time]")) {
			const field = el.matches("[data-page-name]") ? "name" : el.dataset.pageTime;
			return change("pages", (state.pages || []).map((x) => {
				if (x.id !== mapPage) return x;
				const next = { ...x, [field]: el.value };
				if (field !== "name" && !el.value) { delete next.from; delete next.to; } // one end cleared clears both
				return next;
			}));
		}
		if (el.matches("[data-page-rotate]")) return change("pageRotate", Number(el.value));
		if (el.matches("[data-night]")) return change(el.dataset.night, el.value);
		if (el.matches("[data-backup-load]") && el.files[0]) {
			// a saved file: into the preview, not on the mirror until Apply
			const reader = new FileReader();
			reader.onload = () => {
				try {
					state = C.sanitize(JSON.parse(reader.result));
					dirty = JSON.stringify(state) !== JSON.stringify(server);
					message = "";
				} catch {
					message = "That file isn't a mirror settings file";
				}
				render();
			};
			reader.readAsText(el.files[0]);
			return;
		}
		if (["weight", "width", "scale", "color"].includes(el.dataset.act)) render();
	});

	/* ---------- start ---------- */

	load();
	setInterval(() => document.visibilityState === "visible" && load(), 10000);
	setInterval(() => paintPreview(), 15000); // keep the preview clock current
	document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && load());
})();
