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
	// the editor's text in the mirror's language (lib/i18n.js; the mirror picks the language before this runs)
	const t = (s, v) => root.StudioI18n.t(s, v);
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
		btn.setAttribute("aria-label", t("Edit the layout"));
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
		if (this.s.settings.editLock) return this.toast(t("Editing is locked. Unlock it on the phone page (Display)."));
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
	/*
	 * Live preview while a colour wheel or slider moves: the look only (MMM-Studio's applyLook,
	 * no tiles rebuilt), once per screen frame. A mouse sends more moves than the screen shows;
	 * the latest one in each frame is drawn. Letting go makes the full change (change() -> show()).
	 */
	Editor.prototype.preview = function () {
		if (this.previewFrame) return;
		this.previewFrame = requestAnimationFrame(() => {
			this.previewFrame = 0;
			this.s.settings = this.draft;
			if (this.s.applyLook) this.s.applyLook();
			else this.s.render();
		});
	};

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
			<div class="mms-edit-bar" role="toolbar" aria-label="${t("Edit layout")}">
				<span class="mms-edit-title"></span>
				<button type="button" data-ed="undo">${t("Undo")}</button>
				<button type="button" data-ed="cancel">${t("Cancel")}</button>
				${this.s.config.settingsPin ? `<input type="password" inputmode="numeric" placeholder="${t("PIN")}" aria-label="${t("PIN")}" data-ed-pin>` : ""}
				<button type="button" class="is-primary" data-ed="done">${t("Done")}</button>
			</div>
			<aside class="mms-edit-panel" aria-label="${t("Tile")}"></aside>`;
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
			if (t.matches("[data-ed-text]")) return [t.dataset.edText, t.value];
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
			if (!kv || e.target.matches("select, [data-ed-pagename], [data-ed-pagetime], [data-ed-night], [data-ed-text]")) return;
			// live, without a step for Undo each time; the "change" when let go makes that one step
			if (!this.live) {
				this.live = true;
				this.undoStack.push(clone(this.draft));
			}
			this.draft = C().applyChange(this.draft, kv[0], kv[1]);
			this.preview();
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
		const title = [t("Editing"), pg ? pg.name : t("Main page"), view === "landscape" ? t("Landscape") : t("Portrait")];
		if (!pg) title.push(this.custom() ? t("Custom") : t("Poster spots"));
		this.chrome.querySelector(".mms-edit-title").textContent = title.join(" · ");
		this.chrome.querySelector("[data-ed=undo]").disabled = !this.undoStack.length;
		const panel = this.chrome.querySelector(".mms-edit-panel");
		const tile = this.selected && this.tiles().find((t) => t.id === this.selected);
		const key = tile ? `tile:${tile.id}` : this.tab;
		const top = this.panelKey === key ? panel.scrollTop : 0;
		this.panelKey = key;
		const tabs = `<div class="mms-edit-seg mms-edit-tabs" role="tablist">
			<button type="button" role="tab" data-ed-tab="layout" aria-selected="${this.tab === "layout"}" aria-pressed="${this.tab === "layout"}">${t("Layout")}</button>
			<button type="button" role="tab" data-ed-tab="theme" aria-selected="${this.tab === "theme"}" aria-pressed="${this.tab === "theme"}">${t("Theme")}</button></div>`;
		panel.innerHTML = tile ? this.tilePanel(tile) : tabs + (this.tab === "theme" ? this.themePanel() : this.layoutPanel());
		this.mountPicker(panel);
		panel.scrollTop = top;
	};

	/* The open colour's picker (lib/colors.js): HEX, RGBA or HSL, with transparency. */
	Editor.prototype.mountPicker = function (panel) {
		const slot = panel.querySelector("[data-ed-slot]");
		if (!slot) return;
		const key = slot.dataset.edSlot;
		const base = { accent2: "accent", background2: "background" }[key];
		const theme = root.MirrorTheme.resolveTheme(this.draft, C().LAYOUTS[this.view()].surface).settings;
		let live = false;
		slot.append(root.StudioColors.picker({
			hex: this.draft[key] || theme[base || key] || root.MirrorTheme.inkOn(theme.accent),
			alpha: base ? 1 : ((this.draft.alpha || {})[key] ?? 1),
			withAlpha: !base,
			labels: { wheel: t("Colour wheel"), alpha: t("Transparency"), value: t("Colour value"), invalid: t("Not a colour") },
			onChange: (hex, a) => {
				// one Undo step per opened picker, not one per drag of the wheel
				if (!live) { live = true; this.undoStack.push(clone(this.draft)); }
				this.draft = C().applyChange(this.draft, key, hex);
				if (!base) this.draft = C().applyChange(this.draft, "alpha", { [key]: a });
				this.preview();
				const row = panel.querySelector(`[data-ed-opencolor="${key}"]`);
				if (row) {
					row.querySelector("i").style.background = base ? `linear-gradient(135deg, ${theme[base]}, ${hex})` : root.StudioColors.css(hex, a);
					row.querySelector("code").textContent = root.StudioColors.format(hex, base ? 1 : a, "hex").toUpperCase();
				}
			}
		}));
	};

	Editor.prototype.catalog = function () {
		const widgets = Object.entries(C().WIDGETS).filter(([, w]) => w.kinds.indexOf("line") === -1);
		// MagicMirror's config is a global binding in the browser, not a window property
		const cfg = typeof config !== "undefined" ? config : {}; // eslint-disable-line no-undef
		const modules = Object.entries(C().placeableModules(cfg.modules));
		return { widgets, modules, all: Object.assign({}, C().WIDGETS, Object.fromEntries(modules)) };
	};

	Editor.prototype.label = function (content) {
		if (!content) return t("Empty");
		const w = this.catalog().all[content];
		return w ? t(w.label) : content.replace(/^module:/, "");
	};

	Editor.prototype.layoutPanel = function () {
		const custom = this.custom();
		const pages = this.draft.pages || [];
		const pg = C().pageOf(this.draft, this.page());
		const pageBtn = (id, name) => `<button type="button" class="mms-edit-pick" data-ed-page="${id}" aria-pressed="${this.page() === id}"><span>${esc(name)}</span></button>`;
		const pageSection = `
			<h3>${t("Pages")}</h3>
			<div class="mms-edit-picks">${pageBtn(C().MAIN, t("Main page"))}${pages.map((x) => pageBtn(x.id, x.name + (x.from ? ` · ${x.from}–${x.to}` : ""))).join("")}</div>
			${pages.length < 8 ? `<button type="button" class="mms-edit-wide" data-ed="page-add">${t("Add a page")}</button>` : ""}
			${pg ? `
				<label class="mms-edit-select"><span>${t("Name")}</span><input type="text" maxlength="30" value="${esc(pg.name)}" data-ed-pagename></label>
				<span class="mms-edit-sub">${t("Show by itself")}</span>
				<div class="mms-edit-times"><input type="time" value="${pg.from || ""}" data-ed-pagetime="from" aria-label="${t("From")}"><span>${t("to")}</span><input type="time" value="${pg.to || ""}" data-ed-pagetime="to" aria-label="${t("To")}"></div>
				<p class="mms-edit-hint">${t("Leave empty to show it only when you swipe to it.")}</p>
				<button type="button" class="mms-edit-wide is-danger" data-ed="page-remove">${t("Remove this page")}</button>` : ""}
			${pages.length ? `<label class="mms-edit-select"><span>${t("Turn the page by itself")}</span><select data-ed-select="pageRotate">
				${[[0, t("Never")], [15, t("Every 15 seconds")], [30, t("Every 30 seconds")], [60, t("Every minute")], [300, t("Every 5 minutes")]].map(([v, text]) => `<option value="${v}" ${Number(this.draft.pageRotate) === v ? "selected" : ""}>${text}</option>`).join("")}
			</select></label>
			<p class="mms-edit-hint">${t("Swipe sideways (or drag with the mouse, or the arrow keys) to turn the page yourself.")}</p>` : ""}`;
		if (pg) {
			return `${pageSection}
			<h3>${t("This page")}</h3>
			<p class="mms-edit-hint">${t("Drag a tile to move it, drag its corner to resize it, click it to choose what's in it. Click an empty spot to add a tile.")}</p>
			<button type="button" class="mms-edit-wide" data-ed="clear">${t("Start from an empty screen")}</button>
			<p class="mms-edit-keys">${t("Esc cancel · Ctrl+Z undo · Delete removes the selected tile")}</p>`;
		}
		return `${pageSection}
			<h3>${t("Main page")}</h3>
			<p class="mms-edit-hint">${custom
				? t("Drag a tile to move it, drag its corner to resize it, click it to choose what's in it. Click an empty spot to add a tile.")
				: t("Poster spots: the design's fixed layout. Click a spot to choose what's in it. Switch to Custom to move, resize, add or remove tiles.")}</p>
			<div class="mms-edit-seg" role="group" aria-label="${t("Arrangement")}">
				<button type="button" data-ed-mode="template" aria-pressed="${!custom}">${t("Poster spots")}</button>
				<button type="button" data-ed-mode="custom" aria-pressed="${custom}">${t("Custom")}</button>
			</div>
			${custom ? `<button type="button" class="mms-edit-wide" data-ed="clear">${t("Start from an empty screen")}</button>` : ""}
			<p class="mms-edit-keys">${t("Esc cancel · Ctrl+Z undo · Delete removes the selected tile")}</p>`;
	};

	/* The theme, as on the phone page: presets, colours, fonts, type, style, display. */
	Editor.prototype.themePanel = function () {
		const T = root.MirrorTheme;
		const theme = T.resolveTheme(this.draft, C().LAYOUTS[this.view()].surface);
		const st = theme.settings;
		const seg = (key, opts) => `<div class="mms-edit-seg">${opts.map(([v, text]) => `<button type="button" data-ed-set="${key}" data-val="${v}" aria-pressed="${String(st[key]) === v}">${text}</button>`).join("")}</div>`;
		const toggle = (key, label, hint) => `<button type="button" class="mms-edit-toggle" data-ed-toggle="${key}" aria-pressed="${Boolean(st[key])}">
			<span><b>${label}</b><small>${hint}</small></span><i aria-hidden="true"></i></button>`;
		const range = (key, label, min, max, stepV, val, out, locked) => `<label class="mms-edit-range"><span>${label}<output>${out}</output></span>
			<input type="range" min="${min}" max="${max}" step="${stepV}" value="${val}" data-ed-range="${key}" ${locked ? "disabled" : ""}></label>`;
		return `
			<h3>${t("Look")}</h3>
			${seg("style", Object.entries(C().STYLES).map(([id, x]) => [id, t(x.label)]))}
			<h3>${t("Preset")}</h3>
			<div class="mms-edit-presets">${Object.keys(T.PRESETS).filter((n) => C().presetStyle(n) === (st.style || "poster")).map((n) => {
				const p = T.PRESETS[n];
				return `<button type="button" data-ed-set="preset" data-val="${esc(n)}" aria-pressed="${st.preset === n}" style="background:${p.background};color:${p.text}">
					<i style="background:${p.accent}"></i>${esc(n)}</button>`;
			}).join("")}</div>
			<h3>${t("Colours")}</h3>
			${[["accent", t("Accent")], ["background", t("Background")], ["text", t("Text")], ["muted", t("Muted text")], ["lines", t("Lines")], ["accentInk", t("Text on accent")], ["accent2", t("Accent gradient")], ["background2", t("Background gradient")]].map(([k, text]) => {
				const base = { accent2: "accent", background2: "background" }[k];
				const a = base ? 1 : ((this.draft.alpha || {})[k] ?? 1);
				if (k === "accentInk") {
					const own = this.draft.accentInk;
					const shown = own || root.MirrorTheme.inkOn(st.accent);
					return `
				<div class="mms-edit-colorrow">
					<button type="button" class="mms-edit-color" data-ed-opencolor="${k}" aria-expanded="${this.openColor === k}"><span class="mms-edit-chip"><i style="background:${root.StudioColors.css(shown, a)}"></i></span><span>${text}</span><code>${own ? root.StudioColors.format(own, a, "hex").toUpperCase() : t("Auto")}</code></button>
					${own ? `<button type="button" class="mms-edit-mini" data-ed-plain="${k}">${t("Auto")}</button>` : ""}
				</div>
				${this.openColor === k ? `<div class="mms-edit-picker" data-ed-slot="${k}"></div>` : ""}`;
				}
				const fill = base ? (this.draft[k] ? `linear-gradient(135deg, ${st[base]}, ${this.draft[k]})` : "transparent") : root.StudioColors.css(st[k], a);
				const val = base && !this.draft[k] ? t("Off") : root.StudioColors.format(base ? this.draft[k] : st[k], a, "hex").toUpperCase();
				return `
				<div class="mms-edit-colorrow">
					<button type="button" class="mms-edit-color" data-ed-opencolor="${k}" aria-expanded="${this.openColor === k}"><span class="mms-edit-chip"><i style="background:${fill}"></i></span><span>${text}</span><code>${val}</code></button>
					${base && this.draft[k] ? `<button type="button" class="mms-edit-mini" data-ed-plain="${k}">${t("Off")}</button>` : ""}
				</div>
				${k === "background2" && this.draft.wallpaper && ["glass", "frame", "soft"].includes(this.draft.style) ? `<p class="mms-edit-hint">${t("With a background photo the gradient runs over the photo: clear in one corner, this colour in the other.")}</p>` : ""}
				${this.openColor === k ? `<div class="mms-edit-picker" data-ed-slot="${k}"></div>` : ""}`;
			}).join("")}
			<p class="mms-edit-hint">${t("Keep the background black on a mirror: any other colour shows through the glass.")}</p>
			<h3>${t("Fonts")}</h3>
			<label class="mms-edit-select"><span>${t("Clock &amp; headlines")}</span><select data-ed-select="displayFont">${Object.keys(T.FONTS).map((f) => `<option ${st.displayFont === f ? "selected" : ""}>${esc(f)}</option>`).join("")}</select></label>
			<label class="mms-edit-select"><span>${t("Labels")}</span><select data-ed-select="monoFont">${Object.keys(T.LABEL_FONTS).map((f) => `<option ${st.monoFont === f ? "selected" : ""}>${esc(f)}</option>`).join("")}</select></label>
			<h3>${t("Type")}</h3>
			${range("weight", t("Weight"), 300, 900, 100, st.weight, theme.weightLocked ? t("Fixed") : st.weight, theme.weightLocked)}
			${range("width", t("Width"), 62, 100, 1, st.width, theme.widthLocked ? "—" : st.width, theme.widthLocked)}
			${range("scale", t("Clock size"), 70, 115, 5, Math.round(st.scale * 100), `${Math.round(st.scale * 100)}%`)}
			${["glass", "frame", "soft"].includes(this.draft.style) ? range("frost", t("Frosted glass"), 0, 100, 5, this.draft.frost || 0, this.draft.frost ? `${this.draft.frost}%` : t("frost|Style")) : ""}
			<label class="mms-edit-range"><span>${t("Colour over the background")}<output>${this.draft.overlay ? `${this.draft.overlay}%` : t("Off")}</output></span>
				<span class="mms-edit-overlay"><input type="color" value="${this.draft.overlayColor || "#000000"}" data-ed-color="overlayColor" aria-label="${t("Colour")}"><input type="range" min="0" max="90" step="5" value="${this.draft.overlay || 0}" data-ed-range="overlay"></span></label>
			<h3>${t("Style")}</h3>
			<span class="mms-edit-sub">${t("Minutes")}</span>${seg("minutes", [["outline", t("Outline")], ["solid", t("Solid")], ["italic", t("Italic")]])}
			<span class="mms-edit-sub">${t("Corners")}</span>${seg("corners", [["square", t("Square")], ["round", t("Round")]])}
			<span class="mms-edit-sub">${t("Clock")}</span>${seg("clockFormat", [["24h", t("24-hour")], ["12h", t("12-hour")]])}
			<h3>${t("Display")}</h3>
			${toggle("grid", t("Grid lines"), t("Faint column lines behind everything"))}
			${toggle("night", t("Night mode"), t("Dims everything except the clock"))}
			<span class="mms-edit-sub">${t("Night mode by itself")}</span>
			<div class="mms-edit-times"><input type="time" value="${this.draft.nightFrom || ""}" data-ed-night="nightFrom" aria-label="${t("From")}"><span>${t("to")}</span><input type="time" value="${this.draft.nightTo || ""}" data-ed-night="nightTo" aria-label="${t("To")}"></div>
			${toggle("showZone", t("Reflection guide"), t("Outlines the mirror zone"))}
			${toggle("albumBackdrop", t("Album art as background"), t("While music plays, the album art fills the whole mirror behind the tiles"))}
			<label class="mms-edit-select"><span>${t("Name on the Spotify tile")}</span><input type="text" maxlength="40" value="${esc(this.draft.spotifyName || "")}" data-ed-text="spotifyName" placeholder="${esc(t("e.g. Alex; empty for no name"))}"></label>`;
	};

	/* A tile's own look on top of the theme. */
	Editor.prototype.stylePanel = function (tile) {
		const st = (this.draft.tileStyle || {})[tile.id] || {};
		const accent = st.accent || root.MirrorTheme.resolveTheme(this.draft, C().LAYOUTS[this.view()].surface).settings.accent;
		const toggle = (key, label, hint, on) => `<button type="button" class="mms-edit-toggle" data-ed-tstyle="${key}" aria-pressed="${on}">
			<span><b>${label}</b><small>${hint}</small></span><i aria-hidden="true"></i></button>`;
		return `
			<h3>${t("Style")}</h3>
			${toggle("label", t("Title"), t("Its section title, like \"01 — Weather\""), st.label !== false)}
			${toggle("rules", t("Divider lines"), t("The thin lines between this tile and the ones next to it"), st.rules !== false)}
			${toggle("dim", t("Dimmed"), t("Quieter, for things in the background"), st.dim === true)}
			${toggle("autoscroll", t("Scroll by itself"), t("Text that doesn't fit rolls slowly through"), st.autoscroll === true)}
			${this.showWhenText(tile) ? toggle("showWhen", t(this.showWhenText(tile)), t("Hidden while there's nothing to show"), st.showWhen === true) : ""}
			<label class="mms-edit-color"><input type="color" value="${accent}" data-ed-taccent><span>${t("Accent")}</span>
				<code>${st.accent ? st.accent.toUpperCase() : t("Theme")}</code></label>
			${st.accent ? `<button type="button" class="mms-edit-link" data-ed="accent-reset">${t("Use the theme's accent")}</button>` : ""}`;
	};

	/* What the widget in this tile lets you choose (StudioCore.OPTIONS; the soft style reads them). */
	Editor.prototype.optionsPanel = function (tile) {
		const list = this.draft.style === "soft" ? C().optionsOf(tile.content) : [];
		return list.map((o) => `
			<h3>${t(o.label)}</h3>
			<div class="mms-edit-seg">${o.values.map((v, i) => `<button type="button" data-ed-topt="${o.key}" data-val="${v}" aria-pressed="${C().tileOpt(this.draft, tile.id, o.key) === v}">${t(o.names[i])}</button>`).join("")}</div>`).join("");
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
			const b = (v, text, off) => `<button type="button" data-ed-show="${v}" aria-pressed="${how === v}" ${off ? "disabled" : ""}>${text}</button>`;
			showAs = `<h3>${t("Show as")}</h3><div class="mms-edit-seg">${b("original", t("Original"))}${b("theme", t("In theme"))}${b("native", t("Native"), !native)}</div>
				${native ? "" : `<p class="mms-edit-hint">${t("Native isn't possible: this module doesn't share its data.")}</p>`}`;
		}
		// a module exists once: picking it here moves it
		const where = {};
		for (const x of this.tiles()) if (x.content && x.content.startsWith("module:") && x.id !== tile.id) where[x.content] = true;
		const pick = ([id, w]) => `<button type="button" class="mms-edit-pick" data-ed-pick="${esc(id)}" aria-pressed="${content === id}">
			<span>${esc(t(w.label))}</span>${where[id] ? `<small>${t("moves here")}</small>` : ""}</button>`;
		// short first: what this widget can be set to. Choosing another widget and its look (title, lines,
		// accent) are one press further, so the panel is not a long list to scroll
		const short = Boolean(content) && this.draft.style === "soft"; // (the other styles have no widget choices yet: all at once, as before)
		const rest = short && !this.moreOpen ? "" : this.tileRest(tile, showAs, pick, cat, content);
		return `
			<h2>${esc(this.label(content))}</h2>
			${this.optionsPanel(tile) || (short ? `<p class="mms-edit-hint">${t("This widget has nothing to set.")}</p>` : "")}
			<button type="button" class="mms-edit-wide" data-ed="deselect">${t("Back to layout")}</button>
			${short ? `<button type="button" class="mms-edit-wide" data-ed="more">${t("Another widget, or its look")}</button>` : ""}
			${rest}`;
	};
	/* The rest of a tile's panel: how a module is shown, the tile's look, and what else can go in it. */
	Editor.prototype.tileRest = function (tile, showAs, pick, cat, content) {
		return `
			<p class="mms-edit-hint">${t("{w} × {h} cells", { w: tile.w, h: tile.h })}</p>
			${showAs}
			${tile.content ? this.stylePanel(tile) : ""}
			<h3>${t("Put in this tile")}</h3>
			${C().groupPicks([...cat.widgets, ...cat.modules]).map((g) => `
				${g.key ? `<span class="mms-edit-sub">${esc(g.label)}</span>` : ""}
				<div class="mms-edit-picks">
					${g.items.map(pick).join("")}
					${g.key ? "" : `<button type="button" class="mms-edit-pick" data-ed-pick="" aria-pressed="${!content}"><span>${t("Empty")}</span></button>`}
				</div>`).join("")}
			${this.custom() ? `<button type="button" class="mms-edit-wide is-danger" data-ed="remove">${t("Remove this tile")}</button>` : ""}`;
	};

	Editor.prototype.onPanelClick = function (e) {
		const colorRow = e.target.closest("[data-ed-opencolor]");
		if (colorRow) {
			this.openColor = this.openColor === colorRow.dataset.edOpencolor ? "" : colorRow.dataset.edOpencolor;
			return this.renderPanel();
		}
		const plain = e.target.closest("[data-ed-plain]");
		if (plain) {
			e.preventDefault();
			return this.change(plain.dataset.edPlain, "");
		}
		const ed = e.target.closest("[data-ed]");
		if (ed) {
			const act = ed.dataset.ed;
			if (act === "done") return this.close(true);
			if (act === "cancel") return this.close(false);
			if (act === "undo") return this.undo();
			if (act === "deselect") { this.selected = null; this.moreOpen = false; this.attach(); return this.renderPanel(); }
			if (act === "more") { this.moreOpen = !this.moreOpen; return this.renderPanel(); }
			if (act === "remove") return this.removeTile(this.selected);
			if (act === "clear") {
				if (ed.dataset.armed !== "1") { ed.dataset.armed = "1"; ed.textContent = t("Click again: remove every tile"); return; }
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
			this.change("pages", (this.draft.pages || []).concat({ id, name: t("Page {n}", { n }), tiles: {} }));
			this.selected = null;
			return this.s.goPage(id, true);
		}
		if (ed && ed.dataset.ed === "page-remove") {
			if (ed.dataset.armed !== "1") { ed.dataset.armed = "1"; ed.textContent = t("Click again: remove this page"); return; }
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
		const topt = e.target.closest("[data-ed-topt]");
		if (topt && this.selected) return this.change("tileStyle", { [this.selected]: { opt: { [topt.dataset.edTopt]: C().optValue(topt.dataset.edTopt, topt.dataset.val) } } });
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
		// a style that sizes the rows or columns itself (soft: its design's heights): the frames follow
		// the tracks the layout really has, so each lies on its tile
		this.tracks = null;
		const cs = getComputedStyle(grid);
		const px = (list) => String(list).trim().split(/\s+/).map(parseFloat);
		const cols = px(cs.gridTemplateColumns);
		const rows = px(cs.gridTemplateRows);
		if (cols.length === g.cols && rows.length === g.rows && cols.concat(rows).every(Number.isFinite)) {
			layer.style.gridTemplateColumns = cols.map((n) => `${n}px`).join(" ");
			layer.style.gridTemplateRows = rows.map((n) => `${n}px`).join(" ");
			layer.style.columnGap = cs.columnGap;
			layer.style.rowGap = cs.rowGap;
			const ends = (sizes, gap) => {
				let at = 0;
				return sizes.map((n) => (at += n + gap) - gap / 2); // a point in a gap belongs to the nearer track
			};
			this.tracks = { cols: ends(cols, parseFloat(cs.columnGap) || 0), rows: ends(rows, parseFloat(cs.rowGap) || 0) };
		}
		let html = "";
		if (custom) {
			const covered = new Set();
			for (const t of tiles) for (let x = t.x; x < t.x + t.w; x++) for (let y = t.y; y < t.y + t.h; y++) covered.add(`${x},${y}`);
			for (let y = 0; y < g.rows; y++) {
				for (let x = 0; x < g.cols; x++) {
					if (!covered.has(`${x},${y}`)) html += `<div class="mms-edit-free" data-cell="${x},${y}" style="grid-area:${y + 1} / ${x + 1}" title="${t("Add a tile")}"></div>`;
				}
			}
		}
		for (const tile of tiles) {
			html += `<div class="mms-edit-tile${tile.id === this.selected ? " is-selected" : ""}${tile.content ? "" : " is-empty"}" data-tile="${esc(tile.id)}"
				style="grid-column:${tile.x + 1} / span ${tile.w};grid-row:${tile.y + 1} / span ${tile.h}">
				<span class="mms-edit-name">${esc(this.label(tile.content))} · ${tile.w}×${tile.h}</span>
				<button type="button" class="mms-edit-gear" data-gear aria-label="${t("Settings for {name}", { name: esc(this.label(tile.content)) })}">${GEAR}</button>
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
		let cx = Math.floor(((px - r.left) / r.width) * g.cols);
		let cy = Math.floor(((py - r.top) / r.height) * g.rows);
		if (this.tracks) {
			// tracks of different sizes: the one this point falls in (in the layer's own pixels)
			const find = (ends, at) => { const i = ends.findIndex((end) => at < end); return i < 0 ? ends.length - 1 : i; };
			cx = find(this.tracks.cols, ((px - r.left) / r.width) * this.layer.offsetWidth);
			cy = find(this.tracks.rows, ((py - r.top) / r.height) * this.layer.offsetHeight);
		}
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
