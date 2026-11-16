/*
 * What Jellyfin is playing. Env: JELLYFIN_URL, JELLYFIN_API_KEY.
 * Returns the first active session (or null) with title, position and length.
 */
const { get } = require("./http");

module.exports = {
	interval: 10 * 1000,

	async fetch () {
		const base = (process.env.JELLYFIN_URL || "").replace(/\/$/, "");
		if (!base || !process.env.JELLYFIN_API_KEY) throw new Error("set JELLYFIN_URL and JELLYFIN_API_KEY");
		const sessions = await get(`${base}/Sessions?activeWithinSeconds=960`, {
			headers: { Authorization: `MediaBrowser Token="${process.env.JELLYFIN_API_KEY}"` }
		});
		const playing = sessions.filter((s) => s.NowPlayingItem);
		const s = playing.find((x) => !x.PlayState?.IsPaused) || playing[0];
		if (!s) return { playing: null, count: 0 };
		const it = s.NowPlayingItem;
		const episode = it.Type === "Episode";
		return {
			count: playing.length,
			playing: {
				title: episode ? it.SeriesName || it.Name : it.Name,
				subtitle: episode ? `S${it.ParentIndexNumber}·E${it.IndexNumber} ${it.Name}` : it.Type === "Audio" ? (it.Artists || []).join(", ") : String(it.ProductionYear || ""),
				user: s.UserName || "",
				position: (s.PlayState?.PositionTicks || 0) / 1e7,
				runtime: (it.RunTimeTicks || 0) / 1e7,
				paused: Boolean(s.PlayState?.IsPaused),
				at: Date.now()
			}
		};
	}
};
