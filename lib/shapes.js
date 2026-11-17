/*
 * shapes.js — the kinds of data widgets draw. Every source delivers one shape,
 * so any widget for a shape can draw any source of it: an agenda draws a
 * Google calendar, an iCloud calendar or MagicMirror's own calendar module
 * alike.
 *
 * Also: reading the data MagicMirror's own modules broadcast (calendar,
 * newsfeed, weather), so they can be drawn natively ("mm:<module>" sources).
 * Shared by the browser and node_helper (UMD).
 */
(function (root, factory) {
	if (typeof module === "object" && module.exports) module.exports = factory();
	else root.StudioShapes = factory();
})(typeof self !== "undefined" ? self : this, function () {
	"use strict";

	/*
	 * weather    { place, temp, feels, text, high, low, wind, humidity, sunrise, sunset,
	 *              hours: [{ time, temp, chance, rain }], bars: [{ label, temp, rain }],
	 *              rain: { at, chance, now } | null, days: [{ date, high, low, text, chance }] }
	 * events     { events: [{ title, start, end, allDay, location, calendar, color }] }   times in ms
	 * headlines  { items: [{ title, desc, source, at }] }
	 * services   { total, up, down: [name], monitors: [{ name, status, ping }] }
	 * host       { load, cpus, memUsed, disk, uptime }                                    fractions 0–1
	 * media      { count, playing: { title, subtitle, kind, user, position, runtime, paused, at } | null }
	 * transfers  { active: [{ name, progress, speed, eta, size, state }], down, up, seeding, connected }
	 * upcoming   { items: [{ kind, at, allDay, title, subtitle, has }] }
	 * metric     { value, unit, title, history: [number] }
	 */
	const SHAPES = {
		weather: { label: "Weather" },
		events: { label: "Calendar" },
		headlines: { label: "Headlines" },
		services: { label: "Services" },
		host: { label: "Server" },
		media: { label: "Now playing" },
		transfers: { label: "Downloads" },
		upcoming: { label: "Coming soon" },
		metric: { label: "Number" }
	};

	const SOURCE_ID = /^(mm:)?[a-z0-9][a-z0-9-]{0,31}$/;

	/* ---------- MagicMirror's own modules as sources ---------- */

	const RAIN = 50; // % chance from which an hour counts as rainy

	// "day-cloudy-high" -> "Cloudy high"
	function typeText (t) {
		if (!t) return "—";
		const s = String(t).replace(/^(day|night)-(alt-)?/, "").replace(/^sunny$/, "clear").replace(/sprinkle/, "drizzle").replace(/-/g, " ");
		return s.charAt(0).toUpperCase() + s.slice(1);
	}
	const hhmm = (ms) => {
		const d = new Date(Number(ms));
		return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
	};
	const round = (n) => (n == null || Number.isNaN(Number(n)) ? null : Math.round(Number(n)));

	function fromWeather (p, prev) {
		const c = p.currentWeather;
		const out = Object.assign({ place: p.locationName || "", hours: [], bars: [], days: [], rain: null }, prev || {});
		if (c) {
			Object.assign(out, {
				temp: round(c.temperature),
				feels: round(c.feelsLikeTemp ?? c.temperature),
				text: typeText(c.weatherType),
				wind: round(c.windSpeed),
				humidity: c.humidity ?? null,
				sunrise: c.sunrise ? hhmm(c.sunrise) : out.sunrise,
				sunset: c.sunset ? hhmm(c.sunset) : out.sunset
			});
			if (c.maxTemperature != null) out.high = round(c.maxTemperature);
			if (c.minTemperature != null) out.low = round(c.minTemperature);
		}
		if (p.forecastArray && p.forecastArray.length) {
			out.days = p.forecastArray.map((f) => ({
				date: new Date(Number(f.date)).toISOString().slice(0, 10),
				high: round(f.maxTemperature),
				low: round(f.minTemperature),
				text: typeText(f.weatherType),
				chance: f.precipitationProbability ?? null
			}));
			if (out.high == null) out.high = out.days[0].high;
			if (out.low == null) out.low = out.days[0].low;
		}
		if (p.hourlyArray && p.hourlyArray.length) {
			out.hours = p.hourlyArray.slice(0, 13).map((h) => ({
				time: hhmm(h.date),
				temp: round(h.temperature),
				chance: h.precipitationProbability ?? null,
				rain: (h.precipitationProbability ?? 0) >= RAIN || (h.precipitationAmount ?? 0) >= 0.2
			}));
			out.bars = out.hours.filter((_, i) => i % 2 === 0).slice(0, 7).map((x, i) => ({ label: i === 0 ? "NOW" : x.time.slice(0, 2), temp: x.temp, rain: x.rain }));
			const first = out.hours.findIndex((x) => x.rain);
			out.rain = first === -1 ? null : { at: out.hours[first].time, chance: out.hours[first].chance, now: first === 0 };
		}
		return out;
	}

	function fromCalendar (list) {
		return {
			events: (Array.isArray(list) ? list : []).map((e) => ({
				title: String(e.title || "").trim() || "(no title)",
				start: Number(e.startDate),
				end: Number(e.endDate),
				allDay: Boolean(e.fullDayEvent),
				location: e.location || "",
				calendar: e.calendarName || "",
				color: e.color || ""
			})).sort((a, b) => a.start - b.start)
		};
	}

	function fromNews (p) {
		return {
			items: ((p && p.items) || []).map((i) => ({
				title: String(i.title || "").trim(),
				desc: String(i.description || "").trim(),
				source: i.sourceTitle || "",
				at: i.pubdate ? Date.parse(i.pubdate) || null : null
			})).filter((i) => i.title)
		};
	}

	/*
	 * Modules whose broadcasts we read: module name -> the notification and the
	 * shape it becomes. Several instances of one module (weather: current +
	 * forecast) merge into one source.
	 */
	const MODULE_SOURCES = {
		calendar: { notification: "CALENDAR_EVENTS", shape: "events", label: "MagicMirror calendar", read: fromCalendar },
		newsfeed: { notification: "NEWS_FEED", shape: "headlines", label: "MagicMirror newsfeed", read: fromNews },
		weather: { notification: "WEATHER_UPDATED", shape: "weather", label: "MagicMirror weather", read: fromWeather }
	};

	/* The mm: sources for the modules in config.js. */
	function moduleSources (configModules) {
		const names = new Set((configModules || []).map((m) => m && m.module));
		return Object.entries(MODULE_SOURCES)
			.filter(([name]) => names.has(name))
			.map(([name, m]) => ({ id: `mm:${name}`, type: "module", module: name, shape: m.shape, label: m.label }));
	}

	return { SHAPES, SOURCE_ID, MODULE_SOURCES, moduleSources, fromWeather, fromCalendar, fromNews, typeText };
});
