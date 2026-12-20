/*
 * Phone settings page. Changes stay on the phone (and in the preview) until
 * Apply, which POSTs them; node_helper sanitizes, saves and pushes them to the
 * mirror. While there are no unsaved changes, the page follows changes made
 * elsewhere (another phone, the touch panel).
 */
(function () {
	"use strict";
	const T = window.MirrorTheme;
	// the page's text in the mirror's language (lib/i18n.js; the Dutch is in lib/i18n-ui-nl.js)
	const t = (s, v) => StudioI18n.t(s, v);
	const C = window.StudioCore;
	const API = "/MMM-Studio/api/settings";
	const SRC_API = "/MMM-Studio/api/sources";
	const MOD_API = "/MMM-Studio/api/modules";
	const LANG_API = "/MMM-Studio/api/language";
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
	let switching = false; // a language change was sent; the mirror restarts
	let langMessage = ""; // shown under the language choice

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
		const before = JSON.stringify([server, online, data, modcfg && modcfg.entries, catalog && catalog.language, catalog && catalog.languageEditable]);
		try {
			const [res, srcRes, modRes] = await Promise.all([API, SRC_API, MOD_API].map((u) => fetch(u, { cache: "no-store" })));
			if (!res.ok) throw new Error(res.status);
			const body = await res.json();
			if (srcRes.ok) data = await srcRes.json();
			if (modRes.ok) modcfg = await modRes.json();
			// the mirror's language first: everything below renders in it
			const language = StudioI18n.use(body.language);
			document.documentElement.lang = language;
			document.title = t("Mirror style");
			catalog = {
				layouts: body.layouts,
				widgets: body.widgets,
				pinRequired: body.pinRequired,
				moduleSizes: body.moduleSizes || {},
				language,
				languages: body.languages || StudioI18n.LANGUAGES,
				languageEditable: Boolean(body.languageEditable)
			};
			server = C.sanitize(body.settings);
			if (!dirty) state = clone(server);
			online = true;
		} catch {
			online = false;
		}
		// only redraw when something changed (a redraw would close an open picker)
		if (JSON.stringify([server, online, data, modcfg && modcfg.entries, catalog && catalog.language, catalog && catalog.languageEditable]) !== before || !app.querySelector(".card")) render();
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
			if (!res.ok) throw new Error(body.error || t("Error {status}", { status: res.status }));
			server = C.sanitize(body.settings);
			state = clone(server);
			dirty = false;
			appliedAt = hhmm();
			online = true;
			if (pin) try { sessionStorage.setItem("studio-pin", pin); } catch { /* private mode */ }
		} catch (err) {
			message = err.message === "Failed to fetch" ? t("Can't reach the mirror") : err.message;
		}
		saving = false;
		render();
	}

	/*
	 * The language is MagicMirror's own (config.js), not one of the style settings,
	 * so it isn't part of Apply: the server rewrites config.js and MagicMirror restarts.
	 * The page reloads once the mirror answers in the new language.
	 */
	async function setLanguage (code) {
		if (switching || !catalog || code === catalog.language) return;
		const label = (catalog.languages[code] && catalog.languages[code].label) || code;
		const pin = pinValue();
		switching = true;
		langMessage = "";
		render();
		try {
			const res = await fetch(LANG_API, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ language: code, pin })
			});
			const body = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(body.error || t("Error {status}", { status: res.status }));
			if (pin) try { sessionStorage.setItem("studio-pin", pin); } catch { /* private mode */ }
		} catch (err) {
			switching = false;
			langMessage = err.message === "Failed to fetch" ? t("Can't reach the mirror") : err.message;
			return render();
		}
		langMessage = t("Switching to {language}… the mirror restarts", { language: label });
		restarting = true; // no redraws from load() while the mirror is down
		render();
		// the old server may still answer for a few seconds: wait for the new language, not just any answer
		const started = Date.now();
		const wait = () => fetch(API, { cache: "no-store" })
			.then((r) => (r.ok ? r.json() : null))
			.then((body) => {
				if (body && StudioI18n.use(body.language) === code) return window.location.reload();
				StudioI18n.use(catalog.language); // keep this page's text as it is until the reload
				if (Date.now() - started > 120000) {
					restarting = false;
					switching = false;
					langMessage = t("The mirror didn't come back");
					return render();
				}
				setTimeout(wait, 2000);
			})
			.catch(() => setTimeout(wait, 2000));
		setTimeout(wait, 4000);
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

	/*
	 * The short page (the default): the screen's tiles to tap, how it hangs, the bar, and the button
	 * that puts it on the mirror. Everything else (styles, colours, fonts, modules, backup, pages) is
	 * one tap away under "All settings". Which of the two: remembered on this phone.
	 */
	const SIMPLE_KEY = "studio-simple";
	let simple = true;
	try { simple = localStorage.getItem(SIMPLE_KEY) !== "0"; } catch { /* private mode */ }
	document.addEventListener("click", (e) => {
		if (!e.target.closest("[data-simple]")) return;
		simple = !simple;
		try { localStorage.setItem(SIMPLE_KEY, simple ? "1" : "0"); } catch { /* not kept then */ }
		render();
		window.scrollTo(0, 0);
	});
	document.addEventListener("click", (e) => {
		const row = e.target.closest("[data-open-tile]");
		if (row) openSheet(row.dataset.openTile);
	});
	const simpleSwitch = () => `<button type="button" class="btn btn-ghost simple-switch" data-simple>${simple ? t("All settings") : t("Short page")}</button>`;

	function render () {
		if (!state) {
			app.innerHTML = `<p class="boot">${online ? t("Loading…") : t("Can't reach the mirror. Is it running, and is this phone on the same network?")}</p>`;
			return;
		}
		const theme = T.resolveTheme(state, "phonePreview");
		const s = theme.settings;
		document.documentElement.style.setProperty("--ui-accent", s.accent);
		document.documentElement.style.setProperty("--ui-accent-ink", T.inkOn(s.accent));

		const scrollY = window.scrollY;
		const focused = document.activeElement?.id;
		app.innerHTML = simple
			? [header(), layout(s), simpleSwitch(), applyBar()].join("")
			: [header(), simpleSwitch(), preview(s), presets(s), glassCard(s), customise(s, theme), display(s), layout(s), modulesCard(), backup(), applyBar()].join("");
		app.classList.toggle("is-simple", simple);
		if (!simple) {
			paintPreview(theme);
			mountPicker();
		}
		window.scrollTo(0, scrollY);
		if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
	}

	function header () {
		const dot = online ? "" : " bad";
		const text = online ? t("Connected") : t("Mirror offline");
		// the household's name when there is one; the mirror's address only as a tooltip
		const name = (state && state.household) || t("Studio");
		return `
			<header class="head">
				<div class="head-top">
					<span class="brand">${esc(name)}</span>
					<span class="conn" title="${esc(location.host)}"><span class="dot${dot}"></span>${text}</span>
				</div>
				${simple ? "" : `<h1>${t("Mirror style")}</h1>
				<p class="lede">${t("Pick a style and a preset, then put it on the mirror.")}</p>`}
			</header>`;
	}

	/* The mirror in miniature, roughly in the chosen style (Poster, Nursery or Glass). */
	function preview (s) {
		const look = s.style || "poster";
		const wall = (look === "glass" || look === "frame" || look === "soft") && server && server.wallpaper
			? `<div class="pv-wall" style="background-image:url('/MMM-Studio/image/${esc(server.wallpaper)}')"></div>` : "";
		return `
			<div class="pv" id="pv" data-style="${esc(look)}" role="img" aria-label="${t("Preview of the mirror with the current style")}">
				${wall}
				<div class="pv-grid"></div><div class="pv-grid"></div><div class="pv-grid"></div>
				<div class="pv-head"><span class="ink">${esc(s.household || "")}</span><span id="pv-week"></span></div>
				<div class="pv-card">
					<div class="pv-mid">
						<div class="pv-clock"><span id="pv-hh"></span><span class="pv-colon" aria-hidden="true"><i></i><i></i></span><span class="pv-min" id="pv-mm"></span></div>
					</div>
					<div class="pv-foot"><span class="pv-pill" id="pv-pill"></span><span class="pv-date" id="pv-date"></span></div>
				</div>
			</div>`;
	}

	/*
	 * Fine-tuning (colours, fonts, letters, finish) folded away under one
	 * "Customise": most people only pick a style and a preset. Open or closed is
	 * remembered on this phone.
	 */
	const OPEN_KEY = "studio-customise-open";
	let customOpen = false;
	try { customOpen = localStorage.getItem(OPEN_KEY) === "1"; } catch { /* private mode */ }
	let allFonts = false; // the clock-font list, all of it
	let allLabels = false; // the label-font list, all of it

	function customise (s, theme) {
		const body = customOpen ? [colors(s), fonts(s), labels(s), type(s, theme), style(s)].join("") : "";
		return `
			<section class="custom">
				<button type="button" class="disclose" id="customise-toggle" data-customise aria-expanded="${customOpen}" aria-controls="custom-body">
					<span class="disclose-text"><span>${t("Customise")}</span><span>${t("Colours, fonts, type and style")}</span></span>
					<span class="chev" aria-hidden="true"></span>
				</button>
				<div class="custom-body" id="custom-body" ${customOpen ? "" : "hidden"}>${body}</div>
			</section>`;
	}

	/*
	 * A short list first: the fonts this style's presets use, then the others in
	 * order, six in all, the current one always among them.
	 */
	function shortList (all, key, current, full) {
		if (full) return all;
		const look = state.style || "poster";
		const fromPresets = Object.keys(T.PRESETS).filter((n) => C.presetStyle(n) === look).map((n) => T.PRESETS[n][key]);
		let list = [...new Set([...fromPresets, ...all])].filter((n) => all.includes(n)).slice(0, 6);
		if (current && !list.includes(current)) list = [current, ...list.slice(0, 5)];
		return all.filter((n) => list.includes(n));
	}

	function moreButton (which, full, total) {
		if (total <= 6) return "";
		return `<button type="button" class="btn btn-ghost more" data-more="${which}" aria-expanded="${full}">${full ? t("Fewer fonts") : t("More fonts…")}</button>`;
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
		document.getElementById("pv-week").textContent = (state.style || "poster") === "poster"
			? `WK ${C.isoWeek(now)} · Nº ${C.dayOfYear(now)}`
			: t("Week {n}", { n: C.isoWeek(now) });
		document.getElementById("pv-pill").textContent = theme.settings.preset;
		document.getElementById("pv-date").textContent = now.toLocaleDateString(StudioI18n.locale(), { weekday: "long", day: "numeric", month: "short" });
	}

	function card (eyebrow, body, { value = "", cls = "" } = {}) {
		return `
			<section class="card ${cls}">
				<div class="card-head"><span class="eyebrow">${eyebrow}</span>${value ? `<span class="value">${esc(value)}</span>` : ""}</div>
				${body}
			</section>`;
	}

	function presets (s) {
		const cards = Object.keys(T.PRESETS).filter((name) => C.presetStyle(name) === (s.style || "poster")).map((name) => {
			const p = T.PRESETS[name];
			const f = T.FONTS[p.displayFont];
			return `
				<button type="button" class="preset" data-act="preset" data-val="${name}" aria-pressed="${s.preset === name}"
					style="background:${p.background};color:${p.text}">
					<span class="swatches" aria-hidden="true"><span style="background:${p.accent}"></span><span style="background:${p.text}"></span><span style="background:${p.muted}"></span></span>
					<span class="preset-name" style="font-family:${esc(f.stack)};font-weight:${f.fixed || p.weight}">${name}</span>
				</button>`;
		}).join("");
		const looks = segment(t("Look"), "style", Object.entries(C.STYLES).map(([id, x]) => [id, t(x.label)]), s.style || "poster");
		return card(t("Preset"),`${looks}<div class="grid-2">${cards}</div>`, { value: s.preset });
	}

	/*
	 * The colours. Each row opens the colour picker (lib/colors.js) under it: the
	 * wheel, transparency, and the value as HEX, RGBA or HSL, typed or pasted.
	 * The two gradient rows give the accent and the background a second colour.
	 */
	let openColor = ""; // the row whose picker is open
	const BASE = { accent2: "accent", background2: "background" };

	function colors (s) {
		const al = s.alpha || {};
		const swatch = (key) => {
			if (key === "accentInk" && !s.accentInk) return T.inkOn(s.accent);
			if (BASE[key]) return s[key] ? `linear-gradient(135deg, ${s[BASE[key]]}, ${s[key]})` : "transparent";
			return StudioColors.css(s[key], al[key] ?? 1);
		};
		const value = (key) => {
			if ((BASE[key] || key === "accentInk") && !s[key]) return key === "accentInk" ? t("Auto") : t("Off");
			return StudioColors.format(s[key], al[key] ?? 1, "hex").toUpperCase();
		};
		const row = (key, label, sub = "") => `
			<div class="color-item${openColor === key ? " is-open" : ""}">
				<div class="grad-row">
					<button type="button" class="color-row" data-open-color="${key}" aria-expanded="${openColor === key}">
						<span class="chip"><i style="background:${swatch(key)}" data-chip="${key}"></i></span>
						<span class="name">${label}${sub ? `<small>${sub}</small>` : ""}</span>
						<code class="hex" data-hex="${key}">${value(key)}</code>
						<span class="chev" aria-hidden="true"></span>
					</button>
					${BASE[key] && s[key] ? `<button type="button" class="btn btn-ghost" data-clear2="${key}">${t("Off")}</button>` : ""}
					${key === "accentInk" && s[key] ? `<button type="button" class="btn btn-ghost" data-clear2="${key}">${t("Auto")}</button>` : ""}
				</div>
				${openColor === key ? `<div class="scp-slot" data-slot="${key}"></div>` : ""}
			</div>`;
		return `
			<section class="card colors">
				<span class="eyebrow">${t("Colours")}</span>
				${row("accent", t("Accent"))}
				${row("background", t("Background"))}
				${row("text", t("Text"))}
				${row("muted", t("Muted text"))}
				${row("lines", t("Lines"))}
				${row("accentInk", t("Text on accent"), s.accentInk ? "" : t("Automatic: each style chooses"))}
				${row("accent2", t("Accent gradient"), s.accent2 ? t("Gradient on") : t("Plain colour: pick a second colour for a gradient"))}
				${row("background2", t("Background gradient"), s.wallpaper && ["glass", "frame", "soft"].includes(s.style) ? t("With a background photo the gradient runs over the photo: clear in one corner, this colour in the other.") : s.background2 ? t("Gradient on") : t("Plain colour: pick a second colour for a gradient"))}
				<p class="hint">${t("Keep the background black on a mirror — any other color shows through the glass as a tint.")}</p>
			</section>`;
	}

	/* The open row's picker, put in its slot after a render. */
	function mountPicker () {
		const slot = app.querySelector(".scp-slot");
		if (!slot || !state) return;
		const key = slot.dataset.slot;
		const base = BASE[key];
		const hex = state[key] || state[base] || (key === "accentInk" ? T.inkOn(state.accent) : "#000000");
		slot.append(StudioColors.picker({
			hex,
			alpha: base ? 1 : ((state.alpha || {})[key] ?? 1),
			withAlpha: !base,
			labels: { wheel: t("Colour wheel"), alpha: t("Transparency"), value: t("Colour value"), invalid: t("Not a colour") },
			onChange: (h, a) => {
				change(key, h, { full: false });
				if (!base) change("alpha", { [key]: a }, { full: false });
				const chip = app.querySelector(`[data-chip="${key}"]`);
				if (chip) chip.style.background = base ? `linear-gradient(135deg, ${state[base]}, ${h})` : StudioColors.css(h, a);
				const code = app.querySelector(`[data-hex="${key}"]`);
				if (code) code.textContent = StudioColors.format(h, base ? 1 : a, "hex").toUpperCase();
			}
		}));
	}

	function fonts (s) {
		const all = Object.keys(T.FONTS);
		const tiles = shortList(all, "displayFont", s.displayFont, allFonts).map((name) => {
			const f = T.FONTS[name];
			return `
				<button type="button" class="font" data-act="displayFont" data-val="${esc(name)}" aria-pressed="${s.displayFont === name}">
					<span class="sample" style="font-family:${esc(f.stack)};font-size:${Math.round(40 * Math.min(1.1, f.fit))}px;font-weight:${f.fixed || 700}">21:13</span>
					<span class="fname">${esc(name)}</span>
				</button>`;
		}).join("");
		return card(t("Clock &amp; headline font"), `<div class="grid-2">${tiles}</div>${moreButton("display", allFonts, all.length)}`);
	}

	function labels (s) {
		const all = Object.keys(T.LABEL_FONTS);
		const chips = shortList(all, "monoFont", s.monoFont, allLabels).map((name) => `
			<button type="button" class="mono" data-act="monoFont" data-val="${esc(name)}" aria-pressed="${s.monoFont === name}" style="font-family:${esc(T.LABEL_FONTS[name])}">${esc(name)}</button>`).join("");
		return card(t("Label font"), `<div class="chips">${chips}</div>${moreButton("label", allLabels, all.length)}`);
	}

	function type (s, theme) {
		const slider = (id, label, out, attrs, disabled, note = "") => `
			<div class="slider">
				<div class="slider-top"><label for="${id}">${label}</label><output id="${id}-out" for="${id}">${out}</output></div>
				<input id="${id}" type="range" ${attrs} ${disabled ? "disabled" : ""}>
				${note ? `<span class="hint">${note}</span>` : ""}
			</div>`;
		return card(t("Type"),
			slider("weight", t("Weight"), theme.weightLocked ? t("Fixed") : s.weight, `min="300" max="900" step="100" value="${s.weight}" data-act="weight"`, theme.weightLocked, theme.weightLocked ? t("This font has one weight.") : "")
			+ slider("width", t("Width"), theme.widthLocked ? "—" : s.width, `min="62" max="100" step="1" value="${s.width}" data-act="width"`, theme.widthLocked, theme.widthLocked ? t("Only Bricolage Grotesque and Archivo can change width.") : "")
			+ slider("scale", t("Clock size"), `${Math.round(s.scale * 100)}%`, `min="70" max="115" step="5" value="${Math.round(s.scale * 100)}" data-act="scale"`, false));
	}

	function segment (label, key, options, current) {
		const buttons = options.map(([val, text]) => `<button type="button" data-act="${key}" data-val="${val}" aria-pressed="${String(current) === String(val)}">${text}</button>`).join("");
		return `<div class="seg-block"><span class="seg-label" id="seg-${key}">${label}</span><div class="seg" role="group" aria-labelledby="seg-${key}">${buttons}</div></div>`;
	}

	function style (s) {
		return card(t("Style"),
			segment(t("Minutes"), "minutes", [["outline", t("Outline")], ["solid", t("Solid")], ["italic", t("Italic")]], s.minutes)
			+ segment(t("Corners"), "corners", [["square", t("Square")], ["round", t("Round")]], s.corners)
			+ segment(t("Clock format"), "clockFormat", [["24h", t("24-hour")], ["12h", t("12-hour")]], s.clockFormat));
	}

	/* The mirror's language: sent at once (it restarts MagicMirror), not with Apply. */
	function languageBlock () {
		const langs = catalog.languages || {};
		const codes = Object.keys(langs);
		if (codes.length < 2) return "";
		const off = !catalog.languageEditable || switching;
		// each language by its own name ("Nederlands"), so it can be found whatever the page is in now
		const buttons = codes.map((code) => `<button type="button" data-lang="${esc(code)}" aria-pressed="${code === catalog.language}" ${off ? "disabled" : ""}>${esc(langs[code].label)}</button>`).join("");
		const hints = [];
		if (!catalog.languageEditable) hints.push(t("Switch on allowConfigEdit in MMM-Studio's config to change the language here"));
		if (langMessage) hints.push(langMessage);
		return `<div class="seg-block"><span class="seg-label" id="seg-language">${t("Language")}</span><div class="seg" role="group" aria-labelledby="seg-language">${buttons}</div>
			${hints.map((h) => `<span class="hint">${esc(h)}</span>`).join("")}</div>`;
	}

	/*
	 * The glass style's header and background: the household's name (with the other
	 * settings, on Apply) and two pictures, sent at once (made smaller here first).
	 */
	function glassCard (s) {
		if (!["glass", "frame", "soft"].includes(s.style)) return "";
		const pic = (kind, label, hint) => `
			<div class="pic-row">
				<span class="pic-thumb ${kind === "avatar" ? "is-round" : ""}">${server && server[kind] ? `<img src="/MMM-Studio/image/${esc(server[kind])}" alt="">` : ""}</span>
				<span class="pic-text"><b>${label}</b><span class="hint">${hint}</span></span>
				<span class="pic-acts">
					<label class="btn btn-ghost">${server && server[kind] ? t("Change") : t("Choose")}<input type="file" accept="image/*" class="visually-hidden" data-image-file="${kind}"></label>
					${server && server[kind] ? `<button type="button" class="btn btn-ghost" data-image-remove="${kind}">${t("Remove")}</button>` : ""}
				</span>
			</div>`;
		return card(t("Glass — header and background"), `
			<label class="field"><span>${t("Name in the header")}</span><input type="text" maxlength="40" value="${esc(state.household || "")}" data-household placeholder="${esc(t("e.g. Alex & Sam"))}"></label>
			${pic("avatar", t("Photo in the header"), t("A round photo next to the name"))}
			${pic("wallpaper", t("Background photo"), t("Blurred and darkened behind the cards; without one, a soft gradient"))}
			<div class="slider">
				<div class="slider-top"><label for="frost">${t("Frosted glass")}</label><output id="frost-out" for="frost">${s.frost ? `${s.frost}%` : t("frost|Style")}</output></div>
				<input id="frost" type="range" min="0" max="100" step="5" value="${s.frost || 0}" data-act="frost">
				<span class="hint">${t("0 keeps the style's own glass; higher is more milky and blurred")}</span>
			</div>
			<div class="slider">
				<div class="slider-top"><label for="overlay">${t("Colour over the background")}</label><output id="overlay-out" for="overlay">${s.overlay ? `${s.overlay}%` : t("Off")}</output></div>
				<div class="overlay-row"><input type="color" value="${s.overlayColor || "#000000"}" data-act="overlayColor" aria-label="${t("Colour")}"><input id="overlay" type="range" min="0" max="90" step="5" value="${s.overlay || 0}" data-act="overlay"></div>
				<span class="hint">${t("A layer of colour over the photo (and the album art): darker, warmer, or in your style's colour, so the cards stand out")}</span>
			</div>
			${imageMessage ? `<span class="hint">${esc(imageMessage)}</span>` : ""}`);
	}

	let imageMessage = "";

	/* A picture from the phone, at most `max` pixels on its long side, as JPEG. */
	async function shrinkImage (file, max) {
		const url = URL.createObjectURL(file);
		try {
			const img = new Image();
			img.src = url;
			await img.decode();
			const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
			const canvas = document.createElement("canvas");
			canvas.width = Math.round(img.naturalWidth * k);
			canvas.height = Math.round(img.naturalHeight * k);
			canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
			return await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error())), "image/jpeg", 0.86));
		} catch {
			throw new Error(t("Couldn't read that picture. Try a JPEG or PNG."));
		} finally {
			URL.revokeObjectURL(url);
		}
	}

	/* Upload (a file) or remove (none) the avatar or the wallpaper; it is on the mirror right away. */
	async function setImage (kind, file) {
		imageMessage = file ? t("Uploading…") : "";
		render();
		try {
			const body = file ? await shrinkImage(file, kind === "avatar" ? 400 : 2400) : undefined;
			const res = await fetch(`/MMM-Studio/api/image/${kind}`, {
				method: file ? "POST" : "DELETE",
				headers: { ...(file ? { "Content-Type": "image/jpeg" } : {}), "X-Pin": pinValue() },
				body
			});
			const json = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(json.error ? t(json.error) : t("Error {status}", { status: res.status }));
			// only this picture changes; edits not applied yet stay as they are
			server = C.sanitize({ ...server, [kind]: json.settings[kind] });
			state = { ...state, [kind]: json.settings[kind] };
			dirty = JSON.stringify(state) !== JSON.stringify(server);
			imageMessage = file ? t("Saved · on the mirror now") : t("Removed");
		} catch (err) {
			imageMessage = err.message === "Failed to fetch" ? t("Can't reach the mirror") : err.message;
		}
		render();
	}

	function display (s) {
		const sw = (key, label, hint) => `
			<button type="button" class="switch" role="switch" aria-checked="${Boolean(key in s ? s[key] : state[key])}" data-act="toggle" data-key="${key}">
				<span class="switch-text"><span>${label}</span><span>${hint}</span></span>
				<span class="track" aria-hidden="true"><span class="knob"></span></span>
			</button>`;
		return `
			<section class="card toggles">
				<span class="eyebrow">${t("Display")}</span>
				${sw("grid", t("Grid lines"), t("Faint column lines behind everything"))}
				${sw("night", t("Night mode"), t("Dims everything except the clock"))}
				${sw("showZone", t("Reflection guide"), t("Outlines the area kept clear for your face"))}
				${sw("albumBackdrop", t("Album art as background"), t("While music plays, the album art fills the whole mirror behind the tiles"))}
				<label class="field"><span>${t("Name on the Spotify tile")}</span><input type="text" maxlength="40" value="${esc(state.spotifyName || "")}" data-spotify-name placeholder="${esc(t("e.g. Alex; empty for no name"))}"></label>
				<div class="field night-field"><span>${t("Night mode by itself")}</span><div class="time-row">
					<input type="time" value="${state.nightFrom || ""}" data-night="nightFrom" aria-label="${t("From")}"><span>${t("to")}</span>
					<input type="time" value="${state.nightTo || ""}" data-night="nightTo" aria-label="${t("To")}"></div></div>
				${sw("editLock", t("Lock editing on the mirror"), t("Nobody can change the layout on the mirror itself (holding or the settings button) until you switch this off"))}
				${languageBlock()}
			</section>`;
	}

	/* ---------- Backup: the settings as a file ---------- */

	function backup () {
		return card(t("Backup"), `
			<p class="hint">${t("Save all of the mirror's style, layout and pages as a file, or load one. Loading shows it in the preview first; Apply sends it to the mirror.")}</p>
			<div class="actions">
				<button type="button" class="btn btn-ghost" data-backup="save">${t("Save to a file")}</button>
				<label class="btn btn-ghost backup-load">${t("Load a file")}<input type="file" accept="application/json,.json" data-backup-load hidden></label>
			</div>`);
	}

	/* ---------- Layout: the tile map is the editor ---------- */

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
	const contentLabel = (c) => (c ? (catalog.widgets[c] ? t(catalog.widgets[c].label).replace(/ \(MagicMirror\)$/, "") : c.replace(/^module:/, "")) : "");
	function tileName (tile) {
		return SLOT_NAMES[tile.id] ? t(SLOT_NAMES[tile.id][0]) : t("Tile");
	}

	function layout (s) {
		const view = viewName();
		if (!C.pageIds(s).includes(mapPage)) mapPage = C.MAIN;
		const g = catalog.layouts[view];
		const tiles = C.resolveTiles(s, view, mapPage);
		const custom = isCustom(view);
		const page = C.pageOf(s, mapPage);
		const pages = s.pages || [];
		const pageBar = `<div class="seg-block"><span class="seg-label">${t("Page")}</span><div class="seg seg-wrap" role="group" aria-label="${t("Page")}">
			<button type="button" data-map-page="${C.MAIN}" aria-pressed="${!page}">${t("Main")}</button>
			${pages.map((x) => `<button type="button" data-map-page="${esc(x.id)}" aria-pressed="${mapPage === x.id}">${esc(x.name)}</button>`).join("")}
			${pages.length < 8 ? `<button type="button" data-page-add aria-label="${t("Add a page")}">+</button>` : ""}</div></div>`;
		const pageForm = page ? `
			<label class="field" for="pg-name"><span>${t("Name")}</span><input id="pg-name" type="text" maxlength="30" value="${esc(page.name)}" data-page-name></label>
			<div class="field"><span>${t("Show by itself")}</span><div class="time-row">
				<input type="time" value="${page.from || ""}" data-page-time="from" aria-label="${t("From")}"><span>${t("to")}</span>
				<input type="time" value="${page.to || ""}" data-page-time="to" aria-label="${t("To")}"></div>
				<span class="hint">${t("Leave empty to show it only when you swipe to it.")}</span></div>
			<button type="button" class="btn btn-ghost" data-page-remove>${t("Remove this page")}</button>` : "";
		const rotate = pages.length ? `<label class="field" for="pg-rot"><span>${t("Turn the page by itself")}</span><select id="pg-rot" data-page-rotate>
			${[[0, t("Never")], [15, t("Every 15 seconds")], [30, t("Every 30 seconds")], [60, t("Every minute")], [300, t("Every 5 minutes")]].map(([v, text]) => `<option value="${v}" ${Number(s.pageRotate) === v ? "selected" : ""}>${text}</option>`).join("")}
			</select><span class="hint">${t("On the mirror, swipe sideways (or the arrow keys) to turn the page yourself.")}</span></label>` : "";
		// cells as wide as the phone allows; landscape's 18 columns scroll sideways
		const colW = view === "landscape" ? 26 : 0;
		const ratio = g.area[1] / g.rows / (g.area[0] / g.cols); // a cell's height / width on the mirror
		const covered = new Set();
		for (const t of tiles) for (let x = t.x; x < t.x + t.w; x++) for (let y = t.y; y < t.y + t.h; y++) covered.add(`${x},${y}`);
		let free = "";
		for (let y = 0; custom && y < g.rows; y++) {
			for (let x = 0; x < g.cols; x++) {
				if (!covered.has(`${x},${y}`)) free += `<button type="button" class="free" data-cell="${x},${y}" style="grid-area:${y + 1} / ${x + 1}" aria-label="${t("Empty spot: tap to add a tile")}"></button>`;
			}
		}
		const tileHtml = tiles.map((tile) => {
			const label = contentLabel(tile.content);
			const aria = t("{name}, {w} by {h}: {content}. Tap to change, hold and drag to move.", { name: esc(tileName(tile)), w: tile.w, h: tile.h, content: label ? esc(label) : t("empty") });
			return `<div class="tile${tile.content ? " filled" : ""}" role="button" tabindex="0" data-tile="${esc(tile.id)}"
				style="grid-column:${tile.x + 1} / span ${tile.w};grid-row:${tile.y + 1} / span ${tile.h}"
				aria-label="${aria}">
				<span class="tile-w">${label ? esc(label) : "+"}</span>
				${custom ? "<span class=\"tile-grip\" data-grip aria-hidden=\"true\"></span>" : ""}
			</div>`;
		}).join("");
		const which = state.layout === "auto"
			? `<div class="seg map-view" role="group" aria-label="${t("Edit the layout for")}">
				<button type="button" data-map-view="portrait" aria-pressed="${view === "portrait"}">${t("Portrait")}</button>
				<button type="button" data-map-view="landscape" aria-pressed="${view === "landscape"}">${t("Landscape")}</button></div>`
			: "";
		// the short page: the tiles to tap, how the screen hangs, the bar
		if (simple) {
			// the widgets as a list, in reading order (the map with its cells is on the full page), each
			// saying what it can be set to
			const rows = tiles.filter((tile) => tile.content).sort((a, b) => (a.y - b.y) || (a.x - b.x)).map((tile) => {
				const opts = C.optionsOf(tile.content);
				const now = opts.slice(0, 2).map((o) => t(o.names[o.values.indexOf(C.tileOpt(state, tile.id, o.key))])).join(" · ");
				return `<button type="button" class="widget-row" data-open-tile="${esc(tile.id)}">
					<span class="widget-row-name">${esc(contentLabel(tile.content))}</span>
					<span class="widget-row-now">${esc(now)}</span><span class="widget-row-go" aria-hidden="true">›</span>
				</button>`;
			}).join("");
			// the calendar's links (iCal / .ics), straight from here: MagicMirror's calendar module in config.js
			const calAt = modcfg && modcfg.entries ? modcfg.entries.findIndex((e) => e.module === "calendar" && !e.disabled) : -1;
			const linked = calAt < 0 ? 0 : ((modcfg.entries[calAt].config || {}).calendars || []).length;
			const cal = calAt < 0 ? "" : `<button type="button" class="widget-row" data-entry="${calAt}">
					<span class="widget-row-name">${t("Link calendars")}</span>
					<span class="widget-row-now">${t("{n} linked", { n: linked })}</span><span class="widget-row-go" aria-hidden="true">›</span>
				</button>`;
			return card(t("Widgets"),
				`<div class="widget-rows">${rows}${cal}</div>`
				+ segment(t("Turn the screen"), "turn", [["", t("turn|Not")], ["left", t("turn|Left")], ["right", t("turn|Right")]], s.turn || "")
				+ tileOptions("header", "header", t("Bar at the top")));
		}
		return card(t("Layout"),
			segment(t("Orientation"), "layout", [["auto", t("Auto")], ["portrait", t("Portrait")], ["landscape", t("Landscape")]], s.layout)
			+ segment(t("Turn the screen"), "turn", [["", t("turn|Not")], ["left", t("turn|Left")], ["right", t("turn|Right")]], s.turn || "")
			+ `<p class="hint">${t("For a screen hung on its side: everything is drawn a quarter turn, so it reads upright. With Orientation on Auto it then uses the portrait layout.")}</p>`
			+ tileOptions("header", "header", t("Bar at the top"))
			+ which
			+ pageBar + pageForm + rotate
			+ (page ? "" : `<div class="seg-block"><span class="seg-label">${t("Arrangement")}</span><div class="seg" role="group" aria-label="${t("Arrangement")}">
				<button type="button" data-mode="template" aria-pressed="${!custom}">${t("Poster spots")}</button>
				<button type="button" data-mode="custom" aria-pressed="${custom}">${t("Custom")}</button></div></div>`)
			+ (custom
				? `<p class="hint">${t("Custom: tap a tile to choose what's in it. Hold and drag to move it, pull its corner to resize it, tap an empty spot to add a tile. Empty tiles and the mirror zone make room when you drop something on them.")}</p>`
				: `<p class="hint">${t("Poster spots: the design's fixed layout. Tap a spot to choose what's in it. Switch to Custom to move, resize, add or remove tiles.")}</p>`)
			+ `<div class="map-scroll"><div class="tile-map is-${view}${custom ? "" : " is-template"}" id="tile-map" data-view="${view}"
				style="grid-template-columns:repeat(${g.cols},${colW ? `${colW}px` : "minmax(0,1fr)"});--ratio:${ratio.toFixed(3)};--rows:${g.rows};--cols:${g.cols}">
				${free}${tileHtml}
			</div></div>`
			+ (custom ? `<button type="button" class="btn btn-ghost map-clear" data-clear-map>${t("Start from an empty screen")}</button>` : ""));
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
		// labels and descriptions come from the catalog in English: shown in the page's language
		const item = (id, label, desc, elsewhere) => `
			<button type="button" class="pick" data-pick="${id}" aria-pressed="${current === id}">
				<span class="pick-name">${esc(t(label))}</span>
				<span class="pick-desc">${esc(t(desc))}${elsewhere ? ` · <span class="pick-where">${t("now in another tile, moves here")}</span>` : ""}</span>
			</button>`;
		sheet = document.createElement("div");
		sheet.className = "sheet-wrap";
		sheet.innerHTML = `
			<div class="sheet-scrim" data-close></div>
			<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
				<div class="sheet-handle" aria-hidden="true"></div>
				<div class="sheet-head">
					<div><h2 id="sheet-title">${esc(contentLabel(current) || t("Empty tile"))}</h2><span class="hint">${esc(SLOT_NAMES[tile.id] ? `${tileName(tile)} · ` : "")}${t("{w} × {h} cells", { w: tile.w, h: tile.h })}</span></div>
					<button type="button" class="sheet-close" data-close aria-label="${t("Close")}">✕</button>
				</div>
				${tileOptions(tileId, current) || (simple && current ? `<p class="hint">${t("This widget has nothing to set.")}</p>` : "")}
				${simple && current ? `<details class="sheet-more"><summary>${t("Another widget, or its look")}</summary>` : ""}
				${restyleSwitch(tileId, current)}
				${bindPicker(tileId, current)}
				${current ? tileStyleBlock(tileId) : ""}
				${C.groupPicks(made).map((g) => `
					${g.key ? `<span class="mods-sub picks-sub">${esc(g.label)}</span>` : ""}
					<div class="picks">
						${g.items.map(([id, w]) => item(id, w.label, w.desc || "", where[id])).join("")}
						${g.key ? "" : item("", "Empty", "Leave this tile black")}
					</div>`).join("")}
				${other.length ? `<span class="mods-sub picks-sub">${t("Made for another size: scaled down to fit")}</span>
				<div class="picks">${other.map(([id, w]) => item(id, w.label, w.desc || "")).join("")}</div>` : ""}
				${isCustom(view) ? `<button type="button" class="btn btn-ghost sheet-remove" data-remove-tile>${t("Remove this tile")}</button>` : ""}
				${simple && current ? "</details>" : ""}
			</div>`;
		document.body.appendChild(sheet);
		document.body.classList.add("has-sheet");
		requestAnimationFrame(() => sheet && sheet.classList.add("is-open"));
		(sheet.querySelector(".sheet-more") ? sheet.querySelector(".sheet-close") : sheet.querySelector(".pick[aria-pressed=true]") || sheet.querySelector(".pick")).focus({ preventScroll: true });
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
					rm.textContent = t("Tap again to remove");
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
		const nativeLabel = native ? t(catalog.widgets[native]?.label || "") : "";
		const opt = (val, text, disabled) => `<button type="button" data-show-as="${val}" aria-pressed="${how === val}" ${disabled ? "disabled" : ""}>${text}</button>`;
		const hint = {
			original: t("As {name} draws itself, scaled to fit the tile.", { name: esc(t(w.label)) }),
			theme: t("Redrawn in the mirror's fonts and colours, scaled to fit the tile."),
			native: t("Drawn by MMM-Studio's {name} widget from this module's data: it adapts to the tile's size.", { name: esc(nativeLabel) })
		}[how];
		return `
			<div class="seg-block sheet-bind"><span class="seg-label">${t("Show as")}</span>
				<div class="seg">${opt("original", t("Original"))}${opt("theme", t("In theme"))}${opt("native", t("Native"), !native)}</div>
				<span class="hint">${hint}${native ? "" : ` ${t("Native isn't possible: this module doesn't share its data.")}`}</span>
			</div>`;
	}

	/* The "only when ..." option of what's in a tile (a module only when shown Native). */
	function showWhenText (tileId) {
		const tile = tilesOf(viewName()).find((x) => x.id === tileId);
		let w = tile && tile.content;
		if (w && w.startsWith("module:")) {
			const name = w.split(":")[1];
			if (C.showAs(state, tileId, name) !== "native") return "";
			w = C.NATIVE[name];
		}
		return (w && C.WIDGETS[w] && C.WIDGETS[w].showWhen) || "";
	}

	/*
	 * What the widget in a tile lets you choose (StudioCore.OPTIONS; the soft style reads them): a row of
	 * buttons each. "header" is the line above the tiles (its bar), set from the Layout card.
	 */
	function tileOptions (tileId, content, title) {
		const list = state.style === "soft" ? C.optionsOf(content) : [];
		if (!list.length) return "";
		return `<div class="tile-style tile-opts" data-tile-opts data-tile="${esc(tileId)}" data-content="${esc(content)}">
			<span class="mods-sub">${title || t("This widget")}</span>
			${list.map((o) => `<div class="seg-block"><span class="seg-label">${t(o.label)}</span><div class="seg" role="group" aria-label="${t(o.label)}">
				${o.values.map((v, i) => `<button type="button" data-topt="${o.key}" data-val="${v}" aria-pressed="${C.tileOpt(state, tileId, o.key) === v}">${t(o.names[i])}</button>`).join("")}
			</div></div>`).join("")}
		</div>`;
	}
	document.addEventListener("click", (e) => {
		const b = e.target.closest("[data-topt]");
		const block = b && b.closest("[data-tile-opts]");
		if (!block) return;
		const { tile, content } = block.dataset;
		change("tileStyle", { [tile]: { opt: { [b.dataset.topt]: C.optValue(b.dataset.topt, b.dataset.val) } } });
		// in a tile's sheet (the page under it was drawn again): this block again, with the new choice
		if (block.isConnected) block.outerHTML = tileOptions(tile, content, block.querySelector(".mods-sub").textContent);
	});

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
			<span class="mods-sub">${t("Style")}</span>
			${sw("label", t("Title"), t("Its section title, like “01 — Weather”"), st.label !== false)}
			${sw("rules", t("Divider lines"), t("The thin lines between this tile and the ones next to it"), st.rules !== false)}
			${sw("dim", t("Dimmed"), t("Quieter, for things in the background"), st.dim === true)}
			${sw("autoscroll", t("Scroll by itself"), t("Text that doesn't fit rolls slowly through"), st.autoscroll === true)}
			${showWhenText(tileId) ? sw("showWhen", t(showWhenText(tileId)), t("Hidden while there's nothing to show"), st.showWhen === true) : ""}
			<label class="color-row" for="t-accent">
				<span class="chip" style="background:${accent}"></span>
				<span class="name">${st.accent ? t("Accent") : t("Accent (the theme's)")}</span>
				<span class="hex">${accent.toUpperCase()}</span>
				<input id="t-accent" type="color" value="${accent}" data-taccent>
			</label>
			${st.accent ? `<button type="button" class="btn btn-ghost" data-taccent-reset>${t("Use the theme's accent")}</button>` : ""}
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
			const name = t(data.shapes[shape]?.label || shape);
			return `<div class="seg-block sheet-bind"><span class="seg-label">${t("{name} from", { name: esc(name) })}</span>
				<div class="seg seg-wrap">${list.map((x) => `<button type="button" data-bind="${esc(x.id)}" data-shape="${shape}" aria-pressed="${x.id === chosen}">${esc(t(x.label))}</button>`).join("")}</div></div>`;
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

	/* ---------- Modules: what each module can show and fetch, and how ---------- */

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
		const drawnBy = (shape) => Object.values(catalog.widgets).filter((w) => !w.module && (w.needs || []).includes(shape)).map((w) => t(w.label));
		const placedIn = (name) => tiles
			.filter((tile) => tile.content && new RegExp(`^module:${name}(:\\d+)?$`).test(tile.content))
			.map((tile) => tileName(tile));
		const fact = (label, value) => `<div class="mod-fact"><dt>${label}</dt><dd>${value}</dd></div>`;

		const one = (m) => {
			const used = m.instances.length > 0;
			const shown = m.instances.filter((i) => i.position);
			// a module's own description is its author's text, in its own language
			const desc = m.builtIn ? t(BUILT_IN[m.name] || "") : m.description;
			const facts = [];
			// fetches
			if (m.offers.length) {
				facts.push(fact(t("Data"), m.offers.map((o) => `${esc(t(data.shapes[o.shape]?.label || o.shape))} <span class="mod-how">${o.how === "read" ? t("MMM-Studio reads it") : t("the module hands it over")}</span>`).join("<br>")));
			} else {
				facts.push(fact(t("Data"), `<span class="mod-no">${t("Doesn't share its data")}</span>`));
			}
			// show as
			if (!m.placeable) {
				facts.push(fact(t("Show as"), `<span class="mod-no">${t("Can't go in a tile (it shows notices)")}</span>`));
			} else {
				const ways = [];
				if (m.aware) ways.push(t("Draws itself in the theme"));
				else ways.push(t("Original"), t("In theme"));
				// Native in a tile: MMM-Studio's widget for this module; its data also feeds widgets elsewhere
				const own = C.NATIVE[m.name] && catalog.widgets[C.NATIVE[m.name]];
				const native = own ? [t(own.label)] : [...new Set(m.offers.flatMap((o) => drawnBy(o.shape)))];
				if (native.length) ways.push(t("Native: {names}", { names: native.map(esc).join(", ") }));
				facts.push(fact(t("Show as"), ways.join(" · ")));
			}
			// where
			if (used) {
				const where = placedIn(m.name);
				const parts = [];
				if (where.length) parts.push(t("In a tile: {tiles}", { tiles: where.map(esc).join(", ") }));
				else if (shown.length) parts.push(t("Not in a tile"));
				if (shown.length < m.instances.length) parts.push(t("{n} without a position (only fetches)", { n: m.instances.length - shown.length }));
				const times = m.instances.length > 1 ? `${t("{n}× in config.js", { n: m.instances.length })} · ` : "";
				facts.push(fact(t("Now"), `${times}${parts.join(" · ") || t("In config.js")}`));
			} else {
				facts.push(fact(t("Now"), `<span class="mod-no">${t("Installed, not in config.js. Add it there to use it.")}</span>`));
			}
			let actions = "";
			if (modcfg && modcfg.editable) {
				const entries = modcfg.entries.map((e, i) => [e, i]).filter(([e]) => e.module === m.name);
				actions = entries.length
					? entries.map(([e, i], n) => `<button type="button" class="btn btn-ghost mod-btn" data-entry="${i}">${t("Settings")}${entries.length > 1 ? ` · ${esc(e.header || (e.position ? e.position.replace(/_/g, " ") : `#${n + 1}`))}` : ""}</button>`).join("")
					: `<button type="button" class="btn btn-ghost mod-btn" data-add-module="${esc(m.name)}">${t("Add to mirror")}</button>`;
				actions = `<div class="mod-actions">${actions}</div>`;
			}
			return `
				<div class="mod${used ? "" : " is-unused"}">
					<div class="mod-top"><span class="mod-name">${esc(m.name)}</span><span class="mod-tag">${m.builtIn ? "MagicMirror" : t("Installed")}</span></div>
					${desc ? `<p class="mod-desc">${esc(desc)}</p>` : ""}
					<dl class="mod-facts">${facts.join("")}</dl>
					${actions}
				</div>`;
		};
		const inUse = data.modules.filter((m) => m.instances.length);
		const unused = data.modules.filter((m) => !m.instances.length);
		return card(t("Modules"), `
			<p class="hint">${t("Every module on this mirror. <b>Original</b>: as the module draws itself. <b>In theme</b>: redrawn in the mirror's fonts and colours. <b>Native</b>: MMM-Studio draws the module's data in its own widgets.")}</p>
			${modcfg && !modcfg.editable ? `<p class="hint">${t("Changing modules' settings here is off: {reason}.", { reason: esc(t(modcfg.reason)) })}</p>` : ""}
			<div class="mods">${inUse.map(one).join("")}</div>
			${unused.length ? `<span class="mods-sub">${t("Installed, not in use")}</span><div class="mods">${unused.map(one).join("")}</div>` : ""}`);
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
			{ key: "calendars", label: "Calendars", type: "list", item: [["name", "Name"], ["url", "Link (iCal / .ics)"], ["color", "Colour"], ["symbol", "Icon"]], hint: "Google Calendar: settings → your calendar → Secret address in iCal format" },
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
					<button type="button" class="sheet-close" data-close aria-label="${t("Close")}">✕</button>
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
		// hand-made labels and hints are English text; a setting's own key stays as it is in config.js
		const label = esc(f.label ? t(f.label) : f.key);
		const hint = f.hint ? `<span class="hint">${esc(t(f.hint))}</span>` : "";
		const attrs = `id="${id}" data-mf="${esc(f.key)}" data-type="${f.type}"`;
		if (f.type === "bool") {
			const on = Boolean(value ?? def);
			return `<button type="button" class="switch" role="switch" aria-checked="${on}" ${attrs}>
				<span class="switch-text"><span>${label}</span>${f.hint ? `<span>${esc(t(f.hint))}</span>` : ""}</span>
				<span class="track" aria-hidden="true"><span class="knob"></span></span></button>`;
		}
		if (f.type === "select") {
			const cur = value ?? def;
			const opts = f.options.map(([v, text]) => `<option value="${esc(v)}" ${String(cur) === String(v) ? "selected" : ""}>${esc(t(text))}</option>`).join("");
			const extra = cur !== undefined && cur !== null && !f.options.some(([v]) => String(v) === String(cur)) ? `<option value="${esc(cur)}" selected>${esc(cur)}</option>` : "";
			return `<label class="field" for="${id}"><span>${label}</span><select ${attrs}>${extra}${opts}</select>${hint}</label>`;
		}
		if (f.type === "list") {
			const rows = (Array.isArray(value) ? value : Array.isArray(def) ? def : []).map((item) => listRow(f, item)).join("");
			return `<div class="field"><span>${label}</span><div class="mf-list" ${attrs}>${rows}</div>
				<button type="button" class="btn btn-ghost mf-add" data-list-add="${esc(f.key)}">${t("+ Add")}</button>${hint}</div>`;
		}
		if (f.type === "json") {
			const v = value !== undefined ? value : def;
			return `<label class="field" for="${id}"><span>${label}</span><textarea rows="5" spellcheck="false" ${attrs}>${esc(JSON.stringify(v ?? null, null, 2))}</textarea>${hint || `<span class="hint">${t("In JSON")}</span>`}</label>`;
		}
		const ph = def !== undefined && def !== null && def !== "" ? String(def) : "";
		return `<label class="field" for="${id}"><span>${label}</span><input type="${f.type === "number" ? "number" : "text"}" ${f.type === "number" ? "inputmode=\"decimal\" step=\"any\"" : "autocomplete=\"off\""} ${attrs} value="${esc(value ?? "")}" placeholder="${esc(ph)}">${hint}</label>`;
	}

	function listRow (f, item = {}) {
		return `<div class="mf-row">${f.item.map(([k, text]) => `<input type="text" autocomplete="off" data-item="${esc(k)}" placeholder="${esc(t(text))}" aria-label="${esc(t(text))}" value="${esc(item[k] ?? "")}">`).join("")}
			<button type="button" class="mf-del" data-list-del aria-label="${t("Remove")}">✕</button></div>`;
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
			...viewTiles.filter((tile) => tile.content !== "zone").map((tile) => {
				const other = tile.content && tile.content !== contentId ? contentLabel(tile.content) : "";
				return [tile.id, `${tileName(tile)} ${tile.w}×${tile.h}${other ? ` ${t("(replaces {name})", { name: other })}` : ""}`];
			}),
			["", "Not on the mirror: runs in the background"]
		];
		const posOpts = [["", "None"], ...modcfg.positions.map((x) => [x, x.replace(/_/g, " ")])];
		// fieldHtml shows labels, hints and choices in the page's language
		const body = `
			<div class="form">
				${name === modcfg.self ? "" : fieldHtml({ key: "__tile", label: "Where on the mirror", type: "select", options: whereOpts, hint: "Only modules in a tile are visible. In the background a module still fetches data for MMM-Studio's own widgets." }, currentTile)}
				${fieldHtml({ key: "__header", label: "Title above it", type: "text" }, entry.header)}
				${spec.length ? spec.map((f) => fieldHtml(f, cfg[f.key], defs[f.key])).join("") : ""}
				<details class="mf-more"><summary>${t("MagicMirror position")}</summary>
					${fieldHtml({ key: "__position", label: "Position without MMM-Studio", type: "select", options: posOpts, hint: "Only matters if MMM-Studio is switched off. A module in a tile gets one automatically." }, entry.position ?? "")}
				</details>
				${rest.length ? `<details class="mf-more"${spec.length ? "" : " open"}><summary>${t("All settings ({n})", { n: rest.length })}</summary>
					${rest.map((k) => fieldHtml({ key: k, type: typeOf(defs[k] ?? cfg[k]) }, cfg[k], defs[k])).join("")}</details>` : ""}
				<p class="hint">${t("Saving rewrites config.js (a backup is kept) and restarts MagicMirror: the mirror is black for a few seconds.")}</p>
				<p class="hint form-result" id="mf-result" aria-live="polite"></p>
				<div class="actions">
					${index !== null && name !== modcfg.self ? `<button type="button" class="btn btn-ghost" data-remove>${t("Remove")}</button>` : ""}
					<button type="button" class="btn btn-primary" data-save>${index === null ? t("Add and restart") : t("Save and restart")}</button>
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
						throw new Error(t("{name}: not valid JSON", { name: f.label ? t(f.label) : f.key }));
					}
				} else v = el.value.trim() === "" ? undefined : el.value;
				if (f.type === "number" && v !== undefined && !Number.isFinite(v)) throw new Error(t("{name}: not a number", { name: f.label ? t(f.label) : f.key }));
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
			if (!res.ok) throw new Error(out.error || t("Error {status}", { status: res.status }));
			server = C.sanitize(out.settings);
			if (!dirty) state = clone(server);
		};

		const send = async (entries) => {
			try {
				const res = await fetch(MOD_API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ modules: entries, pin: pinValue() }) });
				const out = await res.json().catch(() => ({}));
				if (!res.ok) throw new Error(out.error || t("Error {status}", { status: res.status }));
				waitForRestart();
			} catch (err) {
				say(err.message === "Failed to fetch" ? t("Can't reach the mirror") : err.message, true);
			}
		};

		let armed = false;
		openSheetWith(name, index === null ? t("Add to config.js") : entry.header || (entry.position ? entry.position.replace(/_/g, " ") : t("In the background")), body, (e) => {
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
				say(t("Saving…"));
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
					rm.textContent = t("Tap again to remove");
					return;
				}
				say(t("Removing…"));
				const rest = modcfg.entries.filter((_, i) => i !== index);
				return (currentTile ? saveTile("") : Promise.resolve()).then(() => send(rest), (err) => say(err.message, true));
			}
		});
	}

	/* MagicMirror restarts after config.js changed: wait until it answers again. */
	function waitForRestart () {
		restarting = true;
		if (sheet) {
			sheet.querySelector(".sheet").innerHTML = `<div class="restart"><span class="dot warn"></span><h2>${t("Restarting the mirror…")}</h2>
				<p class="hint">${t("config.js is saved. MagicMirror starts again with the new settings; this takes a few seconds.")}</p></div>`;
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
				if (sheet) sheet.querySelector(".restart h2").textContent = t("The mirror didn't come back");
				return;
			}
			setTimeout(poll, 1500);
		};
		setTimeout(poll, 2500);
	}

	function applyBar () {
		let dot = "";
		let text = appliedAt ? t("Live on mirror · applied {time}", { time: appliedAt }) : t("Live on mirror");
		if (!online) { dot = " bad"; text = t("Mirror offline — changes can't be sent"); }
		else if (message) { dot = " bad"; text = esc(message); }
		else if (dirty) { dot = " warn"; text = t("Unsaved changes — not on the mirror yet"); }
		let stored = "";
		try { stored = sessionStorage.getItem("studio-pin") || ""; } catch { /* private mode */ }
		const pin = catalog.pinRequired
			? `<div class="pin"><label for="pin">${t("PIN")}</label><input id="pin" type="password" inputmode="numeric" autocomplete="off" value="${esc(stored)}"></div>`
			: "";
		return `
			<section class="card apply">
				<div class="status"><span class="dot${dot}"></span><span>${text}</span></div>
				${pin}
				<div class="actions">
					<button type="button" class="btn btn-ghost" data-act="reset">${t("Reset")}</button>
					<button type="button" class="btn btn-primary" data-act="apply" ${saving || !online ? "disabled" : ""}>${saving ? t("Applying…") : t("Apply to mirror")}</button>
				</div>
			</section>`;
	}

	/* ---------- events (delegated) ---------- */

	app.addEventListener("click", (e) => {
		const plain = e.target.closest("[data-clear2]");
		if (plain) return change(plain.dataset.clear2, "");
		const pick = e.target.closest("[data-open-color]");
		if (pick) {
			openColor = openColor === pick.dataset.openColor ? "" : pick.dataset.openColor;
			return render();
		}
		if (e.target.closest("[data-customise]")) {
			customOpen = !customOpen;
			try { localStorage.setItem(OPEN_KEY, customOpen ? "1" : "0"); } catch { /* private mode */ }
			return render();
		}
		const more = e.target.closest("[data-more]");
		if (more) {
			if (more.dataset.more === "display") allFonts = !allFonts;
			else allLabels = !allLabels;
			return render();
		}
		const rmImage = e.target.closest("[data-image-remove]");
		if (rmImage) return setImage(rmImage.dataset.imageRemove, null);
		const lang = e.target.closest("[data-lang]");
		if (lang) return lang.disabled ? undefined : setLanguage(lang.dataset.lang);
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
			return change("pages", (state.pages || []).concat({ id, name: t("Page {n}", { n: (state.pages || []).length + 2 }), tiles: {} }));
		}
		const pr = e.target.closest("[data-page-remove]");
		if (pr) {
			if (pr.dataset.armed !== "1") { pr.dataset.armed = "1"; pr.textContent = t("Tap again to remove this page"); return; }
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
				clr.textContent = t("Tap again: remove every tile");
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
		if (act === "frost") {
			change("frost", Number(el.value), { full: false });
			document.getElementById("frost-out").textContent = Number(el.value) ? `${el.value}%` : t("frost|Style");
		} else if (act === "overlay") {
			change("overlay", Number(el.value), { full: false });
			document.getElementById("overlay-out").textContent = Number(el.value) ? `${el.value}%` : t("Off");
		} else if (act === "overlayColor") {
			change("overlayColor", el.value, { full: false });
		} else if (act === "weight" || act === "width") {
			change(act, Number(el.value), { full: false });
			document.getElementById(`${act}-out`).textContent = el.value;
		} else if (act === "scale") {
			change("scale", Number(el.value) / 100, { full: false });
			document.getElementById("scale-out").textContent = `${el.value}%`;
		} else if (act === "color") {
			change(el.dataset.key, el.value, { full: false });
			const base = { accent2: "accent", background2: "background" }[el.dataset.key];
			app.querySelector(`[data-chip="${el.dataset.key}"]`).style.background = base ? `linear-gradient(135deg, ${state[base]}, ${el.value})` : el.value;
			app.querySelector(`[data-hex="${el.dataset.key}"]`).title = el.value.toUpperCase();
			el.title = el.value.toUpperCase();
		}
	});

	app.addEventListener("change", (e) => {
		const el = e.target;
		if (el.matches("[data-household]")) return change("household", el.value);
		if (el.matches("[data-spotify-name]")) return change("spotifyName", el.value);
		if (el.matches("[data-image-file]")) {
			const file = el.files[0];
			el.value = "";
			return file ? setImage(el.dataset.imageFile, file) : undefined;
		}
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
					message = t("That file isn't a mirror settings file");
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
