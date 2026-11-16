/* global Module, MirrorTheme, StudioCore, StudioWidgets */
/*
 * MMM-Studio — theming and layout engine.
 *
 * Draws a full-screen layout of named slots, fills each slot with a widget,
 * and applies the theme tokens from mirror-theme.js. Settings live in
 * node_helper (saved to config/studio-settings.json) and arrive here over the
 * socket, so the mirror, the phone page and the touch panel stay in sync.
 */
(function () {
	Module.register("MMM-Studio", {
		defaults: {
			touch: false,           // show the touch panel button (phase 5)
			settingsPin: "",        // the phone page asks for this before saving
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
				this.file("lib/widgets.js"),
				this.file("widgets/header.js"),
				this.file("widgets/clock.js"),
				this.file("widgets/greeting.js"),
				this.file("widgets/sun.js"),
				this.file("widgets/footer.js")
			];
		},

		getStyles () {
			return [this.file("css/fonts.css"), this.file("css/studio.css"), this.file("css/widgets.css")];
		},

		start () {
			this.settings = StudioCore.sanitize(this.initialSettings());
			this.instances = {};
			this.layoutKey = "";
			this.sendSocketNotification("STUDIO_HELLO", { initial: this.initialSettings() });
			setInterval(() => this.tick(), 1000);
			window.addEventListener("resize", () => this.fit());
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

		notificationReceived (notification) {
			if (notification === "DOM_OBJECTS_CREATED") this.fit();
		},

		socketNotificationReceived (notification, payload) {
			if (notification !== "STUDIO_SETTINGS") return;
			this.settings = StudioCore.sanitize(payload);
			this.render();
		},

		/* ---------- rendering ---------- */

		theme () {
			return MirrorTheme.resolveTheme(this.settings, StudioCore.layoutOf(this.settings).surface);
		},

		/* Rebuild slots only when the layout or a slot assignment changed; otherwise just restyle. */
		render () {
			if (!this.stage) return;
			const theme = this.theme();
			MirrorTheme.applyTheme(this.stage, theme);

			const slots = StudioCore.resolveSlots(this.settings);
			const key = JSON.stringify([this.settings.layout, slots]);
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

			const layout = StudioCore.layoutOf(this.settings);
			const canvas = document.createElement("main");
			canvas.className = `mmp mms-canvas mms-${this.settings.layout}`;
			canvas.setAttribute("aria-label", "Mirror");
			canvas.innerHTML = this.template(this.settings.layout);
			this.stage.replaceChildren(canvas);
			this.canvas = canvas;
			this.size = layout.size;

			const numbers = StudioCore.sectionNumbers(this.settings);
			for (const slot of layout.slots) {
				const el = canvas.querySelector(`[data-slot="${slot.id}"]`);
				const name = slots[slot.id];
				const def = name && StudioWidgets.get(name);
				if (!el || !def) continue; // empty slot, or a widget that isn't built yet
				try {
					this.instances[slot.id] = def.create({
						el,
						slot: slot.id,
						kind: slot.kind,
						number: numbers[slot.id] || "",
						config: this.config,
						locale: this.config.locale,
						settings: () => this.settings,
						theme: () => this.theme()
					}) || {};
				} catch (err) {
					console.error(`[MMM-Studio] widget ${name} in ${slot.id}:`, err);
					el.replaceChildren();
				}
			}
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

		/* Scale the layout's design size to fit the screen. */
		fit () {
			if (!this.canvas || !this.size) return;
			const [w, h] = this.size;
			const k = Math.min(window.innerWidth / w, window.innerHeight / h);
			this.canvas.style.transform = `scale(${k})`;
		}
	});
}());
