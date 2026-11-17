/* qBittorrent → transfers: what is downloading, speeds, how many are seeding. */
const { get } = require("./http");

const DL = new Set(["downloading", "forcedDL", "metaDL", "forcedMetaDL", "stalledDL", "queuedDL", "checkingDL", "allocating", "pausedDL", "stoppedDL"]);

module.exports = {
	label: "qBittorrent",
	desc: "Downloads in progress and speeds",
	shape: "transfers",
	interval: 10,
	fields: {
		url: { label: "Web UI address", type: "url", default: "env:QBIT_URL", required: true },
		user: { label: "User name", type: "text", default: "env:QBIT_USER", required: true },
		password: { label: "Password", type: "secret", default: "env:QBIT_PASSWORD", required: true }
	},

	async fetch ({ url, user, password }, state) {
		const base = url.replace(/\/$/, "");
		const call = async (path, retry = true) => {
			if (!state.cookie) {
				const res = await get(`${base}/api/v2/auth/login`, {
					as: "response",
					method: "POST",
					headers: { Referer: base },
					body: new URLSearchParams({ username: user, password })
				});
				// qBittorrent 5 names the cookie QBT_SID_<port>, older versions SID
				const cookie = (res.headers.get("set-cookie") || "").split(";")[0];
				if (!cookie.includes("=")) throw new Error("qBittorrent login failed");
				state.cookie = cookie;
			}
			try {
				return await get(`${base}${path}`, { headers: { Cookie: state.cookie } });
			} catch (err) {
				if (!retry || !/^403/.test(err.message)) throw err;
				state.cookie = null; // session expired
				return call(path, false);
			}
		};
		const [torrents, transfer] = await Promise.all([call("/api/v2/torrents/info"), call("/api/v2/transfer/info")]);
		const rank = (t) => (t.state === "downloading" || t.state === "forcedDL" ? 0 : /^(stopped|paused)/.test(t.state) ? 2 : 1);
		return {
			active: torrents
				.filter((t) => DL.has(t.state))
				.sort((a, b) => rank(a) - rank(b) || b.progress - a.progress)
				.map((t) => ({ name: t.name, progress: t.progress, speed: t.dlspeed, eta: t.eta, size: t.size, state: t.state })),
			down: transfer.dl_info_speed,
			up: transfer.up_info_speed,
			seeding: torrents.filter((t) => /UP$/.test(t.state) && !/^(stopped|paused)/.test(t.state)).length,
			connected: transfer.connection_status === "connected"
		};
	}
};
