/* global StudioCore */
/*
 * editor.js — edit the layout on the mirror itself (mouse now, touch later).
 *
 * Into edit mode: hold the screen (like a phone's home screen), or the
 * settings button top right that shows while the mouse moves, or press E.
 * Every tile is then outlined with its own settings button: drag a tile to
 * move it, drag its corner to resize it, its button (or a click) opens its
 * settings in the side panel; click an empty spot to add a tile. Changes show live on a draft; Done saves (STUDIO_SAVE), Cancel throws
 * the draft away. Esc cancels, Ctrl+Z undoes, Delete removes the selected tile.
 *
 * Uses the same rules as the phone page (lib/studio-core.js): tiles snap to
 * cells, filled tiles block, empty tiles and the mirror zone make room.
 */
(function (root) {
	"use strict";

	const C = () => root.StudioCore;
	const clone = (o) => JSON.parse(JSON.stringify(o));
	const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));
	const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
	const solid = (tiles) => tiles.filter((t) => t.content && t.content !== "zone");
	const SLOP = 6; // px before a press becomes a drag

	function Editor (studio) {
		this.s = studio;
		this.active = false;
		this.undoStack = [];
		this.selected = null;
		this.drag = null;
		this.tab = "layout"; // the panel without a tile: "layout" or "theme"
		this.buildButton();
	}

	/* ---------- the Edit button: only while the mouse moves ---------- */

	const GEAR = "<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm7.4-2.5.1-1-.1-1 2.1-1.6-2-3.5-2.5 1a7.6 7.6 0 0 0-1.7-1L15 3.3h-4l-.4 2.6a7.6 7.6 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11l-.1 1 .1 1-2.1 1.6 2 3.5 2.5-1c.5.4 1.1.7 1.7 1l.4 2.6h4l.4-2.6c.6-.3 1.2-.6 1.7-1l2.5 1 2-3.5-2.1-1.6Z\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linejoin=\"round\"/></svg>";
	const HOLD_MS = 600;

	Editor.prototype.buildButton = function () {
		const btn = document.createElement("button");
		btn.type = "button";
		btn.className = "mms-edit-btn";
		btn.setAttribute("aria-label", "Edit the layout");
		btn.innerHTML = GEAR;
		btn.addEventListener("click", () => this.open());
		document.body.appendChild(btn);
		this.button = btn;
		let timer = null;
		window.addEventListener("mousemove", () => {
			if (this.active || this.s.settings.editLock) return;
			btn.classList.add("is-shown");
			clearTimeout(timer);
			timer = setTimeout(() => btn.classList.remove("is-shown"), 3000);
		});
		// hold the screen (finger or mouse) to edit, like a phone's home screen
		let hold = null;
		const cancelHold = () => {
			clearTimeout(hold?.timer);
			hold = null;
		};
		window.addEventListener("pointerdown", (e) => {
			if (this.active || e.target.closest(".mms-edit-btn")) return;
			hold = { x: e.clientX, y: e.clientY, timer: setTimeout(() => { hold = null; this.open(); }, HOLD_MS) };
		});
		window.addEventListener("pointermove", (e) => {
			if (hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 10) cancelHold();
		});
		window.addEventListener("pointerup", cancelHold);
		window.addEventListener("pointercancel", cancelHold);
		window.addEventListener("keydown", (e) => {
			if (e.target.closest && e.target.closest("input, textarea, select")) return;
			if (!this.active && (e.key === "e" || e.key === "E")) return this.open();
			if (!this.active) return;
			if (e.key === "Escape") this.close(false);
			else if ((e.key === "z" || e.key === "Z") && (e.ctrlKey || e.metaKey)) { e.preventDefault(); this.undo(); }
			else if ((e.key === "Delete" || e.key === "Backspace") && this.selected && this.custom()) this.removeTile(this.selected);
		});
	};

	/* A short message on the mirror. */
	Editor.prototype.toast = function (text) {
		this.toastEl?.remove();
		const el = document.createElement("div");
		el.className = "mms-edit-toast";
		el.textContent = text;
		document.body.appendChild(el);
		this.toastEl = el;
		setTimeout(() => el.remove(), 3500);
	};

	/* ---------- open, close, change ---------- */

	Editor.prototype.open = function () {
		if (this.active) return;
		// locked from the phone page: say so instead
		if (this.s.settings.editLock) return this.toast("Editing is locked. Unlock it on the phone page (07 — Display).");
		this.active = true;
		this.base = clone(this.s.settings);
		this.draft = clone(this.s.settings);
		this.undoStack = [];
		this.selected = null;
		this.button.classList.remove("is-shown");
		document.body.classList.add("mms-editing");
		this.buildChrome();
		this.s.render();
		this.attach();
	};

	Editor.prototype.close = function (save) {
		if (!this.active) return;
		this.active = false;
		document.body.classList.remove("mms-editing");
		this.chrome?.remove();
		this.chrome = null;
		this.layer?.remove();
		if (save) {
			const pin = this.pin || "";
			this.s.sendSocketNotification("STUDIO_SAVE", { settings: this.draft, pin });
			this.s.settings = this.draft; // the server confirms with STUDIO_SETTINGS
		} else {
			this.s.settings = this.pending || this.base; // a change made elsewhere meanwhile wins over the old base
		}
		this.pending = null;
		this.s.layoutKey = "";
		this.s.render();
	};

	/* The layout being edited: the one on screen. */
	Editor.prototype.view = function () {
		return this.s.currentLayout();
	};

	/* The page being edited: the one on screen. */
	Editor.prototype.page = function () {
		return this.s.pageId;
	};

	Editor.prototype.custom = function () {
		return C().modeOf(this.draft, this.view(), this.page()) === "custom";
	};

	Editor.prototype.tiles = function () {
		return clone(C().resolveTiles(this.draft, this.view(), this.page()));
	};

	/* Apply a change to the draft (live on screen), keeping the step for Undo. */
	Editor.prototype.change = function (key, value) {
		this.undoStack.push(clone(this.draft));
		if (this.undoStack.length > 50) this.undoStack.shift();
		this.draft = C().applyChange(this.draft, key, value);
		this.show();
	};

	Editor.prototype.setTiles = function (tiles) {
		const [key, value] = C().tilesChange(this.draft, this.view(), this.page(), tiles);
		this.change(key, value);
	};

	Editor.prototype.undo = function () {
		if (!this.undoStack.length) return;
		this.draft = this.undoStack.pop();
		this.show();
	};

	Editor.prototype.show = function () {
		this.s.settings = this.draft;
		this.s.render();
		this.attach();
		this.renderPanel();
	};

	/* ---------- the chrome: toolbar and side panel (outside the scaled canvas) ---------- */

	Editor.prototype.buildChrome = function () {
		const el = document.createElement("div");
		el.className = "mms-edit-chrome";
		el.innerHTML = `
			<div class="mms-edit-bar" role="toolbar" aria-label="Edit layout">
				<span class="mms-edit-title"></span>
				<button type="button" data-ed="undo">Undo</button>
				<button type="button" data-ed="cancel">Cancel</button>
				${this.s.config.settingsPin ? "<input type=\"password\" inputmode=\"numeric\" placeholder=\"PIN\" aria-label=\"PIN\" data-ed-pin>" : ""}
				<button type="button" class="is-primary" data-ed="done">Done</button>
			</div>
			<aside class="mms-edit-panel" aria-label="Tile"></aside>`;
		document.body.appendChild(el);
		this.chrome = el;
		el.addEventListener("input", (e) => {
			if (e.target.matches("[data-ed-pin]")) this.pin = e.target.value;
		});
		el.addEventListener("click", (e) => this.onPanelClick(e));
		const valueOf = (t) => {
			if (t.matches("[data-ed-range]")) {
				const k = t.dataset.edRange;
				return [k, k === "scale" ? Number(t.value) / 100 : Number(t.value)];
			}
			if (t.matches("[data-ed-color]")) return [t.dataset.edColor, t.value];
			if (t.matches("[data-ed-night]")) return [t.dataset.edNight, t.value];
			if (t.matches("[data-ed-select]")) return [t.dataset.edSelect, t.dataset.edSelect === "pageRotate" ? Number(t.value) : t.value];
			if (t.matches("[data-ed-pagename], [data-ed-pagetime]")) {
				const id = this.page();
				const field = t.matches("[data-ed-pagename]") ? "name" : t.dataset.edPagetime;
				return ["pages", (this.draft.pages || []).map((x) => {
					if (x.id !== id) return x;
					const next = Object.assign({}, x, { [field]: t.value });
					// a time needs both ends; one cleared clears the other
					if (field !== "name" && !t.value) { delete next.from; delete next.to; }
					return next;
				})];
			}
			if (t.matches("[data-ed-taccent]") && this.selected) return ["tileStyle", { [this.selected]: { accent: t.value } }];
			return null;
		};
		el.addEventListener("input", (e) => {
			const kv = valueOf(e.target);
			if (!kv || e.target.matches("select, [data-ed-pagename], [data-ed-pagetime], [data-ed-night]")) return;
			// live, without a step for Undo each time; the "change" when let go makes that one step
			if (!this.live) {
				this.live = true;
				this.undoStack.push(clone(this.draft));
			}
			this.draft = C().applyChange(this.draft, kv[0], kv[1]);
			this.s.settings = this.draft;
			this.s.render();
			this.attach();
			const out = e.target.closest("label")?.querySelector("output, code");
			if (out) out.textContent = e.target.matches("[data-ed-range=scale]") ? `${e.target.value}%` : e.target.type === "color" ? e.target.value.toUpperCase() : e.target.value;
		});
		el.addEventListener("change", (e) => {
			const kv = valueOf(e.target);
			if (!kv) return;
			if (this.live) {
				this.live = false;
				this.draft = C().applyChange(this.draft, kv[0], kv[1]);
				return this.show();
			}
			this.change(kv[0], kv[1]);
		});
		this.renderPanel();
	};

	Editor.prototype.renderPanel = function () {
		if (!this.chrome) return;
		const view = this.view();
		const pg = C().pageOf(this.draft, this.page());
		this.chrome.querySelector(".mms-edit-title").textContent = `Editing · ${pg ? pg.name : "Main page"} · ${view === "landscape" ? "Landscape" : "Portrait"}${pg ? "" : ` · ${this.custom() ? "Custom" : "Poster spots"}`}`;
		this.chrome.querySelector("[data-ed=undo]").disabled = !this.undoStack.length;
		const panel = this.chrome.querySelector(".mms-edit-panel");
		const tile = this.selected && this.tiles().find((t) => t.id === this.selected);
		const key = tile ? `tile:${tile.id}` : this.tab;
		const top = this.panelKey === key ? panel.scrollTop : 0;
		this.panelKey = key;
		const tabs = `<div class="mms-edit-seg mms-edit-tabs" role="tablist">
			<button type="button" role="tab" data-ed-tab="layout" aria-selected="${this.tab === "layout"}" aria-pressed="${this.tab === "layout"}">Layout</button>
			<button type="button" role="tab" data-ed-tab="theme" aria-selected="${this.tab === "theme"}" aria-pressed="${this.tab === "theme"}">Theme</button></div>`;
		panel.innerHTML = tile ? this.tilePanel(tile) : tabs + (this.tab === "theme" ? this.themePanel() : this.layoutPanel());
		panel.scrollTop = top;
	};

	Editor.prototype.catalog = function () {
		const widgets = Object.entries(C().WIDGETS).filter(([, w]) => w.kinds.indexOf("line") === -1);
		// MagicMirror's config is a global binding in the browser, not a window property
		const cfg = typeof config !== "undefined" ? config : {}; // eslint-disable-line no-undef
		const modules = Object.entries(C().placeableModules(cfg.modules));
		return { widgets, modules, all: Object.assign({}, C().WIDGETS, Object.fromEntries(modules)) };
	};

	Editor.prototype.label = function (content) {
		if (!content) return "Empty";
		const w = this.catalog().all[content];
		return w ? w.label : content.replace(/^module:/, "");
	};

	Editor.prototype.layoutPanel = function () {
		const custom = this.custom();
		const pages = this.draft.pages || [];
		const pg = C().pageOf(this.draft, this.page());
		const pageBtn = (id, name) => `<button type="button" class="mms-edit-pick" data-ed-page="${id}" aria-pressed="${this.page() === id}"><span>${esc(name)}</span></button>`;
		const pageSection = `
			<h3>Pages</h3>
			<div class="mms-edit-picks">${pageBtn(C().MAIN, "Main page")}${pages.map((x) => pageBtn(x.id, x.name + (x.from ? ` · ${x.from}–${x.to}` : ""))).join("")}</div>
			${pages.length < 8 ? "<button type=\"button\" class=\"mms-edit-wide\" data-ed=\"page-add\">Add a page</button>" : ""}
			${pg ? `
				<label class="mms-edit-select"><span>Name</span><input type="text" maxlength="30" value="${esc(pg.name)}" data-ed-pagename></label>
				<span class="mms-edit-sub">Show by itself</span>
				<div class="mms-edit-times"><input type="time" value="${pg.from || ""}" data-ed-pagetime="from" aria-label="From"><span>to</span><input type="time" value="${pg.to || ""}" data-ed-pagetime="to" aria-label="To"></div>
				<p class="mms-edit-hint">Leave empty to show it only when you swipe to it.</p>
				<button type="button" class="mms-edit-wide is-danger" data-ed="page-remove">Remove this page</button>` : ""}
			${pages.length ? `<label class="mms-edit-select"><span>Turn the page by itself</span><select data-ed-select="pageRotate">
				${[[0, "Never"], [15, "Every 15 seconds"], [30, "Every 30 seconds"], [60, "Every minute"], [300, "Every 5 minutes"]].map(([v, t]) => `<option value="${v}" ${Number(this.draft.pageRotate) === v ? "selected" : ""}>${t}</option>`).join("")}
			</select></label>
			<p class="mms-edit-hint">Swipe sideways (or drag with the mouse, or the arrow keys) to turn the page yourself.</p>` : ""}`;
		if (pg) {
			return `${pageSection}
			<h3>This page</h3>
			<p class="mms-edit-hint">Drag a tile to move it, drag its corner to resize it, click it to choose what's in it. Click an empty spot to add a tile.</p>
			<button type="button" class="mms-edit-wide" data-ed="clear">Start from an empty screen</button>
			<p class="mms-edit-keys">Esc cancel · Ctrl+Z undo · Delete removes the selected tile</p>`;
		}
		return `${pageSection}
			<h3>Main page</h3>
			<p class="mms-edit-hint">${custom
				? "Drag a tile to move it, drag its corner to resize it, click it to choose what's in it. Click an empty spot to add a tile."
				: "Poster spots: the design's fixed layout. Click a spot to choose what's in it. Switch to Custom to move, resize, add or remove tiles."}</p>
			<div class="mms-edit-seg" role="group" aria-label="Arrangement">
				<button type="button" data-ed-mode="template" aria-pressed="${!custom}">Poster spots</button>
				<button type="button" data-ed-mode="custom" aria-pressed="${custom}">Custom</button>
			</div>
			${custom ? "<button type=\"button\" class=\"mms-edit-wide\" data-ed=\"clear\">Start from an empty screen</button>" : ""}
			<p class="mms-edit-keys">Esc cancel · Ctrl+Z undo · Delete removes the selected tile</p>`;
	};

	/* The theme, as on the phone page: presets, colours, fonts, type, style, display. */
	Editor.prototype.themePanel = function () {
		const T = root.MirrorTheme;
		const theme = T.resolveTheme(this.draft, C().LAYOUTS[this.view()].surface);
		const st = theme.settings;
		const seg = (key, opts) => `<div class="mms-edit-seg">${opts.map(([v, t]) => `<button type="button" data-ed-set="${key}" data-val="${v}" aria-pressed="${String(st[key]) === v}">${t}</button>`).join("")}</div>`;
		const toggle = (key, label, hint) => `<button type="button" class="mms-edit-toggle" data-ed-toggle="${key}" aria-pressed="${Boolean(st[key])}">
			<span><b>${label}</b><small>${hint}</small></span><i aria-hidden="true"></i></button>`;
		const range = (key, label, min, max, stepV, val, out, locked) => `<label class="mms-edit-range"><span>${label}<output>${out}</output></span>
			<input type="range" min="${min}" max="${max}" step="${stepV}" value="${val}" data-ed-range="${key}" ${locked ? "disabled" : ""}></label>`;
		return `
			<h3>Preset</h3>
			<div class="mms-edit-presets">${Object.keys(T.PRESETS).map((n) => {
				const p = T.PRESETS[n];
				return `<button type="button" data-ed-set="preset" data-val="${esc(n)}" aria-pressed="${st.preset === n}" style="background:${p.background};color:${p.text}">
					<i style="background:${p.accent}"></i>${esc(n)}</button>`;
			}).join("")}</div>
			<h3>Colours</h3>
			${[["accent", "Accent"], ["background", "Background"], ["text", "Text"], ["muted", "Muted text"], ["lines", "Lines"]].map(([k, t]) => `
				<label class="mms-edit-color"><input type="color" value="${st[k]}" data-ed-color="${k}"><span>${t}</span><code>${String(st[k]).toUpperCase()}</code></label>`).join("")}
			<p class="mms-edit-hint">Keep the background black on a mirror: any other colour shows through the glass.</p>
			<h3>Fonts</h3>
			<label class="mms-edit-select"><span>Clock &amp; headlines</span><select data-ed-select="displayFont">${Object.keys(T.FONTS).map((f) => `<option ${st.displayFont === f ? "selected" : ""}>${esc(f)}</option>`).join("")}</select></label>
			<label class="mms-edit-select"><span>Labels</span><select data-ed-select="monoFont">${Object.keys(T.LABEL_FONTS).map((f) => `<option ${st.monoFont === f ? "selected" : ""}>${esc(f)}</option>`).join("")}</select></label>
			<h3>Type</h3>
			${range("weight", "Weight", 300, 900, 100, st.weight, theme.weightLocked ? "Fixed" : st.weight, theme.weightLocked)}
			${range("width", "Width", 62, 100, 1, st.width, theme.widthLocked ? "—" : st.width, theme.widthLocked)}
			${range("scale", "Clock size", 70, 115, 5, Math.round(st.scale * 100), `${Math.round(st.scale * 100)}%`)}
			<h3>Style</h3>
			<span class="mms-edit-sub">Minutes</span>${seg("minutes", [["outline", "Outline"], ["solid", "Solid"], ["italic", "Italic"]])}
			<span class="mms-edit-sub">Corners</span>${seg("corners", [["square", "Square"], ["round", "Round"]])}
			<span class="mms-edit-sub">Clock</span>${seg("clockFormat", [["24h", "24-hour"], ["12h", "12-hour"]])}
			<h3>Display</h3>
			${toggle("grid", "Grid lines", "Faint column lines behind everything")}
			${toggle("night", "Night mode", "Dims everything except the clock")}
			<span class="mms-edit-sub">Night mode by itself</span>
			<div class="mms-edit-times"><input type="time" value="${this.draft.nightFrom || ""}" data-ed-night="nightFrom" aria-label="From"><span>to</span><input type="time" value="${this.draft.nightTo || ""}" data-ed-night="nightTo" aria-label="To"></div>
			${toggle("showZone", "Reflection guide", "Outlines the mirror zone")}`;
	};

	/* A tile's own look on top of the theme. */
	Editor.prototype.stylePanel = function (tile) {
		const st = (this.draft.tileStyle || {})[tile.id] || {};
		const accent = st.accent || root.MirrorTheme.resolveTheme(this.draft, C().LAYOUTS[this.view()].surface).settings.accent;
		const toggle = (key, label, hint, on) => `<button type="button" class="mms-edit-toggle" data-ed-tstyle="${key}" aria-pressed="${on}">
			<span><b>${label}</b><small>${hint}</small></span><i aria-hidden="true"></i></button>`;
		return `
			<h3>Style</h3>
			${toggle("label", "Title", "Its section title, like \"01 — Weather\"", st.label !== false)}
			${toggle("rules", "Divider lines", "The thin lines between this tile and the ones next to it", st.rules !== false)}
			${toggle("dim", "Dimmed", "Quieter, for things in the background", st.dim === true)}
			${toggle("autoscroll", "Scroll by itself", "Text that doesn't fit rolls slowly through", st.autoscroll === true)}
			${this.showWhenText(tile) ? toggle("showWhen", this.showWhenText(tile), "Hidden while there's nothing to show", st.showWhen === true) : ""}
			<label class="mms-edit-color"><input type="color" value="${accent}" data-ed-taccent><span>Accent</span>
				<code>${st.accent ? st.accent.toUpperCase() : "Theme"}</code></label>
			${st.accent ? "<button type=\"button\" class=\"mms-edit-link\" data-ed=\"accent-reset\">Use the theme's accent</button>" : ""}`;
	};

	/* The "only when ..." option of the widget in a tile (also a module shown Native). */
	Editor.prototype.showWhenText = function (tile) {
		let w = tile.content;
		if (w && w.startsWith("module:")) {
			const name = w.split(":")[1];
			if (C().showAs(this.draft, tile.id, name) !== "native") return "";
			w = C().NATIVE[name];
		}
		return (w && C().WIDGETS[w] && C().WIDGETS[w].showWhen) || "";
	};

	Editor.prototype.tilePanel = function (tile) {
		const cat = this.catalog();
		const content = tile.content;
		const mod = content && content.startsWith("module:") ? cat.all[content] : null;
		let showAs = "";
		if (mod && !mod.aware) {
			const how = C().showAs(this.draft, tile.id, mod.module);
			const native = C().NATIVE[mod.module];
			const b = (v, t, off) => `<button type="button" data-ed-show="${v}" aria-pressed="${how === v}" ${off ? "disabled" : ""}>${t}</button>`;
			showAs = `<h3>Show as</h3><div class="mms-edit-seg">${b("original", "Original")}${b("theme", "In theme")}${b("native", "Native", !native)}</div>
				${native ? "" : "<p class=\"mms-edit-hint\">Native isn't possible: this module doesn't share its data.</p>"}`;
		}
		// a module exists once: picking it here moves it
		const where = {};
		for (const t of this.tiles()) if (t.content && t.content.startsWith("module:") && t.id !== tile.id) where[t.content] = true;
		const pick = ([id, w]) => `<button type="button" class="mms-edit-pick" data-ed-pick="${esc(id)}" aria-pressed="${content === id}">
			<span>${esc(w.label)}</span>${where[id] ? "<small>moves here</small>" : ""}</button>`;
		return `
			<h2>${esc(this.label(content))}</h2>
			<p class="mms-edit-hint">${tile.w} × ${tile.h} cells</p>
			${showAs}
			${tile.content ? this.stylePanel(tile) : ""}
			<h3>Put in this tile</h3>
			<div class="mms-edit-picks">
				${cat.widgets.map(pick).join("")}
				${cat.modules.map(pick).join("")}
				<button type="button" class="mms-edit-pick" data-ed-pick="" aria-pressed="${!content}"><span>Empty</span></button>
			</div>
			${this.custom() ? "<button type=\"button\" class=\"mms-edit-wide is-danger\" data-ed=\"remove\">Remove this tile</button>" : ""}
			<button type="button" class="mms-edit-wide" data-ed="deselect">Back to layout</button>`;
	};

	Editor.prototype.onPanelClick = function (e) {
		const ed = e.target.closest("[data-ed]");
		if (ed) {
			const act = ed.dataset.ed;
			if (act === "done") return this.close(true);
			if (act === "cancel") return this.close(false);
			if (act === "undo") return this.undo();
			if (act === "deselect") { this.selected = null; this.attach(); return this.renderPanel(); }
			if (act === "remove") return this.removeTile(this.selected);
			if (act === "clear") {
				if (ed.dataset.armed !== "1") { ed.dataset.armed = "1"; ed.textContent = "Click again: remove every tile"; return; }
				this.selected = null;
				return this.setTiles([]);
			}
		}
		const pageEl = e.target.closest("[data-ed-page]");
		if (pageEl) {
			this.selected = null;
			return this.s.goPage(pageEl.dataset.edPage, true); // re-renders, then the overlay and panel follow
		}
		if (ed && ed.dataset.ed === "page-add") {
			const id = C().newPageId(this.draft);
			const n = (this.draft.pages || []).length + 2;
			this.change("pages", (this.draft.pages || []).concat({ id, name: `Page ${n}`, tiles: {} }));
			this.selected = null;
			return this.s.goPage(id, true);
		}
		if (ed && ed.dataset.ed === "page-remove") {
			if (ed.dataset.armed !== "1") { ed.dataset.armed = "1"; ed.textContent = "Click again: remove this page"; return; }
			const gone = this.page();
			this.s.pageId = C().MAIN;
			return this.change("pages", (this.draft.pages || []).filter((x) => x.id !== gone));
		}
		const tab = e.target.closest("[data-ed-tab]");
		if (tab) {
			this.tab = tab.dataset.edTab;
			return this.renderPanel();
		}
		const set = e.target.closest("[data-ed-set]");
		if (set) return this.change(set.dataset.edSet, set.dataset.val);
		const tog = e.target.closest("[data-ed-toggle]");
		if (tog) return this.change(tog.dataset.edToggle, tog.getAttribute("aria-pressed") !== "true");
		const ts = e.target.closest("[data-ed-tstyle]");
		if (ts && this.selected) {
			const key = ts.dataset.edTstyle;
			const on = ts.getAttribute("aria-pressed") !== "true";
			// stored only when it differs from the default (title and lines on, not dimmed)
			const value = ["dim", "autoscroll", "showWhen"].includes(key) ? (on ? true : null) : (on ? null : false);
			return this.change("tileStyle", { [this.selected]: { [key]: value } });
		}
		if (ed && ed.dataset.ed === "accent-reset" && this.selected) return this.change("tileStyle", { [this.selected]: { accent: null } });
		const mode = e.target.closest("[data-ed-mode]");
		if (mode) {
			const view = this.view();
			if (mode.dataset.edMode === C().modeOf(this.draft, view)) return;
			// the first time Custom: start from the spots as they are now
			if (mode.dataset.edMode === "custom" && !(this.draft.tiles && this.draft.tiles[view])) this.draft = C().applyChange(this.draft, "tiles", { [view]: this.tiles() });
			return this.change("mode", { [view]: mode.dataset.edMode });
		}
		const show = e.target.closest("[data-ed-show]");
		if (show && !show.disabled) return this.change("showAs", { [this.selected]: show.dataset.edShow });
		const pick = e.target.closest("[data-ed-pick]");
		if (pick && this.selected) return this.place(this.selected, pick.dataset.edPick);
	};

	/* ---------- changes to tiles ---------- */

	Editor.prototype.place = function (tileId, content) {
		const view = this.view();
		const patch = C().placeContent(this.draft, view, tileId, content, this.page());
		if (patch.slots) return this.change("slots", patch.slots);
		// a module starts about as big as it is by itself
		const natural = content && (this.s.moduleSizes || {})[content];
		if (natural) {
			const g = C().LAYOUTS[view];
			const cell = [g.area[0] / g.cols, g.area[1] / g.rows];
			const want = { w: Math.ceil((natural[0] + 48) / cell[0]), h: Math.ceil((natural[1] + 70) / cell[1]) };
			const tiles = patch.tiles[view];
			const t = tiles.find((x) => x.id === tileId);
			const others = solid(tiles).filter((x) => x.id !== tileId);
			search: for (let w = Math.min(want.w, g.cols - t.x); w >= 1; w--) {
				for (let h = Math.min(want.h, g.rows - t.y); h >= 1; h--) {
					const next = Object.assign({}, t, { w, h });
					if (C().tileFits(next, others, view)) {
						patch.tiles[view] = tiles.map((x) => (x.id === tileId ? next : x)).filter((x) => x.id === tileId || (x.content && x.content !== "zone") || !overlap(x, next));
						break search;
					}
				}
			}
		}
		this.setTiles(patch.tiles[view]);
	};

	Editor.prototype.removeTile = function (id) {
		if (!this.custom()) return;
		this.selected = null;
		this.setTiles(this.tiles().filter((t) => t.id !== id));
	};

	Editor.prototype.addTileAt = function (x, y) {
		const view = this.view();
		const tiles = this.tiles();
		const id = C().newTileId(C().allTiles(this.draft)); // new on every page: its style is kept by id
		for (const [w, h] of [[2, 2], [2, 1], [1, 2], [1, 1]]) {
			const t = { id, x, y, w, h, content: "" };
			if (C().tileFits(t, tiles, view)) {
				this.selected = id;
				return this.setTiles(tiles.concat(t));
			}
		}
	};

	/* ---------- the overlay on the canvas: outlines, grips, empty spots, dragging ---------- */

	Editor.prototype.attach = function () {
		if (!this.active) return;
		const grid = this.s.canvas && this.s.canvas.querySelector(".mms-grid");
		if (!grid) return;
		const view = this.view();
		const g = C().LAYOUTS[view];
		const tiles = this.tiles();
		const custom = this.custom();
		this.layer?.remove();
		const layer = document.createElement("div");
		layer.className = "mms-edit-layer";
		layer.style.gridTemplateColumns = `repeat(${g.cols}, minmax(0, 1fr))`;
		layer.style.gridTemplateRows = `repeat(${g.rows}, minmax(0, 1fr))`;
		let html = "";
		if (custom) {
			const covered = new Set();
			for (const t of tiles) for (let x = t.x; x < t.x + t.w; x++) for (let y = t.y; y < t.y + t.h; y++) covered.add(`${x},${y}`);
			for (let y = 0; y < g.rows; y++) {
				for (let x = 0; x < g.cols; x++) {
					if (!covered.has(`${x},${y}`)) html += `<div class="mms-edit-free" data-cell="${x},${y}" style="grid-area:${y + 1} / ${x + 1}" title="Add a tile"></div>`;
				}
			}
		}
		for (const t of tiles) {
			html += `<div class="mms-edit-tile${t.id === this.selected ? " is-selected" : ""}${t.content ? "" : " is-empty"}" data-tile="${esc(t.id)}"
				style="grid-column:${t.x + 1} / span ${t.w};grid-row:${t.y + 1} / span ${t.h}">
				<span class="mms-edit-name">${esc(this.label(t.content))} · ${t.w}×${t.h}</span>
				<button type="button" class="mms-edit-gear" data-gear aria-label="Settings for ${esc(this.label(t.content))}">${GEAR}</button>
				${custom ? "<span class=\"mms-edit-grip\" data-grip></span>" : ""}
			</div>`;
		}
		layer.innerHTML = html;
		grid.appendChild(layer);
		this.layer = layer;
		layer.addEventListener("pointerdown", (e) => this.onDown(e));
	};

	/* The grid cell under a point on the screen (the canvas is scaled; its rect already is too). */
	Editor.prototype.cellAt = function (px, py) {
		const g = C().LAYOUTS[this.view()];
		const r = this.layer.getBoundingClientRect();
		const cx = Math.floor(((px - r.left) / r.width) * g.cols);
		const cy = Math.floor(((py - r.top) / r.height) * g.rows);
		return [Math.max(0, Math.min(g.cols - 1, cx)), Math.max(0, Math.min(g.rows - 1, cy))];
	};

	Editor.prototype.onDown = function (e) {
		if (e.button !== undefined && e.button !== 0) return;
		const free = e.target.closest(".mms-edit-free");
		if (free) {
			const [x, y] = free.dataset.cell.split(",").map(Number);
			return this.addTileAt(x, y);
		}
		const el = e.target.closest(".mms-edit-tile");
		if (!el) return;
		e.preventDefault();
		// the tile's own settings button: open its settings, no drag
		if (e.target.closest("[data-gear]")) {
			this.selected = el.dataset.tile;
			this.attach();
			return this.renderPanel();
		}
		const tile = this.tiles().find((t) => t.id === el.dataset.tile);
		const [cx, cy] = this.cellAt(e.clientX, e.clientY);
		this.drag = { mode: e.target.closest("[data-grip]") ? "resize" : "move", el, tile, x: e.clientX, y: e.clientY, grab: [cx - tile.x, cy - tile.y], active: false };
		this.layer.setPointerCapture(e.pointerId);
		const move = (ev) => this.onMove(ev);
		const up = (ev) => {
			this.layer.removeEventListener("pointermove", move);
			this.layer.removeEventListener("pointerup", up);
			this.layer.removeEventListener("pointercancel", up);
			this.onUp(ev);
		};
		this.layer.addEventListener("pointermove", move);
		this.layer.addEventListener("pointerup", up);
		this.layer.addEventListener("pointercancel", up);
	};

	Editor.prototype.onMove = function (e) {
		const d = this.drag;
		if (!d) return;
		if (!d.active) {
			if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < SLOP) return;
			if (!this.custom()) return; // Poster spots stay where they are
			d.active = true;
			d.el.classList.add("is-lifted");
			d.ghost = document.createElement("div");
			d.ghost.className = "mms-edit-ghost";
			this.layer.appendChild(d.ghost);
		}
		const view = this.view();
		const g = C().LAYOUTS[view];
		const t = d.tile;
		const tiles = this.tiles();
		const [cx, cy] = this.cellAt(e.clientX, e.clientY);
		let next = d.mode === "resize"
			? Object.assign({}, t, { w: Math.max(1, Math.min(g.cols - t.x, cx - t.x + 1)), h: Math.max(1, Math.min(g.rows - t.y, cy - t.y + 1)) })
			: Object.assign({}, t, { x: Math.max(0, Math.min(g.cols - t.w, cx - d.grab[0])), y: Math.max(0, Math.min(g.rows - t.h, cy - d.grab[1])) });
		let ok = C().tileFits(next, solid(tiles), view);
		// over another filled tile of the same size: the two swap places
		d.swap = null;
		if (d.mode === "move") {
			const overEl = document.elementsFromPoint(e.clientX, e.clientY).find((x) => x.classList && x.classList.contains("mms-edit-tile") && x !== d.el);
			const over = overEl && solid(tiles).find((o) => o.id === overEl.dataset.tile);
			if (over && over.w === t.w && over.h === t.h) {
				next = Object.assign({}, t, { x: over.x, y: over.y });
				d.swap = over.id;
				ok = true;
			}
		}
		d.next = ok ? next : null;
		d.ghost.style.gridColumn = `${next.x + 1} / span ${next.w}`;
		d.ghost.style.gridRow = `${next.y + 1} / span ${next.h}`;
		d.ghost.classList.toggle("is-blocked", !ok);
	};

	Editor.prototype.onUp = function () {
		const d = this.drag;
		this.drag = null;
		if (!d) return;
		if (!d.active) {
			// a click: select the tile
			this.selected = d.tile.id;
			this.attach();
			return this.renderPanel();
		}
		d.ghost?.remove();
		d.el.classList.remove("is-lifted");
		const n = d.next;
		const t = d.tile;
		if (!n || (n.x === t.x && n.y === t.y && n.w === t.w && n.h === t.h)) return;
		const tiles = this.tiles()
			.map((x) => (x.id === t.id ? n : x.id === d.swap ? Object.assign({}, x, { x: t.x, y: t.y }) : x))
			.filter((x) => x.id === t.id || x.id === d.swap || (x.content && x.content !== "zone") || !overlap(x, n));
		this.selected = t.id;
		this.setTiles(tiles);
	};

	root.StudioEditor = Editor;
})(typeof self !== "undefined" ? self : this);
