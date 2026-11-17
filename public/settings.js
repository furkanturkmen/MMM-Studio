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
	const app = document.getElementById("app");

	let server = null; // settings as saved on the mirror
	let state = null; // settings being edited here
	let catalog = null; // { layouts, widgets, pinRequired }
	let data = null; // { types, shapes, sources } — sources are saved straight away, not with Apply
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
		const before = JSON.stringify([server, online, data]);
		try {
			const [res, srcRes] = await Promise.all([fetch(API, { cache: "no-store" }), fetch(SRC_API, { cache: "no-store" })]);
			if (!res.ok) throw new Error(res.status);
			const body = await res.json();
			if (srcRes.ok) data = await srcRes.json();
			catalog = { layouts: body.layouts, widgets: body.widgets, pinRequired: body.pinRequired };
			server = C.sanitize(body.settings);
			if (!dirty) state = clone(server);
			online = true;
		} catch {
			online = false;
		}
		// only redraw when something changed (a redraw would close an open picker)
		if (JSON.stringify([server, online, data]) !== before || !app.querySelector(".card")) render();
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
		app.innerHTML = [header(), preview(), presets(s), colors(s), fonts(s), labels(s), type(s, theme), style(s), display(s), layout(s), dataCard(), applyBar()].join("");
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
			<button type="button" class="switch" role="switch" aria-checked="${Boolean(s[key])}" data-act="toggle" data-key="${key}">
				<span class="switch-text"><span>${label}</span><span>${hint}</span></span>
				<span class="track" aria-hidden="true"><span class="knob"></span></span>
			</button>`;
		return `
			<section class="card toggles">
				<span class="eyebrow">07 — Display</span>
				${sw("grid", "Grid lines", "Faint column lines behind everything")}
				${sw("night", "Night mode", "Dims everything except the clock")}
				${sw("showZone", "Reflection guide", "Outlines the area kept clear for your face")}
			</section>`;
	}

	/* ---------- 08 — Layout: the map is the editor ---------- */

	// where each slot sits in the map, per layout (CSS grid areas)
	const MAP = {
		portrait: {
			cols: 6,
			rows: "44px 56px 96px 60px 52px 44px 44px",
			areas: ["header header header header header header", "hero hero hero hero hero hero", "el zone zone zone zone er", "hl hl hl hr hr hr", "c1 c1 c2 c2 c3 c3", "band band band band band band", "footer footer footer footer footer footer"]
		},
		// 16 columns: left 5, edges 2 each, a slim zone, right 6, so cells and edges stay tappable on a phone
		landscape: {
			cols: 16,
			rows: "44px 64px 96px 44px 44px",
			areas: [
				"header header header header header header header header header header header header header header header header",
				"hero hero hero hero hero el el zone er er hr hr hr hr hr hr",
				"hl hl hl hl hl el el zone er er c1 c1 c2 c2 c3 c3",
				"band band band band band band band band band band band band band band band band",
				"footer footer footer footer footer footer footer footer footer footer footer footer footer footer footer footer"
			]
		}
	};
	const AREA = { header: "header", hero: "hero", "edge-left": "el", "edge-right": "er", "half-left": "hl", "half-right": "hr", "cell-1": "c1", "cell-2": "c2", "cell-3": "c3", band: "band", footer: "footer" };

	function slotKind (id) {
		return catalog.layouts.portrait.slots.find((x) => x.id === id)?.kind;
	}

	function fits (widget, kind) {
		return !widget || Boolean(catalog.widgets[widget]?.kinds.includes(kind));
	}

	function layout (s) {
		const slots = C.resolveSlots(s);
		const which = s.layout === "landscape" ? "landscape" : "portrait";
		const m = MAP[which];
		const cells = Object.keys(AREA).map((id) => {
			const w = slots[id] && catalog.widgets[slots[id]];
			const name = (SLOT_NAMES[id] || [id])[0];
			return `<button type="button" class="slot${w ? " filled" : ""}" data-slot="${id}" style="grid-area:${AREA[id]}"
				aria-label="${esc(name)}: ${w ? esc(w.label) : "empty"}. Tap to change, hold and drag to swap.">
				<span class="slot-w">${w ? esc(w.label.replace(/ \(MagicMirror\)$/, "")) : "+"}</span>
			</button>`;
		}).join("");
		const areas = m.areas.map((a) => `'${a}'`).join(" ");
		return card("08 — Layout",
			segment("Orientation", "layout", [["auto", "Auto"], ["portrait", "Portrait"], ["landscape", "Landscape"]], s.layout)
			+ `<p class="hint">Tap a slot to choose what goes there. Hold one and drag it onto another to swap them.${s.layout === "auto" ? " Auto follows the screen; the map shows portrait." : ""}</p>`
			+ `<div class="slot-map is-${which}" id="slot-map" style="grid-template-columns:repeat(${m.cols},minmax(0,1fr));grid-template-rows:${m.rows};grid-template-areas:${areas}">
				${cells}<div class="zone" style="grid-area:zone" aria-hidden="true">mirror</div>
			</div>`);
	}

	/* ---------- the picker sheet ---------- */

	let sheet = null;

	function openSheet (slotId) {
		closeSheet();
		const kind = slotKind(slotId);
		const current = C.resolveSlots(state)[slotId];
		const [name, sub] = SLOT_NAMES[slotId] || [slotId, ""];
		const options = Object.entries(catalog.widgets).filter(([, w]) => w.kinds.includes(kind));
		// a module can fill one slot: say where it is now, since picking it moves it here
		const all = C.resolveSlots(state);
		const where = {};
		const fromSlot = {};
		for (const [sid, w] of Object.entries(all)) {
			if (w && w.startsWith("module:") && sid !== slotId) {
				where[w] = (SLOT_NAMES[sid] || [sid])[0];
				fromSlot[w] = sid;
			}
		}
		const item = (id, label, desc, elsewhere) => `
			<button type="button" class="pick" data-pick="${id}" aria-pressed="${current === id}">
				<span class="pick-name">${esc(label)}</span>
				<span class="pick-desc">${esc(desc)}${elsewhere ? ` · <span class="pick-where">now in ${esc(elsewhere)}, moves here</span>` : ""}</span>
			</button>`;
		sheet = document.createElement("div");
		sheet.className = "sheet-wrap";
		sheet.innerHTML = `
			<div class="sheet-scrim" data-close></div>
			<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
				<div class="sheet-handle" aria-hidden="true"></div>
				<div class="sheet-head">
					<div><h2 id="sheet-title">${esc(name)}</h2><span class="hint">${esc(sub)}</span></div>
					<button type="button" class="sheet-close" data-close aria-label="Close">✕</button>
				</div>
				${restyleSwitch(slotId, current)}
				${bindPicker(slotId, current)}
				<div class="picks">
					${options.map(([id, w]) => item(id, w.label, w.desc || "", where[id])).join("")}
					${item("", "Empty", "Leave this spot black")}
				</div>
			</div>`;
		document.body.appendChild(sheet);
		document.body.classList.add("has-sheet");
		requestAnimationFrame(() => sheet && sheet.classList.add("is-open"));
		(sheet.querySelector(".pick[aria-pressed=true]") || sheet.querySelector(".pick")).focus({ preventScroll: true });

		sheet.addEventListener("click", (e) => {
			if (e.target.closest("[data-close]")) return closeSheet(slotId);
			const b = e.target.closest("[data-bind]");
			if (b) {
				// stays open, like the restyle switch
				b.parentElement.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
				change("bind", { [slotId]: { [b.dataset.shape]: b.dataset.bind } });
				return;
			}
			const sw = e.target.closest("[data-restyle]");
			if (sw) {
				// stays open: flip, show the new state, mark unsaved
				const on = sw.getAttribute("aria-checked") !== "true";
				sw.setAttribute("aria-checked", String(on));
				change("restyle", { [slotId]: on });
				return;
			}
			const pick = e.target.closest("[data-pick]");
			if (!pick) return;
			closeSheet(slotId);
			const w = pick.dataset.pick;
			// a module moves: empty the slot it came from, so this slot gets it
			const from = fromSlot[w];
			change("slots", from ? { [slotId]: w, [from]: "" } : { [slotId]: w });
			flash(...(from ? [slotId, from] : [slotId]));
		});
	}

	/* For a module that doesn't draw itself: redraw it in the theme, or leave its own look. */
	function restyleSwitch (slotId, current) {
		const w = current && catalog.widgets[current];
		if (!w || !w.module || w.aware) return "";
		const on = C.restyled(state, slotId);
		return `
			<button type="button" class="switch sheet-switch" role="switch" aria-checked="${on}" data-restyle>
				<span class="switch-text"><span>Restyle in the theme</span><span>Redraws ${esc(w.label)} in the mirror's fonts and colours. Switch off if it looks wrong.</span></span>
				<span class="track" aria-hidden="true"><span class="knob"></span></span>
			</button>`;
	}

	/* For a widget whose data can come from more than one source: which one. */
	function bindPicker (slotId, current) {
		const w = current && catalog.widgets[current];
		if (!w || !w.needs || !data) return "";
		return w.needs.map((shape) => {
			const list = data.sources.filter((x) => x.shape === shape);
			if (list.length < 2) return "";
			const chosen = C.boundSource(state, slotId, shape, data.sources);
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
		if (returnTo) document.querySelector(`.slot[data-slot="${returnTo}"]`)?.focus({ preventScroll: true });
	}

	document.addEventListener("keydown", (e) => {
		if (e.key === "Escape" && sheet) closeSheet();
	});

	/* a short highlight on slots that just changed */
	function flash (...ids) {
		requestAnimationFrame(() => ids.forEach((id) => {
			const el = document.querySelector(`.slot[data-slot="${id}"]`);
			if (!el) return;
			el.classList.add("is-changed");
			setTimeout(() => el.classList.remove("is-changed"), 700);
		}));
	}

	/* ---------- hold and drag to swap ---------- */

	const HOLD_MS = 350;
	const SLOP = 8; // px a finger may move before the hold counts as a scroll
	let drag = null; // { from, el, ghost, over, timer, x, y, active, mouse }
	let suppressClick = false;

	function slotAt (x, y) {
		const el = document.elementFromPoint(x, y);
		return el && el.closest ? el.closest(".slot") : null;
	}

	function startHold (slotEl, x, y) {
		cancelDrag();
		drag = { from: slotEl.dataset.slot, el: slotEl, x, y, active: false };
		drag.timer = setTimeout(beginDrag, HOLD_MS);
	}

	function beginDrag () {
		if (!drag) return;
		drag.active = true;
		drag.el.classList.add("is-lifted");
		const ghost = drag.el.cloneNode(true);
		ghost.className = "slot filled ghost";
		ghost.removeAttribute("style");
		ghost.style.width = `${Math.min(160, drag.el.offsetWidth)}px`;
		document.body.appendChild(ghost);
		drag.ghost = ghost;
		moveGhost(drag.x, drag.y);
		if (navigator.vibrate) navigator.vibrate(10);
	}

	function moveGhost (x, y) {
		if (!drag || !drag.ghost) return;
		drag.ghost.style.transform = `translate(${x - drag.ghost.offsetWidth / 2}px, ${y - 56}px)`;
		document.querySelectorAll(".slot.is-target, .slot.is-blocked").forEach((el) => el.classList.remove("is-target", "is-blocked"));
		drag.over = null;
		const over = slotAt(x, y);
		const id = over && over.dataset.slot;
		if (id && id !== drag.from) {
			const slots = C.resolveSlots(state);
			const ok = fits(slots[drag.from], slotKind(id)) && fits(slots[id], slotKind(drag.from));
			over.classList.add(ok ? "is-target" : "is-blocked");
			if (ok) drag.over = id;
		}
	}

	/* Ends a drag; returns true when it was a real drag (so it isn't also a tap). */
	function endDrag () {
		if (!drag) return false;
		const { active, from, over } = drag;
		cancelDrag();
		if (active && over) {
			const slots = C.resolveSlots(state);
			change("slots", { [from]: slots[over], [over]: slots[from] });
			flash(from, over);
		}
		return active;
	}

	function cancelDrag () {
		if (!drag) return;
		clearTimeout(drag.timer);
		if (drag.ghost) drag.ghost.remove();
		if (drag.el) drag.el.classList.remove("is-lifted");
		document.querySelectorAll(".slot.is-target, .slot.is-blocked").forEach((el) => el.classList.remove("is-target", "is-blocked"));
		drag = null;
	}

	// touch: holding still starts the drag; moving first is a normal scroll
	app.addEventListener("touchstart", (e) => {
		const el = e.target.closest(".slot");
		if (el && e.touches.length === 1) startHold(el, e.touches[0].clientX, e.touches[0].clientY);
	}, { passive: true });
	app.addEventListener("touchmove", (e) => {
		if (!drag) return;
		const t = e.touches[0];
		if (!drag.active) {
			if (Math.hypot(t.clientX - drag.x, t.clientY - drag.y) > SLOP) cancelDrag();
			return;
		}
		e.preventDefault(); // dragging: keep the page still
		moveGhost(t.clientX, t.clientY);
	}, { passive: false });
	app.addEventListener("touchend", (e) => {
		if (endDrag()) e.preventDefault(); // a finished drag is not a tap
	});
	app.addEventListener("touchcancel", cancelDrag);
	app.addEventListener("contextmenu", (e) => {
		if (e.target.closest(".slot")) e.preventDefault(); // no long-press menu on slots
	});

	// mouse: dragging starts as soon as it moves
	app.addEventListener("mousedown", (e) => {
		const el = e.target.closest(".slot");
		if (el && e.button === 0) drag = { from: el.dataset.slot, el, x: e.clientX, y: e.clientY, active: false, mouse: true };
	});
	window.addEventListener("mousemove", (e) => {
		if (!drag || !drag.mouse) return;
		if (!drag.active && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > SLOP) beginDrag();
		if (drag && drag.active) moveGhost(e.clientX, e.clientY);
	});
	window.addEventListener("mouseup", () => {
		if (!drag || !drag.mouse) return;
		if (endDrag()) suppressClick = true;
	});

	/* ---------- 09 — Data: where the widgets' information comes from ---------- */

	function summary (shape, d) {
		if (!d) return "";
		switch (shape) {
			case "weather": return `${d.temp}° · ${d.text}`;
			case "events": return `${d.events.length} event${d.events.length === 1 ? "" : "s"} coming`;
			case "headlines": return `${d.items.length} headlines`;
			case "services": return `${d.up} of ${d.total} up`;
			case "host": return `load ${d.load.toFixed(1)} · memory ${Math.round(d.memUsed * 100)}%`;
			case "media": return d.playing ? `playing ${d.playing.title}` : "nothing playing";
			case "transfers": return `${d.active.length} downloading`;
			case "upcoming": return `${d.items.length} coming`;
			case "metric": return `${d.value}${d.unit ? ` ${d.unit}` : ""}`;
			default: return "works";
		}
	}

	function dataCard () {
		if (!data) return "";
		const rows = data.sources.map((x) => {
			const type = x.type === "module" ? "From the MagicMirror module" : data.types[x.type]?.label || x.type;
			const bad = x.missing?.length ? `missing ${x.missing.join(", ")}` : x.status?.error ? x.status.error : "";
			return `<button type="button" class="src" data-src="${esc(x.id)}" ${x.type === "module" ? "disabled" : ""}>
				<span class="src-top"><span class="src-name">${esc(x.label)}</span><span class="src-shape">${esc(data.shapes[x.shape]?.label || x.shape)}</span></span>
				<span class="src-desc">${esc(type)}${bad ? ` · <span class="src-bad">${esc(bad)}</span>` : ""}</span>
			</button>`;
		}).join("");
		return card("09 — Data", `
			<p class="hint">Where the widgets get their information. Changes here are saved straight away.</p>
			<div class="srcs">${rows}</div>
			<button type="button" class="btn btn-ghost src-add" data-src-add>+ Add a source</button>`);
	}

	const pinValue = () => {
		const el = document.getElementById("pin");
		if (el && el.value) return el.value;
		try { return sessionStorage.getItem("studio-pin") || ""; } catch { return ""; }
	};

	async function post (url, body) {
		const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, pin: pinValue() }) });
		const out = await res.json().catch(() => ({}));
		if (!res.ok) throw new Error(out.error || `Error ${res.status}`);
		return out;
	}

	const slug = (s) => String(s).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 28) || "source";
	function uniqueId (base) {
		const taken = new Set(data.sources.map((x) => x.id));
		let id = slug(base);
		for (let n = 2; taken.has(id); n++) id = `${slug(base).slice(0, 26)}-${n}`;
		return id;
	}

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
			if (e.target.closest("[data-close]")) return closeSheet();
			onClick(e);
		});
	}

	/* Step 1 of adding: pick a type. */
	function openTypePicker () {
		const picks = Object.entries(data.types).map(([id, t]) => `
			<button type="button" class="pick" data-type="${esc(id)}">
				<span class="pick-name">${esc(t.label)}</span>
				<span class="pick-desc">${esc(t.desc)} · ${esc(data.shapes[t.shape]?.label || t.shape)}</span>
			</button>`).join("");
		openSheetWith("Add a source", "What kind of information?", `<div class="picks">${picks}</div>`, (e) => {
			const t = e.target.closest("[data-type]");
			if (t) openSourceSheet(null, t.dataset.type);
		});
	}

	/* Edit (or, with no id, add) a source: its fields, Test, Save, Delete. */
	function openSourceSheet (id, newType) {
		const src = id ? data.sources.find((x) => x.id === id) : { id: null, type: newType, label: data.types[newType].label, options: {} };
		const type = data.types[src.type];
		const field = (key, f) => {
			const v = src.options[key];
			const ph = f.default !== undefined ? String(f.default) : "";
			const hint = [f.hint, ph.startsWith("env:") ? `Empty uses ${ph.slice(4)} from the server's environment` : ""].filter(Boolean).join(". ");
			let input;
			if (f.type === "list") input = `<textarea id="f-${key}" rows="3" data-field="${key}">${esc((v || []).join("\n"))}</textarea>`;
			else if (f.type === "number") input = `<input id="f-${key}" type="number" inputmode="decimal" step="any" data-field="${key}" value="${v ?? ""}" placeholder="${esc(ph)}">`;
			else if (f.type === "secret") input = `<input id="f-${key}" type="password" autocomplete="off" data-field="${key}" value="${esc(v ?? "")}" placeholder="${v ? "saved" : ph.startsWith("env:") ? "" : esc(ph)}">`;
			else input = `<input id="f-${key}" type="${f.type === "url" ? "url" : "text"}" autocomplete="off" data-field="${key}" value="${esc(v ?? "")}" placeholder="${ph.startsWith("env:") ? "" : esc(ph)}">`;
			return `<label class="field" for="f-${key}"><span>${esc(f.label)}${f.required && !ph ? " *" : ""}</span>${input}${hint ? `<span class="hint">${esc(hint)}</span>` : ""}</label>`;
		};
		const body = `
			<div class="form">
				<label class="field" for="f-label"><span>Name</span><input id="f-label" type="text" data-label value="${esc(src.label)}"></label>
				${Object.entries(type.fields).map(([k, f]) => field(k, f)).join("")}
				<p class="hint form-result" id="src-result" aria-live="polite"></p>
				<div class="actions">
					${id ? "<button type=\"button\" class=\"btn btn-ghost\" data-delete>Delete</button>" : ""}
					<button type="button" class="btn btn-ghost" data-test>Test</button>
					<button type="button" class="btn btn-primary" data-save>${id ? "Save" : "Add"}</button>
				</div>
			</div>`;
		const read = () => {
			const options = {};
			for (const el of sheet.querySelectorAll("[data-field]")) {
				const f = type.fields[el.dataset.field];
				if (el.value.trim() === "") continue;
				options[el.dataset.field] = f.type === "list" ? el.value.split("\n").map((x) => x.trim()).filter(Boolean) : f.type === "number" ? Number(el.value) : el.value.trim();
			}
			const label = sheet.querySelector("[data-label]").value.trim() || type.label;
			return { id: id || uniqueId(label), type: src.type, label, options };
		};
		const say = (text, bad) => {
			const el = sheet.querySelector("#src-result");
			el.textContent = text;
			el.classList.toggle("is-bad", Boolean(bad));
		};
		const serverList = () => data.sources.filter((x) => x.type !== "module").map(({ id: i, type: t, label, options }) => ({ id: i, type: t, label, options }));
		let armed = false;
		openSheetWith(id ? src.label : `New: ${type.label}`, data.shapes[type.shape]?.label || "", body, async (e) => {
			if (e.target.closest("[data-test]")) {
				say("Testing…");
				try {
					const r = await post(`${SRC_API}/test`, { source: read() });
					say(r.error ? `Didn't work: ${r.error}` : `Works · ${summary(type.shape, r.data)}`, r.error);
				} catch (err) {
					say(err.message, true);
				}
			} else if (e.target.closest("[data-save]")) {
				const next = read();
				const list = serverList();
				const i = list.findIndex((x) => x.id === next.id);
				if (i === -1) list.push(next);
				else list[i] = next;
				try {
					data.sources = (await post(SRC_API, { sources: list })).sources;
					closeSheet();
					render();
				} catch (err) {
					say(err.message, true);
				}
			} else if (e.target.closest("[data-delete]")) {
				const btn = e.target.closest("[data-delete]");
				if (!armed) {
					// a second tap deletes; no browser dialog
					armed = true;
					btn.textContent = "Tap again to delete";
					return;
				}
				try {
					data.sources = (await post(SRC_API, { sources: serverList().filter((x) => x.id !== id) })).sources;
					closeSheet();
					render();
				} catch (err) {
					say(err.message, true);
				}
			}
		});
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
		const src = e.target.closest("[data-src]");
		if (src) return openSourceSheet(src.dataset.src);
		if (e.target.closest("[data-src-add]")) return openTypePicker();
		const slot = e.target.closest(".slot");
		if (slot) {
			if (suppressClick) { suppressClick = false; return; }
			return openSheet(slot.dataset.slot);
		}
		const el = e.target.closest("[data-act]");
		if (!el || el.tagName === "INPUT" || el.tagName === "SELECT") return;
		const act = el.dataset.act;
		if (act === "apply") return apply();
		if (act === "reset") {
			// back to the defaults, keeping the layout and slots; not sent until Apply
			state = C.sanitize({ layout: state.layout, slots: state.slots, bind: state.bind, restyle: state.restyle });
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
		if (["weight", "width", "scale", "color"].includes(el.dataset.act)) render();
	});

	/* ---------- start ---------- */

	load();
	setInterval(() => document.visibilityState === "visible" && load(), 10000);
	setInterval(() => paintPreview(), 15000); // keep the preview clock current
	document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && load());
})();
