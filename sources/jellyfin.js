/*
 * Jellyfin → media: what is playing (the first active session, preferring
 * one that isn't paused) with position and length.
 */
const { get } = require("./http");

module.exports = {
	label: "Jellyfin",
	desc: "What is playing on your Jellyfin server",
	shape: "media",
	interval: 10,
	fields: {
		url: { label: "Server address", type: "url", default: "env:JELLYFIN_URL", required: true },
		apiKey: { label: "API key", type: "secret", default: "env:JELLYFIN_API_KEY", required: true }
	},

	async fetch ({ url, apiKey }) {
		const base = url.replace(/\/$/, "");
		const sessions = await get(`${base}/Sessions?activeWithinSeconds=960`, {
			headers: { Authorization: `MediaBrowser Token="${apiKey}"` }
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
				kind: episode ? "episode" : it.Type === "Audio" ? "music" : "movie",
				user: s.UserName || "",
				position: (s.PlayState?.PositionTicks || 0) / 1e7,
				runtime: (it.RunTimeTicks || 0) / 1e7,
				paused: Boolean(s.PlayState?.IsPaused),
				at: Date.now()
			}
		};
	}
};
