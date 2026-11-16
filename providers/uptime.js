/*
 * Service status from an Uptime Kuma public status page (no key needed).
 * Options: uptime: { url, slug }.
 * Returns how many monitors are up, which are down, and the host's load.
 */
const fs = require("node:fs");
const os = require("node:os");
const { get } = require("./http");

module.exports = {
	interval: 60 * 1000,

	async fetch ({ uptime }) {
		if (!uptime?.url || !uptime?.slug) throw new Error("set uptime: { url, slug } in config.js");
		const base = `${uptime.url.replace(/\/$/, "")}/api/status-page`;
		const slug = encodeURIComponent(uptime.slug);
		const [page, beats] = await Promise.all([get(`${base}/${slug}`), get(`${base}/heartbeat/${slug}`)]);
		const exclude = new Set((uptime.exclude || []).map(String));

		const monitors = page.publicGroupList.flatMap((g) => g.monitorList)
			.filter((m) => !exclude.has(String(m.id)) && !exclude.has(m.name))
			.map((m) => {
				const list = beats.heartbeatList[m.id] || [];
				return { name: m.name, status: list.length ? list[list.length - 1].status : null };
			})
			.filter((m) => m.status !== null); // paused monitors don't count

		// MemAvailable counts reclaimable cache as free; inside Docker this is the host's
		let memFree = os.freemem();
		try {
			const m = /MemAvailable:\s+(\d+) kB/.exec(fs.readFileSync("/proc/meminfo", "utf8"));
			if (m) memFree = Number(m[1]) * 1024;
		} catch { /* not Linux */ }

		return {
			total: monitors.length,
			up: monitors.filter((m) => m.status === 1).length,
			down: monitors.filter((m) => m.status === 0).map((m) => m.name),
			load: os.loadavg()[0],
			cpus: os.cpus().length,
			memUsed: 1 - memFree / os.totalmem()
		};
	}
};
