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
 *     GET  /MMM-Studio/api/sources   shapes, and which module offers which (lib/shapes.js)
 *     GET  /MMM-Studio/api/modules   config.js's modules list, positions, installed modules and their defaults
 *     POST /MMM-Studio/api/modules   { modules, pin? }  rewrite config.js's modules (backup kept), then restart
 *     POST /MMM-Studio/api/language  { language, pin? } set config.js's language and locale (backup kept), then restart
 *       Only with allowConfigEdit: true in MMM-Studio's config; MagicMirror must run under
 *       something that starts it again (Docker restart policy, pm2, systemd).
 *   LAN only through MagicMirror's ipWhitelist; optional settingsPin.
 * - MMM-Studio fetches no data: other modules do, and the mirror reads their
 *   broadcasts in the browser. Here we only list which module offers what.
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
const ConfigFile = require("./lib/config-file.js");
const StudioI18n = require("./lib/i18n.js");

module.exports = NodeHelper.create({
	start () {
		const root = global.root_path || path.resolve(__dirname, "..", "..");
		this.file = path.join(root, "config", "studio-settings.json");
		this.imageDir = path.join(root, "config", "studio-images"); // the glass style's background and header photo
		this.settings = null;
		this.moduleFiles = {}; // module name -> its source, read once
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
		} else if (notification === "STUDIO_MODULE_SIZES") {
			// how big each module is by itself, measured on the mirror: [w, h] in design pixels
			this.moduleSizes = {};
			for (const [id, wh] of Object.entries(payload || {})) {
				if (/^module:[A-Za-z0-9_-]{1,64}(:\d+)?$/.test(id) && Array.isArray(wh) && wh.every((n) => Number.isFinite(n) && n > 0 && n < 5000)) this.moduleSizes[id] = wh.map(Math.round);
			}
		} else if (notification === "STUDIO_SAVE") {
			// from the editor on the mirror itself: { settings, pin }
			if (!payload || typeof payload.settings !== "object") return;
			if (!this.pinOk(payload.pin)) {
				Log.warn("layout edit on the mirror refused: wrong PIN");
				this.sendSocketNotification("STUDIO_SETTINGS", this.settings); // back to what is saved
				return;
			}
			this.update({ ...payload.settings, wallpaper: this.settings.wallpaper, avatar: this.settings.avatar });
		}
	},

	/* A module's main file, read once (for studioAware / studioProvides). */
	moduleSource (name) {
		if (!(name in this.moduleFiles)) {
			const root = global.root_path || path.resolve(__dirname, "..", "..");
			const file = [path.join(root, "modules", name, `${name}.js`), path.join(root, "defaultmodules", name, `${name}.js`)].find((f) => fs.existsSync(f));
			try {
				this.moduleFiles[name] = file ? fs.readFileSync(file, "utf8") : "";
			} catch {
				this.moduleFiles[name] = "";
			}
		}
		return this.moduleFiles[name];
	},

	/* The shapes a module declares with studioProvides: ["media", ...]. */
	provides (name) {
		const m = /studioProvides\s*:\s*\[([^\]]*)\]/.exec(this.moduleSource(name));
		return m ? (m[1].match(/[a-z]+/g) || []) : [];
	},

	/*
	 * Every module on this MagicMirror, for the phone page's Modules section:
	 * MagicMirror's own and the installed ones, whether config.js uses them,
	 * and what MMM-Studio can do with each (place it, redraw it, read its data).
	 */
	/* Module folders: MagicMirror's own, and the installed ones. */
	installedModules () {
		const root = global.root_path || path.resolve(__dirname, "..", "..");
		const list = (dir) => {
			try {
				return fs.readdirSync(dir, { withFileTypes: true })
					.filter((d) => d.isDirectory() && fs.existsSync(path.join(dir, d.name, `${d.name}.js`)))
					.map((d) => d.name);
			} catch {
				return [];
			}
		};
		const builtIn = list(path.join(root, "defaultmodules"));
		const installed = list(path.join(root, "modules")).filter((n) => !builtIn.includes(n));
		const file = (name) => path.join(root, builtIn.includes(name) ? "defaultmodules" : "modules", name, `${name}.js`);
		return { builtIn, installed, file };
	},

	/* A module's defaults (cached: module files don't change while running). */
	defaultsOf (name) {
		this.defaultsCache ??= {};
		if (!(name in this.defaultsCache)) this.defaultsCache[name] = ConfigFile.moduleDefaults(this.installedModules().file(name));
		return this.defaultsCache[name];
	},

	modulesInfo () {
		const root = global.root_path || path.resolve(__dirname, "..", "..");
		const description = (dir, name) => {
			try {
				return JSON.parse(fs.readFileSync(path.join(dir, name, "package.json"), "utf8")).description || "";
			} catch {
				return "";
			}
		};
		const cfg = (global.config?.modules || []).filter((m) => m && m.module && !m.disabled);
		const { builtIn, installed } = this.installedModules();
		return [...builtIn.map((n) => [n, true]), ...installed.map((n) => [n, false])]
			.filter(([name]) => name !== this.name)
			.map(([name, isBuiltIn]) => {
				const t = Shapes.MODULE_SOURCES[name];
				const offers = [
					...(t ? [{ shape: t.shape, how: "read" }] : []),
					...this.provides(name).filter((x) => Shapes.SHAPES[x]).map((shape) => ({ shape, how: "handed" }))
				];
				return {
					name,
					builtIn: isBuiltIn,
					description: isBuiltIn ? "" : description(path.join(root, "modules"), name),
					instances: cfg.filter((m) => m.module === name).map((m) => ({ position: m.position || "", header: m.header || "" })),
					placeable: !StudioCore.NOT_PLACEABLE.includes(name),
					aware: /studioAware\s*:\s*true/.test(this.moduleSource(name)),
					offers
				};
			});
	},

	/* Every source a widget can draw: translated MagicMirror modules and modules that provide data. */
	sourceList () {
		return Shapes.moduleSources(global.config?.modules, (name) => this.provides(name));
	},

	/*
	 * Placeable modules, each marked `aware` when it draws itself for a slot
	 * (studioAware: true in its code), so the phone page knows the restyle
	 * switch doesn't apply to it. Read once per module.
	 */
	placeable () {
		const list = StudioCore.placeableModules(global.config?.modules);
		for (const entry of Object.values(list)) {
			const name = entry.module;
			entry.aware = /studioAware\s*:\s*true/.test(this.moduleSource(name));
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
				layouts: Object.fromEntries(Object.entries(StudioCore.LAYOUTS).map(([id, l]) => [id, { label: l.label, cols: l.cols, rows: l.rows, area: l.area, tiles: l.tiles }])),
				// built-in widgets plus the other modules in config.js that can be placed in a slot
				widgets: { ...StudioCore.WIDGETS, ...this.placeable() },
				// each module's own size, so a tile it is put in can start about that big
				moduleSizes: this.moduleSizes || {},
				// MagicMirror's language: the page speaks it; it can be changed here when config.js may be edited
				language: StudioI18n.use(global.config?.language),
				languages: StudioI18n.LANGUAGES,
				languageEditable: Boolean(this.moduleConfig().allowConfigEdit)
			});
		});

		api.post("/settings", (req, res) => {
			if (!this.pinOk(req.body?.pin)) return res.status(403).json({ error: "Wrong PIN" });
			if (!req.body || typeof req.body.settings !== "object") return res.status(400).json({ error: "Expected { settings }" });
			try {
				this.ensureLoaded();
				// a partial update only changes what it names; the rest stays as it is
				// the pictures change only through /image (a stale page must not point back at a deleted file)
				const next = { ...this.settings, ...req.body.settings, wallpaper: this.settings.wallpaper, avatar: this.settings.avatar };
				// tiles are per layout: sending one layout's tiles leaves the other's alone
				if (req.body.settings.tiles && typeof req.body.settings.tiles === "object") next.tiles = { ...this.settings.tiles, ...req.body.settings.tiles };
				if (req.body.settings.mode && typeof req.body.settings.mode === "object") next.mode = { ...this.settings.mode, ...req.body.settings.mode };
				res.json({ settings: this.update(next), savedAt: new Date().toISOString() });
			} catch (err) {
				Log.error(`save failed: ${err.message}`);
				res.status(500).json({ error: "Could not save settings" });
			}
		});

		// MagicMirror's language (config.js language + locale), for every module at once; then a restart
		api.post("/language", (req, res) => {
			if (!this.moduleConfig().allowConfigEdit) return res.status(403).json({ error: "Changing the language here is switched off (allowConfigEdit)" });
			if (!this.pinOk(req.body?.pin)) return res.status(403).json({ error: "Wrong PIN" });
			const lang = StudioI18n.LANGUAGES[req.body?.language];
			if (!lang) return res.status(400).json({ error: "Unknown language" });
			let backup;
			try {
				backup = ConfigFile.writeLanguage(req.body.language, lang.locale);
			} catch (err) {
				return res.status(400).json({ error: err.message });
			}
			Log.info(`language set to ${req.body.language} from the phone page (backup ${path.basename(backup)}); restarting`);
			res.json({ ok: true, restarting: true });
			this.sendSocketNotification("STUDIO_RESTARTING", {});
			setTimeout(() => process.exit(0), 1000);
		});

		api.get("/sources", (req, res) => {
			res.set("Cache-Control", "no-store");
			res.json({ shapes: Shapes.SHAPES, sources: this.sourceList(), modules: this.modulesInfo() });
		});

		// editing other modules' settings in config.js
		api.get("/modules", (req, res) => {
			res.set("Cache-Control", "no-store");
			const allowed = Boolean(this.moduleConfig().allowConfigEdit);
			let current;
			try {
				current = ConfigFile.read();
			} catch (err) {
				return res.json({ allowed, editable: false, reason: `config.js can't be read: ${err.message}` });
			}
			const { builtIn, installed } = this.installedModules();
			const all = [...builtIn, ...installed].filter((n) => n !== this.name);
			res.json({
				allowed,
				editable: allowed && current.editable,
				reason: !allowed ? "Switch it on with allowConfigEdit: true in MMM-Studio's config" : current.editable ? "" : "config.js contains code (functions or regular expressions), so it can't be rewritten safely",
				positions: ConfigFile.POSITIONS,
				entries: current.config.modules,
				self: this.name,
				modules: Object.fromEntries(all.map((n) => [n, { builtIn: builtIn.includes(n), defaults: this.defaultsOf(n) }]))
			});
		});

		api.post("/modules", (req, res) => {
			if (!this.moduleConfig().allowConfigEdit) return res.status(403).json({ error: "Editing config.js is switched off (allowConfigEdit)" });
			if (!this.pinOk(req.body?.pin)) return res.status(403).json({ error: "Wrong PIN" });
			const { builtIn, installed } = this.installedModules();
			let backup;
			try {
				backup = ConfigFile.writeModules(req.body?.modules, { installed: [...builtIn, ...installed], self: this.name });
			} catch (err) {
				return res.status(400).json({ error: err.message });
			}
			Log.info(`config.js rewritten from the phone page (backup ${path.basename(backup)}); restarting`);
			res.json({ ok: true, backup: path.basename(backup), restarting: true });
			// screens reload once the server is back
			this.sendSocketNotification("STUDIO_RESTARTING", {});
			setTimeout(() => process.exit(0), 1000);
		});

		/*
		 * Pictures for the glass style, sent by the phone page (already made smaller there):
		 *   POST   /api/image/wallpaper | avatar   the image itself; PIN in X-Pin
		 *   DELETE /api/image/wallpaper | avatar
		 * Saved in config/studio-images/, named after the time (a new picture, a new
		 * name, so it can be cached for good); the previous one is deleted.
		 */
		const TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
		const setImage = (kind, name) => {
			this.ensureLoaded();
			const old = this.settings[kind];
			this.update({ ...this.settings, [kind]: name });
			if (old && StudioCore.IMAGE.test(old) && old !== name) fs.rm(path.join(this.imageDir, old), { force: true }, () => {});
		};
		api.post("/image/:kind", express.raw({ type: Object.keys(TYPES), limit: "12mb" }), (req, res) => {
			const kind = req.params.kind;
			if (!["wallpaper", "avatar"].includes(kind)) return res.status(404).json({ error: "Unknown picture" });
			if (!this.pinOk(req.get("X-Pin"))) return res.status(403).json({ error: "Wrong PIN" });
			const ext = TYPES[(req.get("Content-Type") || "").split(";")[0].trim()];
			if (!ext || !Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: "Send a JPEG, PNG or WebP image" });
			try {
				fs.mkdirSync(this.imageDir, { recursive: true });
				const name = `${kind}-${Date.now()}.${ext}`;
				fs.writeFileSync(path.join(this.imageDir, name), req.body);
				setImage(kind, name);
				res.json({ settings: this.settings });
			} catch (err) {
				Log.error(`picture upload failed: ${err.message}`);
				res.status(500).json({ error: "Could not save the picture" });
			}
		});
		api.delete("/image/:kind", (req, res) => {
			const kind = req.params.kind;
			if (!["wallpaper", "avatar"].includes(kind)) return res.status(404).json({ error: "Unknown picture" });
			if (!this.pinOk(req.get("X-Pin"))) return res.status(403).json({ error: "Wrong PIN" });
			setImage(kind, "");
			res.json({ settings: this.settings });
		});

		this.expressApp.use(`/${this.name}/api`, api);

		this.expressApp.get(`/${this.name}/image/:file`, (req, res) => {
			if (!StudioCore.IMAGE.test(req.params.file)) return res.sendStatus(404);
			res.set("Cache-Control", "public, max-age=31536000, immutable");
			res.sendFile(path.join(this.imageDir, req.params.file), (err) => {
				if (err && !res.headersSent) res.sendStatus(404);
			});
		});

		// the phone settings page
		// its scripts and styles get ?v=<when this server started>, so a phone never keeps an old copy after an update
		this.expressApp.get(`/${this.name}/settings`, (req, res) => {
			res.set("Cache-Control", "no-store");
			const version = this.startedAt ??= Date.now().toString(36);
			const html = fs.readFileSync(path.join(__dirname, "public", "settings.html"), "utf8")
				.replace(/((?:src|href)="\/modules\/MMM-Studio\/[^"?]+)"/g, `$1?v=${version}"`);
			res.type("html").send(html);
		});
	}
});
