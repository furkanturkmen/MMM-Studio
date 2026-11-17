/*
 * Any web address that returns JSON → metric: one number picked out with a
 * path like "data.temp" or "items[0].count", plus the recent values for a
 * small chart. For anything without its own source type.
 */
const { get } = require("./http");

function pick (obj, path) {
	if (!path) return obj;
	let cur = obj;
	for (const part of path.replace(/\[(\d+)\]/g, ".$1").split(".").filter(Boolean)) {
		if (cur == null) return undefined;
		cur = cur[part];
	}
	return cur;
}

module.exports = {
	label: "Number from a web address (JSON)",
	desc: "One number from any address that returns JSON, with a small history",
	shape: "metric",
	interval: 60,
	fields: {
		url: { label: "Address", type: "url", required: true },
		path: { label: "Where the number is", type: "text", hint: "e.g. data.temperature or items[0].count; empty when the reply is the number" },
		title: { label: "Name", type: "text", hint: "e.g. Disk used" },
		unit: { label: "Unit", type: "text", hint: "e.g. %, °C, GB" },
		header: { label: "Header name", type: "text", hint: "Optional, e.g. Authorization or X-Api-Key" },
		token: { label: "Header value", type: "secret" },
		every: { label: "Every (seconds)", type: "number", default: 60, min: 10, max: 86400 }
	},
	intervalFrom: (o) => o.every,

	async fetch ({ url, path, title, unit, header, token }, state) {
		const headers = header && token ? { [header]: token } : {};
		const raw = pick(await get(url, { headers }), path);
		const value = typeof raw === "number" ? raw : Number.parseFloat(raw);
		if (!Number.isFinite(value)) throw new Error(path ? `no number at "${path}"` : "the reply is not a number");
		state.history = [...(state.history || []), value].slice(-48);
		return { value, unit: unit || "", title: title || "", history: state.history };
	}
};
