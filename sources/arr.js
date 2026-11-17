/* Sonarr and/or Radarr calendars → upcoming: episodes and films coming out. */
const { get } = require("./http");

module.exports = {
	label: "Sonarr & Radarr",
	desc: "Episodes and films coming out soon",
	shape: "upcoming",
	interval: 30 * 60,
	fields: {
		sonarrUrl: { label: "Sonarr address", type: "url", default: "env:SONARR_URL" },
		sonarrKey: { label: "Sonarr API key", type: "secret", default: "env:SONARR_API_KEY" },
		radarrUrl: { label: "Radarr address", type: "url", default: "env:RADARR_URL" },
		radarrKey: { label: "Radarr API key", type: "secret", default: "env:RADARR_API_KEY" },
		days: { label: "Days ahead", type: "number", default: 14, min: 1, max: 60 }
	},

	async fetch ({ sonarrUrl, sonarrKey, radarrUrl, radarrKey, days }) {
		if (!(sonarrUrl && sonarrKey) && !(radarrUrl && radarrKey)) throw new Error("set Sonarr or Radarr (address and API key)");
		const start = new Date();
		start.setHours(0, 0, 0, 0);
		const end = new Date(+start + days * 864e5);
		const range = `start=${start.toISOString()}&end=${end.toISOString()}&unmonitored=false`;
		const items = [];

		if (sonarrUrl && sonarrKey) {
			const eps = await get(`${sonarrUrl.replace(/\/$/, "")}/api/v3/calendar?${range}&includeSeries=true`, { headers: { "X-Api-Key": sonarrKey } });
			for (const e of eps) {
				items.push({
					kind: "episode",
					at: Date.parse(e.airDateUtc),
					allDay: false,
					title: e.series?.title || "",
					subtitle: `S${e.seasonNumber} · E${e.episodeNumber}${e.title && e.title !== "TBA" ? `  ${e.title}` : ""}`,
					has: Boolean(e.hasFile)
				});
			}
		}
		if (radarrUrl && radarrKey) {
			const movies = await get(`${radarrUrl.replace(/\/$/, "")}/api/v3/calendar?${range}`, { headers: { "X-Api-Key": radarrKey } });
			for (const m of movies) {
				// releases on the same day become one row ("Digital & Blu-ray")
				const byDay = new Map();
				for (const [field, label] of [["inCinemas", "In cinemas"], ["digitalRelease", "Digital"], ["physicalRelease", "Blu-ray"]]) {
					const when = m[field] && new Date(m[field]);
					if (!when || when < start || when >= end) continue;
					const day = when.toDateString();
					if (!byDay.has(day)) byDay.set(day, { at: +when, labels: [] });
					byDay.get(day).labels.push(label);
				}
				for (const { at, labels } of byDay.values()) {
					items.push({ kind: "movie", at, allDay: true, title: m.title, subtitle: [labels.join(" & "), m.year].filter(Boolean).join(" · "), has: Boolean(m.hasFile) });
				}
			}
		}
		items.sort((a, b) => a.at - b.at);
		return { items };
	}
};
