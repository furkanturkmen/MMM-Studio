/*
 * shapes.js — the kinds of data widgets draw, and where that data comes from.
 *
 * MMM-Studio fetches nothing itself: other MagicMirror modules do, and it
 * draws their data. A "source" is one module's data of one shape. Two ways in:
 *
 * 1. Translators for modules that broadcast their data anyway: MagicMirror's
 *    own calendar, newsfeed and weather ("mm:calendar", ...).
 * 2. Modules that speak MMM-Studio's language: they declare
 *      studioProvides: ["media", "transfers"]
 *    and broadcast
 *      this.sendNotification("STUDIO_PROVIDE", { shape: "media", data: { ... } })
 *    with data in the shape described below ("mm:mmm-homelab.media").
 *
 * Any widget for a shape can draw any source of it. Shared by the browser and
 * node_helper (UMD).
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
 * music      { account, playing: { title, artist, album, image, url, progressMs, durationMs, paused, at } | null }
	 * transfers  { active: [{ name, progress, speed, eta, size, state }], down, up, seeding, connected }
	 * upcoming   { items: [{ kind, at, allDay, title, subtitle, has }] }
	 * metric     { value, unit, title, history: [number] }
	 * baby       { name, kicker, city, birthDate, born, age: { num, unit, detail }, length, weight,
	 *              measured, photos: [url], photo, interval, tint, ready }            photo = the first URL or ""; interval in s
	 */
	const SHAPES = {
		weather: { label: "Weather" },
		events: { label: "Calendar" },
		headlines: { label: "Headlines" },
		services: { label: "Services" },
		host: { label: "Server" },
		media: { label: "Now playing" },
		music: { label: "Music" },
		transfers: { label: "Downloads" },
		upcoming: { label: "Coming soon" },
		metric: { label: "Number" },
		baby: { label: "Baby" }
	};

	const SOURCE_ID = /^mm:[a-z0-9][a-z0-9_.-]{0,80}$/;
	const PROVIDE = "STUDIO_PROVIDE";

	/* The source id for a module's data of one shape. */
	function providerId (moduleName, shape) {
		return `mm:${String(moduleName).toLowerCase()}.${shape}`;
	}

	// "MMM-Homelab" -> "Homelab"
	const moduleLabel = (name) => String(name).replace(/^MMM-/, "").replace(/([a-z])([A-Z])/g, "$1 $2");

	function providerSource (moduleName, shape) {
		return { id: providerId(moduleName, shape), type: "provider", module: moduleName, shape, label: `${moduleLabel(moduleName)} · ${SHAPES[shape].label}` };
	}

	/* ---------- MagicMirror's own modules as sources ---------- */

	const RAIN = 50; // % chance from which an hour counts as rainy

	// "day-cloudy-high" -> "Cloudy high"
	function typeText (t) {
		if (!t) return "—";
		const s = String(t).replace(/^(day|night)-(alt-)?/, "").replace(/^sunny$/, "clear").replace(/sprinkle/, "drizzle").replace(/-/g, " ");
		return s.charAt(0).toUpperCase() + s.slice(1);
	}
	/*
	 * The kind of weather, for pictures: clear, night, partly, cloudy, rain,
	 * sunrain, storm, snow, fog (from MagicMirror's weatherType, e.g. "day-cloudy").
	 */
	function weatherKind (t) {
		const s = String(t || "");
		const night = s.startsWith("night");
		if (/thunder|storm|lightning/.test(s)) return "storm";
		if (/snow|sleet|hail/.test(s)) return "snow";
		if (/rain|shower|sprinkle|drizzle/.test(s)) return s.startsWith("day-") ? "sunrain" : "rain";
		if (/fog|haze|smoke|dust|mist/.test(s)) return "fog";
		if (/cloud|overcast/.test(s)) return s.startsWith("day-") ? "partly" : "cloudy";
		return night ? "night" : "clear";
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
				kind: weatherKind(c.weatherType),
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
				date: localDay(Number(f.date)), // the local day: toISOString's UTC day is a day early before 01:00/02:00 here
				high: round(f.maxTemperature),
				low: round(f.minTemperature),
				text: typeText(f.weatherType),
				kind: weatherKind(f.weatherType),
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

	/* "YYYY-MM-DD" of a time, in this device's own time zone */
	function localDay (ms) {
		const d = new Date(ms);
		return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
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

	/*
	 * Every source the modules in config.js offer: translated ones, plus what
	 * modules declare in studioProvides (provides(name) -> [shape], read from
	 * the module's file on the server).
	 */
	function moduleSources (configModules, provides) {
		const out = [];
		const seen = {};
		for (const m of configModules || []) {
			if (!m || !m.module || m.disabled || seen[m.module]) continue;
			seen[m.module] = true;
			const t = MODULE_SOURCES[m.module];
			if (t) out.push({ id: `mm:${m.module}`, type: "translated", module: m.module, shape: t.shape, label: t.label });
			for (const shape of (provides && provides(m.module)) || []) {
				if (SHAPES[shape]) out.push(providerSource(m.module, shape));
			}
		}
		return out;
	}

	return { SHAPES, SOURCE_ID, PROVIDE, MODULE_SOURCES, moduleSources, providerId, providerSource, fromWeather, fromCalendar, fromNews, typeText };
});
