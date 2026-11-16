/*
 * Weather from Open-Meteo (free, no API key): now, today's high and low, and
 * the next 12 hours in 2-hour steps for the bar chart, with the hours where
 * rain is likely marked.
 * Options: lat, lon, rainThreshold (precipitation probability in %, default 50).
 */
const { get } = require("./http");

// WMO weather codes -> short text
const CODES = {
	0: "Clear", 1: "Mostly clear", 2: "Partly cloudy", 3: "Overcast",
	45: "Fog", 48: "Freezing fog",
	51: "Light drizzle", 53: "Drizzle", 55: "Heavy drizzle", 56: "Freezing drizzle", 57: "Freezing drizzle",
	61: "Light rain", 63: "Rain", 65: "Heavy rain", 66: "Freezing rain", 67: "Freezing rain",
	71: "Light snow", 73: "Snow", 75: "Heavy snow", 77: "Snow grains",
	80: "Showers", 81: "Showers", 82: "Heavy showers", 85: "Snow showers", 86: "Snow showers",
	95: "Thunderstorm", 96: "Thunderstorm, hail", 99: "Thunderstorm, hail"
};

module.exports = {
	interval: 15 * 60 * 1000,

	async fetch ({ lat, lon, rainThreshold = 50 }) {
		const q = new URLSearchParams({
			latitude: lat,
			longitude: lon,
			current: "temperature_2m,apparent_temperature,weather_code",
			hourly: "temperature_2m,precipitation_probability,precipitation",
			daily: "temperature_2m_max,temperature_2m_min",
			timezone: "auto",
			forecast_hours: "13",
			forecast_days: "1"
		});
		const d = await get(`https://api.open-meteo.com/v1/forecast?${q}`);
		const h = d.hourly;
		const rainy = (i) => (h.precipitation_probability[i] ?? 0) >= rainThreshold || (h.precipitation[i] ?? 0) >= 0.2;

		// Bars: now, then every 2 hours, 7 in total (as in the design).
		const bars = [];
		for (let i = 0; i <= 12 && i < h.time.length; i += 2) {
			bars.push({
				label: i === 0 ? "NOW" : h.time[i].slice(11, 13),
				temp: Math.round(h.temperature_2m[i]),
				rain: rainy(i)
			});
		}
		const firstRain = h.time.findIndex((_, i) => rainy(i));

		return {
			temp: Math.round(d.current.temperature_2m),
			feels: Math.round(d.current.apparent_temperature),
			text: CODES[d.current.weather_code] || "—",
			high: Math.round(d.daily.temperature_2m_max[0]),
			low: Math.round(d.daily.temperature_2m_min[0]),
			bars,
			rain: firstRain === -1
				? null
				: { at: h.time[firstRain].slice(11, 16), chance: h.precipitation_probability[firstRain] ?? null, now: firstRain === 0 }
		};
	}
};
