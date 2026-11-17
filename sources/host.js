/* The machine MagicMirror runs on → host: load, memory, disk. Inside Docker, load and memory are the host's. */
const fs = require("node:fs");
const os = require("node:os");

module.exports = {
	label: "This server",
	desc: "Load, memory and disk of the machine the mirror runs on",
	shape: "host",
	interval: 30,
	fields: {},

	async fetch () {
		// MemAvailable counts reclaimable cache as free
		let memFree = os.freemem();
		try {
			const m = /MemAvailable:\s+(\d+) kB/.exec(fs.readFileSync("/proc/meminfo", "utf8"));
			if (m) memFree = Number(m[1]) * 1024;
		} catch { /* not Linux */ }
		let disk = null;
		try {
			const st = fs.statfsSync("/");
			disk = 1 - st.bavail / st.blocks;
		} catch { /* old Node */ }
		return { load: os.loadavg()[0], cpus: os.cpus().length, memUsed: 1 - memFree / os.totalmem(), disk, uptime: os.uptime() };
	}
};
