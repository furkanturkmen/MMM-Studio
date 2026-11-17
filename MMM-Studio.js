/* global Module, MM, MirrorTheme, StudioCore, StudioShapes, StudioWidgets */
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
	Module.register("MMM-Studio", {
		defaults: {
			touch: false,           // show the touch panel button (phase 5)
			settingsPin: "",        // the phone page asks for this before saving
			allowConfigEdit: false, // let the phone page edit other modules' settings in config.js (restarts MagicMirror)
			title: "Mirror/OS — Vol.01",
			locale: "en-GB",
			lat: 52.3676,           // Amsterdam
			lon: 4.9041
			// plus any key of StudioCore.DEFAULTS as an initial setting (preset, accent, layout, slots, ...)
		},

		getScripts () {
			return [
				this.file("theme/mirror-theme.js"),
				this.file("lib/studio-core.js"),
				this.file("lib/shapes.js"),
				this.file("lib/widgets.js"),
				this.file("widgets/header.js"),
				this.file("widgets/clock.js"),
				this.file("widgets/greeting.js"),
				this.file("widgets/sun.js"),
				this.file("widgets/footer.js"),
				this.file("widgets/weather.js"),
				this.file("widgets/agenda.js"),
				this.file("widgets/nowplaying.js"),
				this.file("widgets/uptime.js"),
				this.file("widgets/ticker.js")
			];
		},

		getStyles () {
			return [this.file("css/fonts.css"), this.file("css/studio.css"), this.file("css/widgets.css"), this.file("css/restyle.css"), this.file("css/skins.css")];
		},

		start () {
			this.settings = StudioCore.sanitize(this.initialSettings());
			this.instances = {};
			this.layoutKey = "";
			this.feeds = {}; // source id -> latest { shape, data, error, at } (not this.data: MagicMirror uses that)
			this.sources = []; // [{ id, shape, label, ... }] from the server, mm: ones included
			this.sendSocketNotification("STUDIO_HELLO", { initial: this.initialSettings() });
			setInterval(() => this.tick(), 1000);
			// an orientation flip can change the layout ("auto"); otherwise just refit
			window.addEventListener("resize", () => (this.currentLayout() !== this.layoutName ? this.render() : this.fit()));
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
				this.render();
			}
			return this.stage;
		},

		notificationReceived (notification, payload, sender) {
			if (notification === "DOM_OBJECTS_CREATED") {
				// other modules' elements exist now: move any placed ones into their slots
				for (const inst of Object.values(this.instances)) inst.attach?.();
				this.fit();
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

		/* New data for a source: keep it and hand it to every widget bound to it. */
		receive (payload) {
			this.feeds[payload.source] = payload;
			for (const [id, inst] of Object.entries(this.instances)) {
				for (const [shape, sourceId] of Object.entries(inst.bound || {})) {
					if (sourceId !== payload.source) continue;
					try {
						inst.onData?.(shape, payload);
					} catch (err) {
						console.error(`[MMM-Studio] data for ${id}:`, err);
					}
				}
			}
		},

		socketNotificationReceived (notification, payload) {
			if (notification === "STUDIO_SETTINGS") {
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

		screenIsPortrait () {
			return window.innerHeight >= window.innerWidth;
		},

		/* The layout in use: the user's choice, or for "auto" the one that matches the screen. */
		currentLayout () {
			return StudioCore.layoutId(this.settings, this.screenIsPortrait());
		},

		theme () {
			return MirrorTheme.resolveTheme(this.settings, StudioCore.LAYOUTS[this.currentLayout()].surface);
		},

		/* Rebuild slots only when the layout or a slot assignment changed; otherwise just restyle. */
		render () {
			if (!this.stage) return;
			const theme = this.theme();
			MirrorTheme.applyTheme(this.stage, theme);

			const slots = StudioCore.resolveSlots(this.settings);
			const key = JSON.stringify([this.currentLayout(), slots, this.settings.restyle, this.settings.bind, this.sources.map((x) => [x.id, x.shape])]);
			if (key !== this.layoutKey) {
				this.layoutKey = key;
				this.buildLayout(slots);
			}
			for (const inst of Object.values(this.instances)) inst.onSettings?.(this.settings, theme);
			this.tick();
			this.fit();
		},

		buildLayout (slots) {
			for (const inst of Object.values(this.instances)) inst.destroy?.();
			this.instances = {};

			const name = this.currentLayout();
			const layout = StudioCore.LAYOUTS[name];
			const canvas = document.createElement("main");
			canvas.className = `mmp mms-canvas mms-${name}`;
			canvas.setAttribute("aria-label", "Mirror");
			canvas.innerHTML = this.template(name);
			this.layoutName = name;
			this.stage.replaceChildren(canvas);
			this.canvas = canvas;
			this.size = layout.size;

			const numbers = StudioCore.sectionNumbers(this.settings);
			for (const slot of layout.slots) {
				const el = canvas.querySelector(`[data-slot="${slot.id}"]`);
				const widget = slots[slot.id];
				if (el && widget && widget.startsWith("module:")) {
					const [, modName, nth] = /^module:([^:]+)(?::(\d+))?$/.exec(widget);
					this.instances[slot.id] = this.hostModule(el, slot, modName, Number(nth || 1), numbers[slot.id] || "", name);
					continue;
				}
				const def = widget && StudioWidgets.get(widget);
				if (!el || !def) continue; // empty slot, or a widget that isn't built yet
				const bound = {};
				for (const shape of StudioCore.WIDGETS[widget]?.needs || []) {
					const id = StudioCore.boundSource(this.settings, slot.id, shape, this.sources);
					if (id) bound[shape] = id;
				}
				try {
					this.instances[slot.id] = def.create({
						el,
						slot: slot.id,
						kind: slot.kind,
						layout: name,
						number: numbers[slot.id] || "",
						config: this.config,
						locale: this.config.locale,
						settings: () => this.settings,
						theme: () => this.theme(),
						// the latest data of the source bound to this slot for a shape
						data: (shape) => this.feeds[bound[shape]]
					}) || {};
					const inst = this.instances[slot.id];
					inst.bound = bound;
					for (const [shape, id] of Object.entries(bound)) {
						if (this.feeds[id]) inst.onData?.(shape, this.feeds[id]); // data already here
					}
				} catch (err) {
					console.error(`[MMM-Studio] widget ${widget} in ${slot.id}:`, err);
					el.replaceChildren();
				}
			}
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
			const title = mod?.data.header || name.replace(/^MMM-/, "").replace(/([a-z])([A-Z])/g, "$1 $2");
			el.querySelector(".mms-host-label").textContent = `${number ? `${number} — ` : ""}${title}`;
			if (!mod) {
				body.innerHTML = `<span class="label">${name} is not in config.js</span>`;
				return {};
			}

			// In portrait a column grows with its content, so it gets a ceiling. Everywhere else the
			// slot has a fixed size (cells, the band) or takes what is left in its column (landscape),
			// and the module is fitted into exactly that.
			const maxHeight = slot.kind === "half" && layout === "portrait" ? 460 : null;
			el.classList.add("is-hosting");
			let wrapper = null;
			let home = null;
			let observer = null;
			// A module that sets `studioAware: true` draws itself for the slot (it gets
			// STUDIO_HOSTED with the slot's kind and layout) and is not scaled.
			const aware = mod.studioAware === true;
			// Everything else is redrawn in the theme by css/restyle.css (+ skins), unless switched off.
			el.firstElementChild.classList.toggle("mms-restyle", !aware && StudioCore.restyled(this.settings, slot.id));

			const fit = () => {
				if (!wrapper || aware) return;
				const fluid = el.firstElementChild.classList.contains("mms-restyle");
				const room = maxHeight ?? body.clientHeight;
				const bw = body.clientWidth;
				if (room <= 0 || bw <= 0) return; // not laid out yet; the observer calls again
				wrapper.style.transform = "none";
				wrapper.style.width = "";
				let w = wrapper.offsetWidth;
				let h = wrapper.offsetHeight;
				if (!w || !h) return;
				let k = Math.min(1, bw / w, room / h);
				if (fluid && k < 1) {
					// A restyled module fills the slot's width. Too tall? Scale it, and widen it by
					// the same factor so it still fills the width (text then wraps less, too).
					wrapper.style.width = `${bw / k}px`;
					h = wrapper.offsetHeight;
					w = wrapper.offsetWidth;
					k = Math.min(1, bw / w, room / h);
				}
				wrapper.style.transform = `scale(${k})`;
				if (maxHeight) body.style.height = `${Math.ceil(h * k)}px`;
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
		template (layout) {
			const slot = (id) => `<div class="mms-slot" data-slot="${id}"></div>`;
			if (layout === "portrait") {
				return `
					<div class="mmp-grid" aria-hidden="true"></div>
					<div class="mmp-grid" aria-hidden="true"></div>
					<div class="mmp-grid" aria-hidden="true"></div>
					${slot("header")}
					${slot("hero")}
					<div class="mmp-middle">
						${slot("edge-left")}
						<div class="mmp-zone"><span>[ Reflection zone ]</span></div>
						${slot("edge-right")}
					</div>
					<section class="mmp-bottom">
						<div class="mmp-two">${slot("half-left")}${slot("half-right")}</div>
						<div class="mmp-strip">${slot("cell-1")}${slot("cell-2")}${slot("cell-3")}</div>
						${slot("band")}
						${slot("footer")}
					</section>`;
			}
			if (layout === "landscape") {
				return `
					<div class="mmp-grid" aria-hidden="true"></div>
					<div class="mmp-grid" aria-hidden="true"></div>
					<div class="mmp-grid" aria-hidden="true"></div>
					<div class="mmp-grid" aria-hidden="true"></div>
					<div class="mmp-grid" aria-hidden="true"></div>
					${slot("header")}
					<div class="mmp-body">
						<div class="mmp-col mmp-col-left">
							${slot("hero")}
							<div class="mmp-spacer"></div>
							${slot("half-left")}
						</div>
						<div class="mmp-middle">
							${slot("edge-left")}
							<div class="mmp-zone"><span>[ Reflection zone ]</span></div>
							${slot("edge-right")}
						</div>
						<div class="mmp-col mmp-col-right">
							${slot("half-right")}
							<div class="mmp-spacer"></div>
							<div class="mmp-strip">${slot("cell-1")}${slot("cell-2")}${slot("cell-3")}</div>
						</div>
					</div>
					${slot("band")}
					${slot("footer")}`;
			}
			return "";
		},

		tick () {
			const now = new Date();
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
			const vw = window.innerWidth;
			const vh = window.innerHeight;
			const k = Math.min(vw / w, vh / h);
			// A layout forced against the screen's orientation keeps its own proportions
			// (with bars); stretching landscape down a tall screen would just look broken.
			const matches = (h >= w) === this.screenIsPortrait();
			this.canvas.style.width = `${matches ? vw / k : w}px`;
			this.canvas.style.height = `${matches ? vh / k : h}px`;
			this.canvas.style.transform = `scale(${k})`;
			// widgets that drop what doesn't fit measure again at the new size
			for (const inst of Object.values(this.instances)) {
				try {
					inst.fit?.();
				} catch (err) {
					console.error("[MMM-Studio] fit:", err);
				}
			}
		}
	});
}());
