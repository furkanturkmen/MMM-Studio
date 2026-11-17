/*
 * Server side of MMM-Studio: owns the settings.
 *
 * - Loads config/studio-settings.json; when there is none yet, starts from the
 *   options in config.js, then the defaults.
 * - Every change goes through StudioCore.sanitize(), is saved, and is
 *   broadcast to every connected mirror over the socket.
 * - JSON API for the phone settings page on MagicMirror's own express server:
 *     GET  /MMM-Studio/api/settings
 *     POST /MMM-Studio/api/settings   { settings, pin? }  (partial: only the keys given change)
 *     GET  /MMM-Studio/api/sources          source types, shapes, configured sources (secrets masked)
 *     POST /MMM-Studio/api/sources          { sources, pin? }  (the whole list)
 *     POST /MMM-Studio/api/sources/test     { source, pin? }   fetch once, for trying a source before saving
 *   LAN only through MagicMirror's ipWhitelist; optional settingsPin.
 * - Data: the sources in config/studio-sources.json (lib/source-store.js), each
 *   polled while some screen draws it.
 * - The phone settings page at /MMM-Studio/settings (public/settings.*).
 */
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const express = require("express");
const NodeHelper = require("node_helper");
const Log = require("logger");
const StudioCore = require("./lib/studio-core.js");
const Shapes = require("./lib/shapes.js");
const { SourceStore, publicTypes } = require("./lib/source-store.js");

module.exports = NodeHelper.create({
	start () {
		const root = global.root_path || path.resolve(__dirname, "..", "..");
		this.file = path.join(root, "config", "studio-settings.json");
		this.settings = null;
		this.store = new SourceStore(
			path.join(root, "config", "studio-sources.json"),
			() => this.moduleConfig(),
			(msg) => this.sendSocketNotification("STUDIO_DATA", msg),
			Log
		);
		this.registerApi();
	},

	/* The module's options from config.js, read server-side. */
	moduleConfig () {
		const entry = (global.config?.modules || []).find((m) => m.module === this.name);
		return entry?.config || {};
	},

	initialFromConfig (cfg) {
		const out = {};
		for (const k of Object.keys(StudioCore.DEFAULTS)) if (cfg[k] !== undefined) out[k] = cfg[k];
		return out;
	},

	ensureLoaded (initial) {
		if (this.settings) return;
		try {
			this.settings = StudioCore.sanitize(JSON.parse(fs.readFileSync(this.file, "utf8")));
			return;
		} catch (err) {
			if (err.code !== "ENOENT") Log.warn(`ignoring unreadable ${this.file}: ${err.message}`);
		}
		this.settings = StudioCore.sanitize(initial || this.initialFromConfig(this.moduleConfig()));
	},

	save () {
		// write then rename, so a crash mid-write never leaves half a file
		const tmp = `${this.file}.tmp`;
		fs.writeFileSync(tmp, `${JSON.stringify(this.settings, null, 2)}\n`);
		fs.renameSync(tmp, this.file);
	},

	update (input) {
		this.settings = StudioCore.sanitize(input);
		this.save();
		this.sendSocketNotification("STUDIO_SETTINGS", this.settings);
		return this.settings;
	},

	socketNotificationReceived (notification, payload) {
		if (notification === "STUDIO_HELLO") {
			this.ensureLoaded(payload?.initial);
			this.sendSocketNotification("STUDIO_SETTINGS", this.settings);
			this.sendSocketNotification("STUDIO_SOURCES", this.sourceList());
		} else if (notification === "STUDIO_NEED") {
			for (const id of payload?.sources || []) this.store.start(id);
		} else if (notification === "STUDIO_SAVE") {
			// from the touch panel on the mirror itself
			this.update(payload);
		}
	},

	/* Every source a widget can draw: the configured ones plus MagicMirror's own modules ("mm:calendar"). */
	sourceList () {
		// status: whether the last fetch failed (only for sources some screen uses)
		const status = (id) => {
			const l = this.store.latest[id];
			return l ? { ok: !l.error, error: l.error || "" } : null;
		};
		return [...this.store.publicList().map((x) => ({ ...x, status: status(x.id) })), ...Shapes.moduleSources(global.config?.modules)];
	},

	/*
	 * Placeable modules, each marked `aware` when it draws itself for a slot
	 * (studioAware: true in its code), so the phone page knows the restyle
	 * switch doesn't apply to it. Read once per module.
	 */
	placeable () {
		const list = StudioCore.placeableModules(global.config?.modules);
		this.awareCache ??= {};
		const root = global.root_path || path.resolve(__dirname, "..", "..");
		for (const entry of Object.values(list)) {
			const name = entry.module;
			if (!(name in this.awareCache)) {
				const file = [path.join(root, "modules", name, `${name}.js`), path.join(root, "defaultmodules", name, `${name}.js`)].find((f) => fs.existsSync(f));
				try {
					this.awareCache[name] = Boolean(file) && /studioAware\s*:\s*true/.test(fs.readFileSync(file, "utf8"));
				} catch {
					this.awareCache[name] = false;
				}
			}
			entry.aware = this.awareCache[name];
		}
		return list;
	},

	pinOk (given) {
		const pin = String(this.moduleConfig().settingsPin || "");
		if (!pin) return true;
		const a = Buffer.from(String(given || ""));
		const b = Buffer.from(pin);
		return a.length === b.length && crypto.timingSafeEqual(a, b);
	},

	registerApi () {
		const api = express.Router();
		api.use(express.json({ limit: "32kb" }));

		api.get("/settings", (req, res) => {
			this.ensureLoaded();
			res.set("Cache-Control", "no-store");
			res.json({
				settings: this.settings,
				pinRequired: Boolean(this.moduleConfig().settingsPin),
				layouts: Object.fromEntries(Object.entries(StudioCore.LAYOUTS).map(([id, l]) => [id, { label: l.label, slots: l.slots, defaults: l.defaults }])),
				// built-in widgets plus the other modules in config.js that can be placed in a slot
				widgets: { ...StudioCore.WIDGETS, ...this.placeable() }
			});
		});

		api.post("/settings", (req, res) => {
			if (!this.pinOk(req.body?.pin)) return res.status(403).json({ error: "Wrong PIN" });
			if (!req.body || typeof req.body.settings !== "object") return res.status(400).json({ error: "Expected { settings }" });
			try {
				this.ensureLoaded();
				// a partial update only changes what it names; the rest stays as it is
				res.json({ settings: this.update({ ...this.settings, ...req.body.settings }), savedAt: new Date().toISOString() });
			} catch (err) {
				Log.error(`save failed: ${err.message}`);
				res.status(500).json({ error: "Could not save settings" });
			}
		});

		api.get("/sources", (req, res) => {
			res.set("Cache-Control", "no-store");
			res.json({ types: publicTypes(), shapes: Shapes.SHAPES, sources: this.sourceList() });
		});

		api.post("/sources", (req, res) => {
			if (!this.pinOk(req.body?.pin)) return res.status(403).json({ error: "Wrong PIN" });
			if (!Array.isArray(req.body?.sources)) return res.status(400).json({ error: "Expected { sources: [...] }" });
			try {
				this.store.save(req.body.sources);
				const list = this.sourceList();
				this.sendSocketNotification("STUDIO_SOURCES", list);
				res.json({ sources: list });
			} catch (err) {
				Log.error(`saving sources failed: ${err.message}`);
				res.status(500).json({ error: "Could not save sources" });
			}
		});

		api.post("/sources/test", async (req, res) => {
			if (!this.pinOk(req.body?.pin)) return res.status(403).json({ error: "Wrong PIN" });
			const result = await this.store.test(req.body?.source);
			res.json(result);
		});

		this.expressApp.use(`/${this.name}/api`, api);

		// the phone settings page
		this.expressApp.get(`/${this.name}/settings`, (req, res) => {
			res.set("Cache-Control", "no-store");
			res.sendFile(path.join(__dirname, "public", "settings.html"));
		});
	}
});
