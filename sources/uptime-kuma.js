/* An Uptime Kuma public status page (no key needed) → services. */
const { get } = require("./http");

module.exports = {
	label: "Uptime Kuma",
	desc: "Which services are up, from a public status page",
	shape: "services",
	interval: 60,
	fields: {
		url: { label: "Uptime Kuma address", type: "url", required: true, hint: "e.g. http://uptime-kuma:3001" },
		slug: { label: "Status page", type: "text", required: true, hint: "The last part of the status page's address" },
		exclude: { label: "Leave out", type: "list", hint: "Monitor names or ids, one per line" }
	},

	async fetch ({ url, slug, exclude }) {
		const base = `${url.replace(/\/$/, "")}/api/status-page`;
		const s = encodeURIComponent(slug);
		const [page, beats] = await Promise.all([get(`${base}/${s}`), get(`${base}/heartbeat/${s}`)]);
		const skip = new Set((exclude || []).map(String));
		const monitors = page.publicGroupList.flatMap((g) => g.monitorList)
			.filter((m) => !skip.has(String(m.id)) && !skip.has(m.name))
			.map((m) => {
				const list = beats.heartbeatList[m.id] || [];
				const last = list[list.length - 1];
				return { name: m.name, status: last ? last.status : null, ping: last?.ping ?? null };
			})
			.filter((m) => m.status !== null); // paused monitors don't count
		return {
			total: monitors.length,
			up: monitors.filter((m) => m.status === 1).length,
			down: monitors.filter((m) => m.status === 0).map((m) => m.name),
			monitors
		};
	}
};
