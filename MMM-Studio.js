/* global Module, MM, MirrorTheme, StudioCore, StudioShapes, StudioWidgets, StudioI18n */
/*
 * MMM-Studio — theming and layout engine.
 *
 * Draws a full-screen layout of named slots, fills each slot with a widget,
 * and applies the theme tokens from mirror-theme.js. Settings live in
 * node_helper (saved to config/studio-settings.json) and arrive here over the
 * socket, so the mirror, the phone page and the touch panel stay in sync.
 *
 * Data: MMM-Studio fetches nothing. Widgets draw shapes of data (lib/shapes.js)
 * that other modules broadcast: MagicMirror's calendar, newsfeed and weather
 * (translated here), and modules that send STUDIO_PROVIDE. Each slot is bound
 * to one source per shape.
 */
(function () {
	// what scrolls when it holds more than fits: text modules shown In theme, and the widgets' lists
	const SCROLLABLE = ".mms-host-body, .mmw-agenda-list, .mmw-ticker-list, .mmw-uptime-list, .mmw-days, .mmw-bb-body";
	// lists lower than this (design px; a tile of a row or two) scroll a line at a time instead of gliding
	const SHORT_LIST = 220;

	Module.register("MMM-Studio", {
		defaults: {
			touch: false,           // show the touch panel button (phase 5)
			settingsPin: "",        // the phone page asks for this before saving
			allowConfigEdit: false, // let the phone page edit other modules' settings in config.js (restarts MagicMirror)
			edit: true,             // edit the layout on the mirror itself: an Edit button shows when the mouse moves (or press E)
			title: "Mirror/OS — Vol.01",
			locale: "", // date and number format; empty: MagicMirror's own `locale` (config.js)
			lat: null,              // where the mirror hangs, for sunrise and sunset: set both in config.js
			lon: null
			// plus any key of StudioCore.DEFAULTS as an initial setting (preset, accent, layout, slots, ...)
		},

		getScripts () {
			return [
				this.file("theme/mirror-theme.js"),
				this.file("lib/studio-core.js"),
				this.file("lib/i18n.js"),
				this.file("lib/i18n-nl.js"),
				this.file("lib/i18n-ui-nl.js"),
				this.file("lib/shapes.js"),
				this.file("lib/widgets.js"),
				this.file("lib/editor.js"),
				this.file("lib/liquid.js"),
				this.file("lib/colors.js"),
				this.file("widgets/fit.js"),
				this.file("widgets/header.js"),
				this.file("widgets/clock.js"),
				this.file("widgets/greeting.js"),
				this.file("widgets/sun.js"),
				this.file("widgets/footer.js"),
				this.file("widgets/weather.js"),
				this.file("widgets/agenda.js"),
				this.file("widgets/calendar.js"),
				this.file("widgets/nowplaying.js"),
				this.file("widgets/spotify.js"),
				this.file("widgets/uptime.js"),
				this.file("widgets/ticker.js"),
				this.file("widgets/babystats.js"),
				this.file("widgets/babyphoto.js"),
				this.file("widgets/babycommon.js"),
				this.file("widgets/babyplan.js"),
				this.file("widgets/zone.js")
			];
		},

		getStyles () {
			return [this.file("css/fonts.css"), this.file("css/studio.css"), this.file("css/widgets.css"), this.file("css/sizes.css"), this.file("css/restyle.css"), this.file("css/skins.css"), this.file("css/baby.css"), this.file("css/nursery.css"), this.file("css/glass.css"), this.file("css/frame.css"), this.file("css/soft.css"), this.file("css/editor.css")];
		},

		start () {
			// MagicMirror's language (config.js) for every text MMM-Studio draws; its locale for dates
			const mm = typeof config !== "undefined" ? config : {}; // eslint-disable-line no-undef
			StudioI18n.use(mm.language);
			this.locale = this.config.locale || mm.locale || StudioI18n.locale();
			this.settings = StudioCore.sanitize(this.initialSettings());
			this.instances = {};
			this.layoutKey = "";
			this.pageId = StudioCore.MAIN; // the page on screen
			this.manualUntil = 0; // a page chosen by hand stays a while, before rotation or the schedule move on
			this.feeds = {}; // source id -> latest { shape, data, error, at } (not this.data: MagicMirror uses that)
			this.sources = []; // [{ id, shape, label, ... }] from the server, mm: ones included
			this.sendSocketNotification("STUDIO_HELLO", { initial: this.initialSettings() });
			setInterval(() => this.tick(), 1000);
			// an orientation flip can change the layout ("auto"); otherwise just refit
			window.addEventListener("resize", () => {
				if (this.currentLayout() !== this.layoutName) this.render();
				else this.fit();
				this.editor?.attach(); // the overlay follows
			});
		},

		/* Settings keys given in config.js are the initial defaults (StudioCore is loaded by now). */
		initialSettings () {
			const out = {};
			for (const k of Object.keys(StudioCore.DEFAULTS)) if (this.config[k] !== undefined) out[k] = this.config[k];
			return out;
		},

		getDom () {
			if (!this.stage) {
				this.stage = document.createElement("div");
				this.stage.className = "mms-stage";
				this.setupScrolling();
				this.render();
				// the stage changes size without a window resize too (the editor opening and
				// closing moves its edges): fit the layout to it whenever it does
				if (typeof ResizeObserver === "function") new ResizeObserver(() => this.fit()).observe(this.stage);
			}
			return this.stage;
		},

		/*
		 * Text that doesn't fit its tile scrolls: swipe it (finger) or drag it (mouse, like a
		 * finger), with a little momentum, or use the wheel. Nobody touches it for 30 s: it
		 * glides back to the top, so the mirror never stays scrolled halfway down a list.
		 */
		setupScrolling () {
			const canScroll = (el) => el && el.scrollHeight > el.clientHeight + 2;
			let drag = null;
			this.stage.addEventListener("pointerdown", (e) => {
				if (this.editor?.active) return;
				const el = e.target.closest(SCROLLABLE);
				if (!canScroll(el)) return;
				cancelAnimationFrame(el.__fling);
				drag = { el, y: e.clientY, top: el.scrollTop, moved: false, trail: [[performance.now(), e.clientY]] };
			});
			window.addEventListener("pointermove", (e) => {
				if (!drag) return;
				const dy = e.clientY - drag.y;
				if (!drag.moved && Math.abs(dy) < 8) return;
				drag.moved = true;
				// the canvas is scaled: a finger's pixels are fewer (or more) of the text's
				drag.el.scrollTop = drag.top - dy / (this.canvasScale || 1);
				drag.trail.push([performance.now(), e.clientY]);
				if (drag.trail.length > 6) drag.trail.shift();
				this.scrolled(drag.el);
			});
			const release = () => {
				if (!drag) return;
				const { el, trail, moved } = drag;
				drag = null;
				if (!moved) return;
				// keep sliding at the finger's speed, slowing down
				const [t0, y0] = trail[0];
				const [t1, y1] = trail[trail.length - 1];
				let v = (y1 - y0) / Math.max(16, t1 - t0) / (this.canvasScale || 1); // px per ms
				let last = performance.now();
				const step = (now) => {
					const dt = now - last;
					last = now;
					if (Math.abs(v) < 0.02) return;
					el.scrollTop -= v * dt;
					v *= Math.pow(0.995, dt);
					this.scrolled(el);
					el.__fling = requestAnimationFrame(step);
				};
				el.__fling = requestAnimationFrame(step);
			};
			window.addEventListener("pointerup", release);
			// swipe (or drag the mouse) sideways to turn the page
			let swipe = null;
			this.stage.addEventListener("pointerdown", (e) => {
				if (!this.editor?.active) swipe = { x: e.clientX, y: e.clientY };
			});
			window.addEventListener("pointerup", (e) => {
				if (!swipe) return;
				const dx = e.clientX - swipe.x;
				const dy = e.clientY - swipe.y;
				swipe = null;
				if (Math.abs(dx) > 120 && Math.abs(dx) > 2 * Math.abs(dy)) this.goPage(dx < 0 ? 1 : -1, true);
			});
			window.addEventListener("keydown", (e) => {
				if (this.editor?.active || e.target.closest?.("input, textarea, select")) return;
				if (e.key === "ArrowRight") this.goPage(1, true);
				else if (e.key === "ArrowLeft") this.goPage(-1, true);
			});
			window.addEventListener("pointercancel", release);
			this.stage.addEventListener("wheel", (e) => {
				if (this.editor?.active) return;
				const el = e.target.closest(SCROLLABLE);
				if (!canScroll(el)) return;
				el.scrollTop += e.deltaY / (this.canvasScale || 1);
				this.scrolled(el);
			}, { passive: true });
		},

		/* After scrolling: the fades, and back to the top after 30 s without a touch. */
		scrolled (el) {
			this.updateFade(el);
			el.__pause = Date.now() + 30000; // touched: scrolling by itself waits
			// a widget may redraw its list meanwhile (the agenda does every minute): the timer belongs
			// to the tile, and finds the list that is there by then
			const tile = el.closest("[data-slot]");
			const cls = el.classList[0];
			if (!tile) return;
			clearTimeout(tile.__back);
			tile.__back = setTimeout(() => {
				const cur = tile.querySelector(`.${cls}`) || el;
				cur.scrollTo({ top: 0, behavior: "smooth" });
				setTimeout(() => this.updateFade(cur), 800);
			}, 30000);
		},

		/* A soft fade at the top and/or bottom edge, where there is more to scroll to. */
		updateFade (el) {
			const more = el.scrollHeight > el.clientHeight + 2;
			el.classList.toggle("mms-more-above", more && el.scrollTop > 2);
			el.classList.toggle("mms-more-below", more && el.scrollTop + el.clientHeight < el.scrollHeight - 2);
		},

		notificationReceived (notification, payload, sender) {
			if (notification === "DOM_OBJECTS_CREATED") {
				// other modules' elements exist now: move any placed ones into their slots
				for (const inst of Object.values(this.instances)) inst.attach?.();
				this.fit();
				if (this.config.edit && !this.editor) this.editor = new StudioEditor(this);
				// let the phone page know how big each module is by itself (and again now and then: content changes)
				setTimeout(() => this.reportModuleSizes(), 3000);
				setInterval(() => this.reportModuleSizes(), 60000);
				return;
			}
			const name = sender?.name;
			if (!name || sender === this) return;

			// a module speaking our language: { shape, data }
			if (notification === StudioShapes.PROVIDE) {
				const shape = payload?.shape;
				if (!StudioShapes.SHAPES[shape] || !payload.data || typeof payload.data !== "object") return;
				const id = StudioShapes.providerId(name, shape);
				// not declared in studioProvides (or the list came later): add it now
				if (!this.sources.some((x) => x.id === id)) {
					this.sources = this.sources.concat(StudioShapes.providerSource(name, shape));
					this.feeds[id] = { source: id, shape, data: payload.data, at: Date.now() };
					this.render();
					return;
				}
				this.receive({ source: id, shape, data: payload.data, at: Date.now() });
				return;
			}

			// MagicMirror's own modules broadcasting their data anyway: translate it
			const src = StudioShapes.MODULE_SOURCES[name];
			if (!src || src.notification !== notification) return;
			const id = `mm:${name}`;
			let data;
			try {
				data = src.read(payload, this.feeds[id]?.data); // weather instances (current, forecast) merge
			} catch (err) {
				console.error(`[MMM-Studio] reading ${name}:`, err);
				return;
			}
			this.receive({ source: id, shape: src.shape, data, at: Date.now() });
		},

		/*
		 * Album art as the whole background (settings.albumBackdrop): while music plays, the
		 * cover of the song fills the stage behind the tiles, blurred and darkened (css/widgets.css).
		 * A new song fades over the old one; when the music stops the background comes back.
		 */
		albumBackdrop () {
			if (!this.stage) return;
			const feed = Object.values(this.feeds).find((f) => f.shape === "music" && f.data?.playing);
			const art = this.settings.albumBackdrop && feed ? StudioWidgets.spotifyArt?.(feed.data.playing.image) || "" : "";
			let layer = this.stage.querySelector(":scope > .mms-albumbg");
			if (!layer) {
				layer = document.createElement("div");
				layer.className = "mms-albumbg";
				layer.setAttribute("aria-hidden", "true");
				this.stage.prepend(layer);
			}
			this.stage.classList.toggle("has-album", Boolean(art));
			if (!art || layer.dataset.art === art) return;
			layer.dataset.art = art;
			// load first, then fade the new cover in over the old one
			const img = new Image();
			img.onload = () => {
				if (layer.dataset.art !== art) return;
				const pic = document.createElement("i");
				pic.style.backgroundImage = `url("${art}")`;
				layer.append(pic);
				requestAnimationFrame(() => pic.classList.add("is-in"));
				const old = [...layer.children].slice(0, -1);
				setTimeout(() => old.forEach((o) => o.remove()), 1600);
			};
			img.src = art;
		},

		/* New data for a source: keep it and hand it to every widget bound to it. */
		receive (payload) {
			this.feeds[payload.source] = payload;
			if (payload.shape === "music") this.albumBackdrop();
			for (const [id, inst] of Object.entries(this.instances)) {
				for (const [shape, sourceId] of Object.entries(inst.bound || {})) {
					if (sourceId !== payload.source) continue;
					try {
						inst.onData?.(shape, payload);
						this.fitTile(inst);
					} catch (err) {
						console.error(`[MMM-Studio] data for ${id}:`, err);
					}
				}
			}
		},

		socketNotificationReceived (notification, payload) {
			if (notification === "STUDIO_SETTINGS") {
				// while editing on the mirror, keep the draft on screen; Cancel shows this
				if (this.editor?.active) {
					this.editor.pending = StudioCore.sanitize(payload);
					return;
				}
				this.settings = StudioCore.sanitize(payload);
				this.render();
			} else if (notification === "STUDIO_RESTARTING") {
				// config.js changed: reload once the server is back, so every module starts with its new settings
				const wait = () => fetch("/MMM-Studio/api/settings", { cache: "no-store" })
					.then((r) => (r.ok ? window.location.reload() : setTimeout(wait, 2000)))
					.catch(() => setTimeout(wait, 2000));
				setTimeout(wait, 4000);
			} else if (notification === "STUDIO_SOURCES") {
				// what config.js offers, plus anything a module provided without declaring it
				const list = Array.isArray(payload) ? payload : [];
				const extra = this.sources.filter((x) => !list.some((y) => y.id === x.id));
				this.sources = list.concat(extra);
				this.render(); // bindings may point elsewhere now
			}
		},

		/* ---------- rendering ---------- */

		/* A turned screen (settings.turn) is as tall as the picture is wide. */
		screenIsPortrait () {
			const tall = window.innerHeight >= window.innerWidth;
			return this.settings?.turn ? !tall : tall;
		},

		/* The layout in use: the user's choice, or for "auto" the one that matches the screen. */
		currentLayout () {
			return StudioCore.layoutId(this.settings, this.screenIsPortrait());
		},

		theme () {
			// night mode: switched on, or in its time window
			const settings = Object.assign({}, this.settings, { night: StudioCore.nightNow(this.settings, new Date()) });
			return MirrorTheme.resolveTheme(settings, StudioCore.LAYOUTS[this.currentLayout()].surface);
		},

		/* Once a second: night mode's window, tiles shown only when they have something, scrolling by itself. */
		extrasClock (now) {
			// remembered before redrawing: render() runs tick() again
			const night = StudioCore.nightNow(this.settings, now);
			const was = this.nightWas;
			this.nightWas = night;
			if (was !== undefined && night !== was) return this.render();
			const styles = this.settings.tileStyle || {};
			for (const [id, inst] of Object.entries(this.instances)) {
				const el = this.canvas?.querySelector(`[data-slot="${id}"]`);
				if (!el) continue;
				el.classList.toggle("is-waiting", Boolean(styles[id]?.showWhen && inst.isEmpty?.()));
			}
			const rolling = Object.keys(styles).filter((id) => styles[id].autoscroll);
			if (rolling.length && !this.rollTimer) this.rollTimer = setInterval(() => this.roll(), 50);
			if (!rolling.length && this.rollTimer) {
				clearInterval(this.rollTimer);
				this.rollTimer = null;
			}
		},

		/*
		 * Tiles set to scroll by themselves, a pause at the end, then back to the top.
		 * A tall list glides (about 16 px a second). A short one (a tile of a row or two)
		 * steps a line at a time and rests on each, so it never stops on half a line.
		 */
		roll () {
			if (this.editor?.active || !this.canvas) return;
			const now = Date.now();
			for (const [id, st] of Object.entries(this.settings.tileStyle || {})) {
				if (!st.autoscroll) continue;
				const tile = this.canvas.querySelector(`[data-slot="${id}"]`);
				for (const el of tile ? tile.querySelectorAll(SCROLLABLE) : []) {
					if (el.scrollHeight <= el.clientHeight + 2 || now < (el.__pause || 0)) continue;
					const end = el.scrollHeight - el.clientHeight;
					if (el.__toTop) {
						el.__toTop = false;
						el.scrollTo({ top: 0, behavior: "smooth" });
						el.__pause = now + 4000;
					} else if (el.scrollTop >= end - 1) {
						el.__toTop = true; // at the end: a moment to read, then back up
						el.__pause = now + 4000;
					} else if (el.clientHeight < SHORT_LIST) {
						// the next line below the top one: its top becomes the top
						const next = this.lineTops(el).find((y) => y > el.scrollTop + 2);
						el.scrollTo({ top: Math.min(end, next ?? end), behavior: "smooth" });
						el.__pause = now + 2500;
					} else {
						el.__acc = (el.__acc || 0) + 0.8;
						const step = Math.floor(el.__acc);
						el.__acc -= step;
						if (step) el.scrollTop += step;
					}
					this.updateFade(el);
				}
			}
		},

		/*
		 * Where each line of text starts in a scrolling list, in its own scroll pixels: the
		 * stops for stepping. Read from the text itself, so it works for any module's markup.
		 */
		lineTops (el) {
			const k = this.canvasScale || 1;
			const top = el.getBoundingClientRect().top;
			const tops = [];
			const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.data.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT) });
			const range = document.createRange();
			for (let n = walker.nextNode(); n; n = walker.nextNode()) {
				range.selectNodeContents(n);
				for (const r of range.getClientRects()) if (r.height) tops.push(Math.round((r.top - top) / k + el.scrollTop));
			}
			tops.sort((a, b) => a - b);
			// text side by side (a name and its numbers) is one line: keep the first of tops within a few pixels
			return tops.filter((y, i) => i === 0 || y - tops[i - 1] > 6);
		},

		/* Rebuild slots only when the layout or a slot assignment changed; otherwise just restyle. */
		render () {
			if (!this.stage) return;
			this.applyLook();
			this.renderTiles();
		},

		/*
		 * Only the look: colours, gradients, glass, background, overlay. Cheap enough to run on
		 * every move of a colour wheel or slider (the editor's live preview); widgets, layout and
		 * fitting are left as they are (render() does those).
		 */
		applyLook () {
			if (!this.stage) return;
			const theme = this.theme();
			MirrorTheme.applyTheme(this.stage, theme);
			// a second accent or background colour makes that colour a gradient (StudioCore.gradientVars)
			for (const [k, v] of Object.entries(StudioCore.gradientVars(Object.assign({}, theme.settings, { accent2: this.settings.accent2, background2: this.settings.background2, accentInk: this.settings.accentInk, alpha: this.settings.alpha })))) this.stage.style.setProperty(k, v);
			this.stage.toggleAttribute("data-on-accent", Boolean(this.settings.accentInk)); // css/frame.css
			// Frostiness (0 = the look's own glass, 1..100 = from clear to milky): css/frame.css
			const frost = Number(this.settings.frost) || 0;
			this.stage.toggleAttribute("data-frost", frost > 0);
			this.stage.style.setProperty("--frost", String(frost / 100));
			// the "Clock size" setting as a plain number, for widgets sized by their tile
			this.stage.style.setProperty("--mms-scale", String(this.settings.scale || 1));
			this.stage.dataset.minutes = theme.settings.minutes; // outlined minutes are drawn differently (css/widgets.css)
			this.stage.dataset.corners = theme.settings.corners; // square corners for glass too (css/frame.css)
			// css/nursery.css and css/glass.css redraw for their style; the photo frame is drawn by
			// glass.css too, with css/frame.css on top (data-frame); so is the soft style (css/soft.css, data-soft)
			const style = this.settings.style || "poster";
			this.stage.dataset.style = style === "frame" || style === "soft" ? "glass" : style;
			this.stage.toggleAttribute("data-frame", style === "frame");
			this.stage.toggleAttribute("data-soft", style === "soft");
			this.stage.toggleAttribute("data-turn", Boolean(this.settings.turn)); // drawn a quarter turn (fit())
			// a light background (Lavender, Sand, Peach) draws glass light: milky cards, dark ink
			this.stage.dataset.tone = StudioCore.isLight(theme.settings.background) ? "light" : "dark";
			// how glass is drawn: frosted, Liquid Glass (lib/liquid.js) or visionOS (css/glass.css)
			this.stage.dataset.look = style === "glass" ? StudioCore.glassLook(this.settings.preset) : "";
			this.stage.toggleAttribute("data-liquid", this.stage.dataset.look === "liquid");
			// the glass style's own background photo (blurred behind the cards, css/glass.css); else its gradient
			this.stage.style.setProperty("--mms-wallpaper", this.settings.wallpaper ? `url("/MMM-Studio/image/${this.settings.wallpaper}")` : "none");
			this.stage.classList.toggle("has-wallpaper", Boolean(this.settings.wallpaper));

			this.albumBackdrop();
			// a colour over the background (settings.overlay, overlayColor): above the photo and the album art, under the tiles
			let veil = this.stage.querySelector(":scope > .mms-overlay");
			if (!veil) {
				veil = document.createElement("div");
				veil.className = "mms-overlay";
				veil.setAttribute("aria-hidden", "true");
				const album = this.stage.querySelector(":scope > .mms-albumbg");
				if (album) album.after(veil);
				else this.stage.prepend(veil);
			}
			// with a photo, the background gradient (background2) runs over it too: clear top left, that colour bottom right
			// (under the photo, where the style draws it without one, it would not show)
			const layers = [];
			if (this.settings.background2 && this.settings.wallpaper) layers.push(`linear-gradient(135deg, transparent 15%, color-mix(in srgb, ${this.settings.background2} 60%, transparent))`);
			const veilAmount = Number(this.settings.overlay) || 0;
			if (veilAmount) layers.push(`linear-gradient(color-mix(in srgb, ${this.settings.overlayColor || "#000000"} ${veilAmount}%, transparent) 0 0)`);
			veil.style.background = layers.join(", ") || "none";
			veil.style.opacity = "1";

			if (this.stage.hasAttribute("data-liquid")) StudioLiquid.apply(this.stage);
		},

		renderTiles () {
			const theme = this.theme();
			if (!StudioCore.pageIds(this.settings).includes(this.pageId)) this.pageId = StudioCore.MAIN;
			const tiles = StudioCore.resolveTiles(this.settings, this.currentLayout(), this.pageId);
			const key = JSON.stringify([this.currentLayout(), this.pageId, this.settings.style, tiles, this.settings.showAs, this.settings.tileStyle, this.settings.restyle, this.settings.bind, this.sources.map((x) => [x.id, x.shape])]);
			if (key !== this.layoutKey) {
				this.layoutKey = key;
				this.buildLayout(tiles);
			}
			for (const inst of Object.values(this.instances)) inst.onSettings?.(this.settings, theme);
			this.tick();
			this.fit();
		},

		buildLayout (tiles) {
			for (const inst of Object.values(this.instances)) inst.destroy?.();
			this.instances = {};

			const name = this.currentLayout();
			const layout = StudioCore.LAYOUTS[name];
			const canvas = document.createElement("main");
			canvas.className = `mmp mms-canvas mms-${name}`;
			canvas.setAttribute("aria-label", "Mirror");
			canvas.innerHTML = this.template(name, tiles);
			this.layoutName = name;
			// the layers behind the tiles (album art, the colour over the background) stay
			this.stage.replaceChildren(...this.stage.querySelectorAll(":scope > .mms-albumbg, :scope > .mms-overlay"), canvas);
			this.canvas = canvas;
			this.size = layout.size;

			// the frame: spec line and footer
			for (const [id, widget] of [["header", "header"], ["footer", "footer"]]) {
				this.createWidget(canvas.querySelector(`[data-slot="${id}"]`), { id, kind: "line" }, widget, "", name);
			}

			// section numbers ("01 — Weather") are Poster's; the other styles have plain captions
			const numbers = this.settings.style === "poster" ? StudioCore.tileNumbers(tiles, name) : {};
			for (const tile of tiles) {
				const el = canvas.querySelector(`[data-slot="${tile.id}"]`);
				if (el) this.styleTile(el, tile.id);
				const content = tile.content;
				if (!el || !content) continue;
				const kind = StudioCore.tileKind(tile, name);
				if (content.startsWith("module:")) {
					const [, modName, nth] = /^module:([^:]+)(?::(\d+))?$/.exec(content);
					const how = StudioCore.showAs(this.settings, tile.id, modName);
					if (how === "native") {
						// MMM-Studio's own widget, fed by this module's data (the module keeps running, unseen)
						const own = StudioShapes.MODULE_SOURCES[modName];
						this.createWidget(el, { id: tile.id, kind }, StudioCore.NATIVE[modName], numbers[tile.id] || "", name, own ? { [own.shape]: `mm:${modName}` } : {});
						continue;
					}
					this.instances[tile.id] = this.hostModule(el, { id: tile.id, kind, restyle: how === "theme" }, modName, Number(nth || 1), numbers[tile.id] || "", name);
					continue;
				}
				this.createWidget(el, { id: tile.id, kind }, content, numbers[tile.id] || "", name);
			}
		},

		/* A tile's own style on top of the theme (settings.tileStyle): title, accent, dimmed, rules. */
		styleTile (el, id) {
			const st = (this.settings.tileStyle || {})[id] || {};
			el.classList.toggle("no-label", st.label === false);
			el.classList.toggle("is-dim", st.dim === true);
			el.classList.toggle("no-rules", st.rules === false);
			if (st.accent) {
				el.style.setProperty("--mm-accent", st.accent);
				el.style.setProperty("--mm-accent-ink", MirrorTheme.inkOn(st.accent));
				// solid or italic minutes are drawn in the accent too
				if (this.settings.minutes !== "outline") el.style.setProperty("--mm-min-color", st.accent);
			}
		},

		/*
		 * A built-in widget in a tile. It is drawn as the tile's kind when it has a
		 * version for it, else as its own and scaled down to fit (until widgets get
		 * size classes). Widgets that size themselves (the ticker, the agenda) aren't scaled.
		 */
		createWidget (el, tile, widget, number, layoutName, fromModule) {
			const def = el && StudioWidgets.get(widget);
			if (!def) return; // a widget that isn't built yet
			// the tile's size class, measured now (the observer keeps it up to date)
			let size = { size: "m", w: 0, h: 0 };
			if (tile.kind !== "line") {
				const box = el.getBoundingClientRect();
				const k = this.canvasScale || 1;
				const cs = getComputedStyle(el);
				const w = box.width / k - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
				const h = box.height / k - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
				size = { size: StudioWidgets.sizeClass(w, h), w, h };
				el.dataset.size = size.size;
			}
			const kind = tile.kind === "line" ? "line" : StudioCore.drawKind(widget, tile.kind);
			el.dataset.kind = tile.kind;
			el.dataset.draw = kind;
			const inner = document.createElement("div");
			inner.className = "mms-tile-in";
			el.replaceChildren(inner);
			const bound = {};
			// needs: the data it is drawn from; uses: data it adds when there is some (the baby's plan in the calendar views)
			for (const shape of [...(StudioCore.WIDGETS[widget]?.needs || []), ...(StudioCore.WIDGETS[widget]?.uses || [])]) {
				// shown as "Native": that module's data for its own shape (the ticker's other shapes as usual)
				const id = fromModule?.[shape] || StudioCore.boundSource(this.settings, tile.id, shape, this.sources);
				if (id) bound[shape] = id;
			}
			try {
				const inst = def.create({
					el: inner,
					slot: tile.id,
					kind,
					layout: layoutName,
					number,
					config: this.config,
					locale: this.locale,
					settings: () => this.settings,
					theme: () => this.theme(),
					// the latest data of the source bound to this tile for a shape
					data: (shape) => this.feeds[bound[shape]],
					// { size: tall|strip|s|m|l|wide, w, h } of the tile's content box, in design pixels
					size: () => size,
					page: () => this.pageId, // the page on screen
					// this tile's choice for one of its widget's options (StudioCore.OPTIONS), or the default
					opt: (key) => StudioCore.tileOpt(this.settings, tile.id, key),
					// a button on the mirror changing a setting (the soft style's bar): saved like the editor's changes
					save: (patch) => {
						if (this.settings.editLock) return;
						this.sendSocketNotification("STUDIO_SAVE", { settings: Object.assign({}, this.settings, patch), pin: "" });
					}
				}) || {};
				inst.bound = bound;
				// a last resort now that widgets have size classes: only when content still doesn't fit
				inst.scales = tile.kind !== "line" && !["ticker", "agenda", "zone"].includes(widget);
				inst.inner = inner;
				this.instances[tile.id] = inst;
				if (tile.kind !== "line") {
					// a resized tile (or screen) can change the size class: tell the widget
					this.sizeObserver ??= new ResizeObserver((entries) => {
						for (const entry of entries) entry.target.__studioResize?.(entry.contentRect);
					});
					el.__studioResize = (r) => {
						const next = StudioWidgets.sizeClass(r.width, r.height);
						size = { size: next, w: r.width, h: r.height };
						el.dataset.size = next;
						// every resize, not only a new class: some layouts follow the tile's proportions
						try {
							inst.onResize?.(size);
						} catch (err) {
							console.error(`[MMM-Studio] resize ${widget}:`, err);
						}
						this.fitTile(inst);
					};
					this.sizeObserver.observe(el);
					const prevDestroy = inst.destroy;
					inst.destroy = () => {
						this.sizeObserver.unobserve(el);
						prevDestroy?.call(inst);
					};
				}
				for (const [shape, id] of Object.entries(bound)) {
					if (this.feeds[id]) inst.onData?.(shape, this.feeds[id]); // data already here
				}
			} catch (err) {
				console.error(`[MMM-Studio] widget ${widget} in ${tile.id}:`, err);
				el.replaceChildren();
			}
		},

		/* Scale a widget's content down when it is bigger than its tile. */
		fitTile (inst) {
			const inner = inst.inner;
			const box = inner?.parentElement;
			if (!inst.scales || !box) return;
			inner.style.transform = "";
			inner.style.width = "";
			inner.style.height = "";
			const bw = box.clientWidth;
			const bh = box.clientHeight;
			if (!bw || !bh) return;
			const w = Math.max(inner.scrollWidth, inner.offsetWidth);
			const h = Math.max(inner.scrollHeight, inner.offsetHeight);
			const k = Math.min(1, bw / w, bh / h);
			if (k >= 0.995) return;
			inner.style.width = `${bw / k}px`;
			inner.style.height = `${bh / k}px`;
			inner.style.transform = `scale(${k})`;
		},

		/*
		 * Place another MagicMirror module in a slot: its own element is moved in
		 * (MagicMirror keeps updating it there), scaled down to fit, and given a
		 * numbered label like the built-in widgets. destroy() puts it back.
		 */
		hostModule (el, slot, name, nth, number, layout) {
			const mod = MM.getModules().filter((m) => m.name === name && m !== this)[nth - 1];
			el.innerHTML = "<div class=\"mms-host\"><div class=\"mms-host-label label\"></div><div class=\"mms-host-body\"></div></div>";
			el.firstElementChild.dataset.kind = slot.kind; // skins size things per kind of slot
			const body = el.querySelector(".mms-host-body");
			const OWN = { clock: "Clock", calendar: "Calendar", weather: "Weather", newsfeed: "News", compliments: "Compliments", alert: "Alerts", updatenotification: "Updates" };
			const title = mod?.data.header || (OWN[name] ? StudioI18n.t(OWN[name]) : name.replace(/^MMM-/, "").replace(/([a-z])([A-Z])/g, "$1 $2"));
			el.querySelector(".mms-host-label").textContent = `${number ? `${number} — ` : ""}${title}`;
			if (!mod) {
				body.innerHTML = `<span class="label">${name} is not in config.js</span>`;
				return {};
			}

			el.classList.add("is-hosting");
			let wrapper = null;
			let home = null;
			let observer = null;
			// A module that sets `studioAware: true` draws itself for the slot (it gets
			// STUDIO_HOSTED with the slot's kind and layout) and is not scaled.
			const aware = mod.studioAware === true;
			// Everything else is redrawn in the theme by css/restyle.css (+ skins), unless switched off.
			el.firstElementChild.classList.toggle("mms-restyle", !aware && (slot.restyle ?? StudioCore.restyled(this.settings, slot.id)));

			/*
			 * Fit the module to its tile, whatever size the tile is (sized and resized freely):
			 *  - In theme, text only: the type is what changes. The largest base size (MagicMirror's
			 *    --font-size variables, css/widgets.css) at which everything fits the tile's width and
			 *    height, found by halving; never below a readable minimum, and what doesn't fit then
			 *    scrolls, with a fade. A big tile gets big type, a small tile small type.
			 *  - Otherwise (the module as its maker drew it, or with pictures): the whole module is
			 *    scaled, up to 3x or down, and laid out at the width that gives the largest scale
			 *    (so a long line wraps instead of shrinking everything), centred across the tile.
			 * Measured again when the tile or the module's size changes (the ResizeObserver below);
			 * the same tile with the same text keeps what it found.
			 */
			const MIN_TYPE = 15; // px at design size: smaller is hard to read from across a room
			const MAX_TYPE = 64;
			let fitKey = "";
			const fit = () => {
				if (!wrapper || aware) return;
				const fluid = el.firstElementChild.classList.contains("mms-restyle");
				const room = body.clientHeight;
				const bw = body.clientWidth;
				if (room <= 0 || bw <= 0) return; // not laid out yet; the observer calls again
				const textOnly = !wrapper.querySelector("img, canvas, svg, video, iframe");
				// the tile's size, the text and the module's own size: a web font that arrives late
				// or new text changes the last of these, our own last change does not
				const key = `${bw}x${room}:${fluid}:${textOnly}:${wrapper.textContent.length}:${wrapper.offsetWidth}x${wrapper.offsetHeight}`;
				if (key === fitKey) return;
				this.naturalSizes ??= {};
				const id = `module:${name}${nth > 1 ? `:${nth}` : ""}`;
				// halving: the largest x in [lo, hi] for which ok(x) holds (lo when none does)
				const largest = (lo, hi, ok) => {
					if (ok(hi)) return hi;
					if (!ok(lo)) return lo;
					for (let i = 0; i < 9; i++) {
						const mid = (lo + hi) / 2;
						if (ok(mid)) lo = mid;
						else hi = mid;
					}
					return lo;
				};
				wrapper.style.transform = "none";

				if (fluid && textOnly) {
					wrapper.style.width = "100%";
					const fits = (type) => {
						body.style.setProperty("--mms-type", `${type}px`);
						return wrapper.offsetHeight + type * 0.3 <= room && wrapper.scrollWidth <= bw + 1; // a little room: big type in a tight line-height hangs below its box
					};
					const type = Math.max(MIN_TYPE, Math.floor(largest(MIN_TYPE, Math.min(MAX_TYPE, room / 1.3), fits) * 2) / 2);
					body.style.setProperty("--mms-type", `${type}px`);
					// still too wide at the smallest type (a long line that cannot wrap): scale it to the width
					const sw = wrapper.scrollWidth;
					if (sw > bw + 1) {
						const k = bw / sw;
						wrapper.style.width = `${bw / k}px`;
						wrapper.style.transform = `scale(${k})`;
					}
					this.naturalSizes[id] = [bw, wrapper.offsetHeight];
				} else {
					body.style.removeProperty("--mms-type");
					wrapper.style.width = "max-content";
					const nw = wrapper.offsetWidth;
					const nh = wrapper.offsetHeight;
					if (!nw || !nh) return;
					this.naturalSizes[id] = [nw, nh];
					// laid out at the width that becomes the tile's width once scaled (never wider than it wants)
					const size = (k) => {
						wrapper.style.width = `${Math.min(nw, bw / k)}px`;
						return [Math.max(wrapper.scrollWidth, wrapper.offsetWidth), wrapper.offsetHeight];
					};
					let k = largest(0.2, 3, (x) => {
						const [w, h] = size(x);
						return w * x <= bw + 1 && h * x <= room + 1;
					});
					// text shrunk further gets unreadable: keep 75% and let the rest scroll
					if (textOnly && k < 0.75) k = 0.75;
					const [w] = size(k);
					wrapper.style.transform = `translateX(${Math.max(0, (bw - w * k) / 2)}px) scale(${k})`;
				}
				this.updateFade(body); // more than fits: it scrolls, with a fade where there is more
				fitKey = `${body.clientWidth}x${body.clientHeight}:${fluid}:${textOnly}:${wrapper.textContent.length}:${wrapper.offsetWidth}x${wrapper.offsetHeight}`;
			};

			const attach = () => {
				if (wrapper) return;
				const found = document.getElementById(mod.identifier);
				if (!found) return; // not created yet; DOM_OBJECTS_CREATED calls attach again
				wrapper = found;
				home = { parent: wrapper.parentNode, next: wrapper.nextSibling };
				body.appendChild(wrapper);
				wrapper.classList.add("mms-hosted");
				if (aware) {
					wrapper.classList.add("mms-fluid");
					this.sendNotification("STUDIO_HOSTED", { identifier: mod.identifier, name, kind: slot.kind, layout });
				}
				observer = new ResizeObserver(fit);
				observer.observe(wrapper);
				observer.observe(body);
				fit();
			};

			attach();
			return {
				attach,
				// an arrow function: `this` must stay the module, not this returned object
				destroy: () => {
					observer?.disconnect();
					el.classList.remove("is-hosting");
					if (!wrapper) return;
					wrapper.classList.remove("mms-hosted", "mms-fluid");
					wrapper.style.transform = "";
					if (aware) this.sendNotification("STUDIO_RELEASED", { identifier: mod.identifier, name });
					// back where MagicMirror put it (under the full-screen stage)
					if (home?.parent?.isConnected) home.parent.insertBefore(wrapper, home.next?.parentNode === home.parent ? home.next : null);
				}
			};
		},

		/* The DOM skeleton of each layout. Slots are empty elements widgets draw into. */
		/*
		 * Each module's own size in design pixels, for the phone page: a tile a module is
		 * put in starts about that big. Placed modules were measured by their fit(); the
		 * others are measured where MagicMirror put them (under the stage).
		 */
		reportModuleSizes () {
			const sizes = Object.assign({}, this.naturalSizes);
			const seen = {};
			for (const m of MM.getModules()) {
				if (m === this) continue;
				const n = (seen[m.name] = (seen[m.name] || 0) + 1);
				const id = n === 1 ? `module:${m.name}` : `module:${m.name}:${n}`;
				if (sizes[id]) continue;
				const el = document.getElementById(m.identifier);
				const content = el?.querySelector(".module-content");
				if (!content || !content.offsetWidth) continue;
				// its content's own width (not the width of the region it sits in), capped at the grid's width
				const before = content.style.width;
				content.style.width = "max-content";
				const w = Math.min(content.offsetWidth, StudioCore.LAYOUTS[this.currentLayout()].area[0]);
				content.style.width = `${w}px`;
				const h = content.offsetHeight;
				content.style.width = before;
				if (w && h) sizes[id] = [w, h];
			}
			const key = JSON.stringify(sizes);
			if (key === this.sizesSent) return;
			this.sizesSent = key;
			this.moduleSizes = sizes;
			this.sendSocketNotification("STUDIO_MODULE_SIZES", sizes);
		},

		/* ---------- pages ---------- */

		/* Dots for the pages (only when there is more than one), the one on screen filled. */
		pagesHtml () {
			const ids = StudioCore.pageIds(this.settings);
			if (ids.length < 2) return "";
			const name = (id) => (id === StudioCore.MAIN ? "Main" : StudioCore.pageOf(this.settings, id).name);
			return `<div class="mms-pages" aria-label="Page ${ids.indexOf(this.pageId) + 1} of ${ids.length}: ${name(this.pageId)}">
				${ids.map((id) => `<i class="${id === this.pageId ? "is-on" : ""}" title="${name(id)}"></i>`).join("")}</div>`;
		},

		/* Show another page: a page id, or +1 / -1. `manual`: chosen by hand, so it stays a while. */
		goPage (to, manual) {
			const ids = StudioCore.pageIds(this.settings);
			if (ids.length < 2 && to !== StudioCore.MAIN) return;
			const i = ids.indexOf(this.pageId);
			const next = typeof to === "number" ? ids[(i + to + ids.length) % ids.length] : ids.includes(to) ? to : StudioCore.MAIN;
			if (manual) this.manualUntil = Date.now() + 120000;
			this.nextRotate = Date.now() + (this.settings.pageRotate || 0) * 1000;
			if (next === this.pageId) return;
			this.pageId = next;
			// a quick fade between pages
			this.canvas?.classList.add("is-turning");
			setTimeout(() => {
				this.render();
				this.editor?.attach();
				this.editor?.renderPanel();
			}, 160);
		},

		/* Once a second: rotation and the schedule (not while editing). */
		pageClock (now) {
			const t = now.getTime();
			// the schedule acts when its page changes (a page's time starts or ends), not every second
			const wanted = StudioCore.scheduledPage(this.settings, now);
			const changed = wanted !== this.scheduled;
			this.scheduled = wanted;
			if (this.editor?.active || StudioCore.pageIds(this.settings).length < 2) return;
			if (changed && t > this.manualUntil) return this.goPage(wanted);
			if (this.settings.pageRotate && t > this.manualUntil && t >= (this.nextRotate || 0)) this.goPage(1);
		},

		/* The canvas: grid lines, the spec line, the tile grid, the footer. */
		template (layoutName, tiles) {
			const l = StudioCore.LAYOUTS[layoutName];
			// a grid line every few columns (the poster's rules), as fractions so they hold when stretched
			const every = layoutName === "landscape" ? 3 : 2;
			const lines = [];
			for (let c = every; c < l.cols; c += every) lines.push(`<div class="mmp-grid" aria-hidden="true" style="--c:${c / l.cols}"></div>`);
			const tileHtml = tiles.map((t) => {
				const cls = ["mms-slot", "mms-tile"];
				if (t.x === 0) cls.push("is-first");
				if (t.x + t.w === l.cols) cls.push("is-last");
				if (t.y === 0) cls.push("is-top");
				return `<div class="${cls.join(" ")}" data-slot="${t.id}" data-kind="${StudioCore.tileKind(t, layoutName)}" style="grid-column:${t.x + 1} / span ${t.w};grid-row:${t.y + 1} / span ${t.h}"></div>`;
			}).join("");
			return `
				${lines.join("")}
				<div class="mms-slot mms-line" data-slot="header"></div>
				<div class="mms-grid" style="grid-template-columns:repeat(${l.cols},minmax(0,1fr));grid-template-rows:repeat(${l.rows},minmax(0,1fr))">${tileHtml}</div>
				<div class="mms-slot mms-line" data-slot="footer"></div>
				${this.pagesHtml()}`;
		},

		tick () {
			const now = new Date();
			this.pageClock(now);
			this.extrasClock(now);
			// lists change length with new data: keep their "more" fades right
			if (now.getSeconds() % 2 === 0 && this.canvas) for (const el of this.canvas.querySelectorAll(SCROLLABLE)) this.updateFade(el);
			// content changes size now and then (a longer date, new data): refit every 10 s
			if (now.getSeconds() % 10 === 0) for (const inst of Object.values(this.instances)) this.fitTile(inst);
			// widgets redraw their small glass parts (the next-moment boxes): give new ones their lens
			if (this.stage?.hasAttribute("data-liquid")) StudioLiquid.apply(this.stage);
			for (const [id, inst] of Object.entries(this.instances)) {
				try {
					inst.tick?.(now);
				} catch (err) {
					console.error(`[MMM-Studio] tick ${id}:`, err);
				}
			}
		},

		/*
		 * Fill the screen without bars or overflow. The design size is the minimum:
		 * the layout is scaled so that size fits in both directions, then stretched
		 * to the screen's proportions. The extra room goes to the flexible parts
		 * (the reflection zone, the columns), so nothing is cut off or overlaps.
		 * Only a layout forced against the screen's orientation is letterboxed.
		 */
		fit () {
			if (!this.canvas || !this.size) return;
			const [w, h] = this.size;
			// the stage's own size: the whole screen, or less while editing (room for the toolbar and panel)
			// a screen hung on its side: the layout is fitted to the turned screen, then turned with it
			// (not while editing: the editor's frames are laid over an upright layout, so it is shown upright then)
			const upright = !!(this.settings.turn && this.editor?.active);
			const turn = upright ? 0 : this.settings.turn === "left" ? -90 : this.settings.turn === "right" ? 90 : 0;
			const sw = this.stage.clientWidth || window.innerWidth;
			const sh = this.stage.clientHeight || window.innerHeight;
			const vw = turn ? sh : sw;
			const vh = turn ? sw : sh;
			const k = Math.min(vw / w, vh / h);
			// A layout forced against the screen's orientation keeps its own proportions
			// (with bars); stretching landscape down a tall screen would just look broken.
			const matches = !upright && (h >= w) === this.screenIsPortrait();
			this.canvas.style.width = `${matches ? vw / k : w}px`;
			this.canvas.style.height = `${matches ? vh / k : h}px`;
			this.canvas.style.transform = `${turn ? `rotate(${turn}deg) ` : ""}scale(${k})`;
			this.canvasScale = k;
			// widgets that drop what doesn't fit measure again at the new size; others are scaled to their tile
			for (const inst of Object.values(this.instances)) {
				try {
					inst.fit?.();
					this.fitTile(inst);
				} catch (err) {
					console.error("[MMM-Studio] fit:", err);
				}
			}
			StudioLiquid.apply(this.stage); // Liquid Glass maps follow every surface's size
		}
	});
}());
