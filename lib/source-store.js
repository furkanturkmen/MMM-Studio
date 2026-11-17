/*
 * source-store.js — the configured sources and the polling of them (server only).
 *
 * Sources live in config/studio-sources.json:
 *   { sources: [{ id, type, label, options }] }
 * Until that file exists, a starting set is made from config.js and the
 * environment (weather for lat/lon, the feeds, Uptime Kuma, Jellyfin, ...).
 *
 * The file can hold secrets (a calendar's private link, a key), so sources
 * only leave the server through publicList(): secret values become MASK, and
 * a MASK sent back means "keep what is stored". "env:NAME" values are read
 * from the environment when fetching and are never resolved for the browser.
 */
const fs = require("node:fs");
const TYPES = require("../sources");
const Shapes = require("./shapes.js");

const MASK = "__saved__"; // ASCII: survives any encoding on the way back
const ENV_REF = /^env:([A-Z][A-Z0-9_]{0,63})$/;
const MAX_SOURCES = 40;
const MIN_INTERVAL = 10; // seconds

function clampNum (v, f) {
	let n = Number(v);
	if (!Number.isFinite(n)) n = Number(f.default ?? 0);
	if (f.min != null) n = Math.max(f.min, n);
	if (f.max != null) n = Math.min(f.max, n);
	return n;
}

function okUrl (s) {
	if (ENV_REF.test(s)) return true;
	try {
		return ["http:", "https:", "webcal:"].includes(new URL(s).protocol);
	} catch {
		return false;
	}
}

/* One field's value from untrusted input; `prev` is the stored value (for MASK). */
function cleanField (f, v, prev) {
	if (v === undefined || v === null) return undefined;
	switch (f.type) {
		case "number":
			return v === "" ? undefined : clampNum(v, f);
		case "list": {
			const arr = (Array.isArray(v) ? v : String(v).split(/\r?\n/)).map((x) => String(x).trim()).filter(Boolean).slice(0, 20);
			return arr.map((x) => x.slice(0, 500));
		}
		case "secret":
			if (v === MASK) return prev;
			return String(v).trim().slice(0, 2000) || undefined;
		case "url": {
			const s = String(v).trim().slice(0, 500);
			return s && okUrl(s) ? s : undefined;
		}
		default:
			return String(v).trim().slice(0, 200) || undefined;
	}
}

function sanitizeOne (input, stored) {
	if (!input || typeof input !== "object") return null;
	const type = TYPES[input.type];
	const id = String(input.id || "").toLowerCase();
	if (!type || !Shapes.SOURCE_ID.test(id) || id.startsWith("mm:")) return null;
	const prev = stored && stored.type === input.type ? stored.options || {} : {};
	const options = {};
	for (const [key, f] of Object.entries(type.fields)) {
		const v = cleanField(f, input.options?.[key], prev[key]);
		if (v !== undefined) options[key] = v;
	}
	return { id, type: input.type, label: String(input.label || type.label).trim().slice(0, 60), options };
}

/* Untrusted list -> clean list; unique ids, stored secrets kept where MASK was sent. */
function sanitize (list, storedList = []) {
	const byId = Object.fromEntries(storedList.map((s) => [s.id, s]));
	const out = [];
	const seen = new Set();
	for (const item of Array.isArray(list) ? list.slice(0, MAX_SOURCES) : []) {
		const s = sanitizeOne(item, byId[String(item?.id || "").toLowerCase()]);
		if (s && !seen.has(s.id)) {
			seen.add(s.id);
			out.push(s);
		}
	}
	return out;
}

/* The options a fetch gets: defaults filled in, env: references read. Lists what is missing. */
function resolve (source) {
	const type = TYPES[source.type];
	const options = {};
	const missing = [];
	for (const [key, f] of Object.entries(type.fields)) {
		let v = source.options?.[key] ?? f.default;
		if (typeof v === "string" && ENV_REF.test(v)) v = process.env[ENV_REF.exec(v)[1]] || undefined;
		if (f.type === "number") v = clampNum(v, f);
		if (f.type === "list" && v === undefined) v = [];
		if (f.required && (v === undefined || v === "" || (Array.isArray(v) && !v.length))) missing.push(f.label);
		options[key] = v;
	}
	return { options, missing };
}

/* For the browser: no secret values, and whether the source can run. */
function publicOne (source) {
	const type = TYPES[source.type];
	const options = {};
	for (const [key, f] of Object.entries(type.fields)) {
		const v = source.options?.[key];
		if (v === undefined) continue;
		options[key] = f.type === "secret" && !ENV_REF.test(String(v)) ? MASK : v;
	}
	return { id: source.id, type: source.type, label: source.label, shape: type.shape, options, missing: resolve(source).missing };
}

/* The starting set, from config.js (the module's options) and the environment. */
function initial (cfg = {}) {
	const out = [
		{ id: "weather", type: "open-meteo", label: "Weather", options: { lat: cfg.lat ?? 52.3676, lon: cfg.lon ?? 4.9041, ...(cfg.rainThreshold ? { rainThreshold: cfg.rainThreshold } : {}) } },
		{ id: "server", type: "host", label: "This server", options: {} }
	];
	if (cfg.feeds?.length) out.push({ id: "news", type: "rss", label: "News", options: { feeds: cfg.feeds, ...(cfg.headlines ? { count: cfg.headlines } : {}) } });
	if (cfg.uptime?.url && cfg.uptime?.slug) out.push({ id: "services", type: "uptime-kuma", label: "Services", options: { url: cfg.uptime.url, slug: cfg.uptime.slug, exclude: (cfg.uptime.exclude || []).map(String) } });
	if (process.env.JELLYFIN_URL) out.push({ id: "jellyfin", type: "jellyfin", label: "Jellyfin", options: {} });
	if (process.env.QBIT_URL) out.push({ id: "downloads", type: "qbittorrent", label: "Downloads", options: {} });
	if (process.env.SONARR_URL || process.env.RADARR_URL) out.push({ id: "upcoming", type: "arr", label: "Coming soon", options: {} });
	return sanitize(out);
}

class SourceStore {
	/**
	 * @param {string} file          config/studio-sources.json
	 * @param {() => object} config  the module's options from config.js
	 * @param {(msg: object) => void} send  broadcast { source, shape, data, error, at } to the screens
	 * @param {object} log
	 */
	constructor (file, config, send, log) {
		Object.assign(this, { file, config, send, log });
		this.sources = null;
		this.latest = {}; // id -> { data, at, error }
		this.timers = {}; // id -> interval
		this.state = {}; // id -> per-source state kept between fetches
		this.generation = {}; // id -> bumped on change, so an old fetch can't overwrite newer data
	}

	load () {
		if (this.sources) return this.sources;
		try {
			this.sources = sanitize(JSON.parse(fs.readFileSync(this.file, "utf8")).sources);
		} catch (err) {
			if (err.code !== "ENOENT") this.log.warn(`ignoring unreadable ${this.file}: ${err.message}`);
			this.sources = initial(this.config());
		}
		return this.sources;
	}

	get (id) {
		return this.load().find((s) => s.id === id);
	}

	publicList () {
		return this.load().map(publicOne);
	}

	/* Replace the whole list (from the settings page); restarts what changed, stops what is gone. */
	save (list) {
		const before = Object.fromEntries(this.load().map((s) => [s.id, JSON.stringify(s)]));
		this.sources = sanitize(list, this.sources);
		const tmp = `${this.file}.tmp`;
		fs.writeFileSync(tmp, `${JSON.stringify({ sources: this.sources }, null, 2)}\n`, { mode: 0o600 });
		fs.renameSync(tmp, this.file);
		const now = new Set(this.sources.map((s) => s.id));
		for (const id of Object.keys(this.timers)) {
			const s = this.get(id);
			if (!now.has(id)) this.stop(id);
			else if (JSON.stringify(s) !== before[id]) {
				this.stop(id);
				delete this.latest[id];
				this.start(id);
			}
		}
		return this.publicList();
	}

	stop (id) {
		clearInterval(this.timers[id]);
		delete this.timers[id];
		delete this.state[id];
		this.generation[id] = (this.generation[id] || 0) + 1;
	}

	/* Runs while some screen needs it; a screen asking for a running one gets the latest data straight away. */
	start (id) {
		const source = this.get(id);
		if (!source) return;
		if (this.timers[id]) {
			if (this.latest[id]) this.send({ source: id, shape: TYPES[source.type].shape, ...this.latest[id] });
			return;
		}
		const type = TYPES[source.type];
		const gen = this.generation[id] = (this.generation[id] || 0) + 1;
		this.state[id] = {};
		const run = async () => {
			const result = await this.fetchOnce(source, this.state[id]);
			if (this.generation[id] !== gen) return; // changed or stopped meanwhile
			if (result.error) {
				// keep the last good data, flagged; and try again in a minute instead of a whole interval
				this.latest[id] = { ...this.latest[id], error: result.error };
				if (seconds > 60) setTimeout(() => this.generation[id] === gen && run(), 60000);
			} else {
				this.latest[id] = { data: result.data, at: Date.now() };
			}
			this.send({ source: id, shape: type.shape, ...this.latest[id] });
		};
		const seconds = Math.max(MIN_INTERVAL, Number(type.intervalFrom?.(resolve(source).options) || type.interval));
		this.timers[id] = setInterval(run, seconds * 1000);
		run();
	}

	async fetchOnce (source, state = {}) {
		const { options, missing } = resolve(source);
		if (missing.length) return { error: `missing: ${missing.join(", ")}` };
		try {
			return { data: await TYPES[source.type].fetch(options, state) };
		} catch (err) {
			this.log.warn(`source ${source.id}: ${err.message}`);
			return { error: err.name === "TimeoutError" ? "no answer (timed out)" : err.message };
		}
	}

	/* Try a source before saving it (from the settings page). */
	async test (input) {
		const stored = this.get(String(input?.id || "").toLowerCase());
		// a MASKed secret is taken from the stored source with the same id
		const source = sanitizeOne({ ...input, id: input?.id || "test" }, stored);
		if (!source) return { error: "unknown type" };
		return this.fetchOnce(source);
	}
}

/* Types for the settings page: fields without anything secret. */
function publicTypes () {
	return Object.fromEntries(Object.entries(TYPES).map(([id, t]) => [id, { label: t.label, desc: t.desc, shape: t.shape, fields: t.fields }]));
}

module.exports = { SourceStore, publicTypes, sanitize, resolve, MASK };
