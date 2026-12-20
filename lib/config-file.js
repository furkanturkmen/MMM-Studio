/*
 * config-file.js — reading and rewriting MagicMirror's config.js, for editing
 * other modules' settings from the phone page (server only).
 *
 * - The file is evaluated as is, without filling in ${VARS}, so placeholders
 *   (and MagicMirror's ${SECRET_...} redaction) survive a rewrite.
 * - It is written back as plain data. Comments and formatting are lost, so
 *   every write keeps a backup (config.js.studio-<time>, the last 10).
 * - A config.js holding code (functions, regular expressions) is never
 *   rewritten: that can't be turned back into the same file.
 * - Module defaults are read by running each module's file in a sandbox where
 *   Module.register only records what it is given.
 */
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const POSITIONS = [
	"top_bar", "top_left", "top_center", "top_right", "upper_third", "middle_center",
	"lower_third", "bottom_left", "bottom_center", "bottom_right", "bottom_bar",
	"fullscreen_above", "fullscreen_below"
];
const ENTRY_KEYS = ["module", "position", "header", "disabled", "classes", "config", "hiddenOnStartup", "animateIn", "animateOut", "order"];
const KEEP_BACKUPS = 10;
const MAX_BYTES = 512 * 1024;

function configPath () {
	if (process.env.MM_CONFIG_FILE) return path.resolve(process.env.MM_CONFIG_FILE);
	return path.resolve(global.configuration_file || path.join(global.root_path || path.resolve(__dirname, "..", "..", ".."), "config", "config.js"));
}

function evaluate (source) {
	const sandbox = { module: { exports: {} } };
	vm.runInNewContext(source, sandbox, { timeout: 1000, filename: "config.js" });
	const cfg = sandbox.module.exports;
	if (!cfg || typeof cfg !== "object" || !Array.isArray(cfg.modules)) throw new Error("config.js has no modules list");
	return cfg;
}

/* Plain data only: strings, numbers, booleans, null, arrays, plain objects (from any realm). */
function isPlain (v, depth = 0) {
	if (depth > 20) return false;
	if (v === null || typeof v === "string" || typeof v === "boolean") return true;
	if (typeof v === "number") return Number.isFinite(v);
	const tag = Object.prototype.toString.call(v);
	if (tag === "[object Array]") return v.every((x) => isPlain(x, depth + 1));
	if (tag === "[object Object]" && typeof v === "object") return Object.values(v).every((x) => isPlain(x, depth + 1));
	return false; // functions, regular expressions, dates, undefined, ...
}

function read () {
	const file = configPath();
	const cfg = evaluate(fs.readFileSync(file, "utf8"));
	const editable = isPlain(cfg);
	// JSON round trip: plain objects of this realm
	return { file, config: JSON.parse(JSON.stringify(cfg)), editable };
}

/* JavaScript text for a value: tabs, keys without quotes where possible. */
function toJs (v, indent = 0) {
	const pad = "\t".repeat(indent + 1);
	const end = "\t".repeat(indent);
	if (Array.isArray(v)) {
		if (!v.length) return "[]";
		const simple = v.every((x) => x === null || typeof x !== "object");
		if (simple && JSON.stringify(v).length < 80) return `[${v.map((x) => toJs(x)).join(", ")}]`;
		return `[\n${v.map((x) => pad + toJs(x, indent + 1)).join(",\n")}\n${end}]`;
	}
	if (v && typeof v === "object") {
		const keys = Object.keys(v);
		if (!keys.length) return "{}";
		const key = (k) => (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k) ? k : JSON.stringify(k));
		return `{\n${keys.map((k) => `${pad}${key(k)}: ${toJs(v[k], indent + 1)}`).join(",\n")}\n${end}}`;
	}
	return JSON.stringify(v);
}

function render (cfg) {
	return `/* MagicMirror² config. Written by MMM-Studio's phone page; earlier versions are kept as config.js.studio-<time>. */
let config = ${toJs(cfg)};

/*************** DO NOT EDIT THE LINE BELOW ***************/
if (typeof module !== "undefined") {
	module.exports = config;
}
`;
}

/*
 * Replace the modules list. `entries` come from the phone page: each is
 * checked; MMM-Studio itself must stay. Returns the backup's path.
 */
function writeModules (entries, { installed, self }) {
	const current = read();
	if (!current.editable) throw new Error("config.js contains code (functions or regular expressions), so it can't be rewritten safely");
	if (!Array.isArray(entries) || entries.length > 100) throw new Error("expected a list of modules");
	const modules = entries.map((e, i) => {
		if (!e || typeof e !== "object") throw new Error(`entry ${i + 1} is not a module`);
		if (typeof e.module !== "string" || !installed.includes(e.module)) throw new Error(`unknown module: ${String(e.module).slice(0, 60)}`);
		const out = {};
		for (const k of ENTRY_KEYS) if (e[k] !== undefined && e[k] !== "") out[k] = e[k];
		if (out.position !== undefined && !POSITIONS.includes(out.position)) throw new Error(`${e.module}: unknown position ${String(out.position).slice(0, 40)}`);
		if (out.header !== undefined && typeof out.header !== "string") throw new Error(`${e.module}: the header must be text`);
		if (out.disabled !== undefined) out.disabled = Boolean(out.disabled);
		if (out.config !== undefined && (typeof out.config !== "object" || Array.isArray(out.config) || !isPlain(out.config))) throw new Error(`${e.module}: settings must be plain values`);
		return out;
	});
	if (!modules.some((m) => m.module === self && !m.disabled)) throw new Error(`${self} must stay in config.js, or this page stops working`);

	const next = { ...current.config, modules };
	const text = render(next);
	if (Buffer.byteLength(text) > MAX_BYTES) throw new Error("config.js would get too big");
	evaluate(text); // what we write must load again

	const dir = path.dirname(current.file);
	const base = path.basename(current.file);
	const backup = path.join(dir, `${base}.studio-${new Date().toISOString().replace(/[:.]/g, "-")}`);
	fs.copyFileSync(current.file, backup);
	const tmp = `${current.file}.tmp`;
	fs.writeFileSync(tmp, text);
	fs.renameSync(tmp, current.file);
	// keep the last few backups
	const old = fs.readdirSync(dir).filter((f) => f.startsWith(`${base}.studio-`)).sort();
	for (const f of old.slice(0, Math.max(0, old.length - KEEP_BACKUPS))) fs.unlinkSync(path.join(dir, f));
	return backup;
}

/*
 * MagicMirror's language and locale (the top-level `language: "en"` and `locale: "en-GB"`).
 * Only those two lines change, so comments and formatting stay; when a line isn't
 * there it is added after `let config = {`. A backup is kept as for the modules.
 */
function writeLanguage (language, locale) {
	if (!/^[a-z]{2}$/.test(language) || !/^[a-z]{2}-[A-Z]{2}$/.test(locale)) throw new Error("unknown language");
	const file = configPath();
	let text = fs.readFileSync(file, "utf8");
	// the top level is indented one tab (MagicMirror's sample, and what render() writes); module settings deeper
	for (const [key, value] of [["language", language], ["locale", locale]]) {
		const line = new RegExp(`^(\\t|  |    )${key}:\\s*(["'\`])[^"'\`]*\\2`, "m");
		if (line.test(text)) text = text.replace(line, `$1${key}: "${value}"`);
		else text = text.replace(/(let\s+config\s*=\s*\{)/, `$1\n\t${key}: "${value}",`);
	}
	const cfg = evaluate(text); // what we write must load again, with the new values
	if (cfg.language !== language || cfg.locale !== locale) throw new Error("couldn't find where config.js sets its language");
	const dir = path.dirname(file);
	const base = path.basename(file);
	const backup = path.join(dir, `${base}.studio-${new Date().toISOString().replace(/[:.]/g, "-")}`);
	fs.copyFileSync(file, backup);
	fs.writeFileSync(`${file}.tmp`, text);
	fs.renameSync(`${file}.tmp`, file);
	const old = fs.readdirSync(dir).filter((f) => f.startsWith(`${base}.studio-`)).sort();
	for (const f of old.slice(0, Math.max(0, old.length - KEEP_BACKUPS))) fs.unlinkSync(path.join(dir, f));
	return backup;
}

/* A module's `defaults`, by running its file with a Module.register that only records. */
function moduleDefaults (file) {
	let captured = null;
	const noop = () => {};
	const sandbox = {
		Module: { register: (name, def) => { captured = def; } },
		Log: { log: noop, info: noop, warn: noop, error: noop, debug: noop },
		console: { log: noop, info: noop, warn: noop, error: noop, debug: noop },
		window: {},
		document: {},
		config: {}
	};
	sandbox.self = sandbox.window;
	try {
		vm.runInNewContext(fs.readFileSync(file, "utf8"), sandbox, { timeout: 500, filename: path.basename(file) });
	} catch {
		// a module that needs a real browser at load time: no defaults then
	}
	try {
		return captured && captured.defaults ? JSON.parse(JSON.stringify(captured.defaults)) : {};
	} catch {
		return {};
	}
}

module.exports = { POSITIONS, configPath, read, writeModules, writeLanguage, moduleDefaults, toJs, render };
