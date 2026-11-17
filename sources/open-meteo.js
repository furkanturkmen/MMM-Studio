/*
 * Open-Meteo (free, no key) → weather: now, today's high and low, the next
 * 12 hours (and 2-hour bars for the chart, rainy ones marked), when rain
 * starts, and the coming days.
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
	label: "Weather (Open-Meteo)",
	desc: "Free weather for any place, no account needed",
	shape: "weather",
	interval: 15 * 60,
	fields: {
		place: { label: "Place name", type: "text", default: "Amsterdam", hint: "Only for the label" },
		lat: { label: "Latitude", type: "number", default: 52.3676, min: -90, max: 90 },
		lon: { label: "Longitude", type: "number", default: 4.9041, min: -180, max: 180 },
		rainThreshold: { label: "Rain from (% chance)", type: "number", default: 50, min: 5, max: 100 }
	},

	async fetch ({ place, lat, lon, rainThreshold }) {
		const q = new URLSearchParams({
			latitude: lat,
			longitude: lon,
			current: "temperature_2m,apparent_temperature,weather_code,wind_speed_10m,relative_humidity_2m",
			hourly: "temperature_2m,precipitation_probability,precipitation,weather_code",
			daily: "temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max,sunrise,sunset",
			timezone: "auto",
			forecast_hours: "13",
			forecast_days: "7"
		});
		const d = await get(`https://api.open-meteo.com/v1/forecast?${q}`);
		const h = d.hourly;
		const rainy = (i) => (h.precipitation_probability[i] ?? 0) >= rainThreshold || (h.precipitation[i] ?? 0) >= 0.2;

		const hours = h.time.map((t, i) => ({
			time: t.slice(11, 16),
			temp: Math.round(h.temperature_2m[i]),
			chance: h.precipitation_probability[i] ?? null,
			rain: rainy(i),
			code: h.weather_code[i]
		}));
		// bars: now, then every 2 hours, 7 in total (as in the design)
		const bars = hours.filter((_, i) => i % 2 === 0).slice(0, 7)
			.map((x, i) => ({ label: i === 0 ? "NOW" : x.time.slice(0, 2), temp: x.temp, rain: x.rain }));
		const firstRain = hours.findIndex((x) => x.rain);
		const dd = d.daily;

		return {
			place,
			temp: Math.round(d.current.temperature_2m),
			feels: Math.round(d.current.apparent_temperature),
			code: d.current.weather_code,
			text: CODES[d.current.weather_code] || "—",
			wind: Math.round(d.current.wind_speed_10m),
			humidity: d.current.relative_humidity_2m,
			high: Math.round(dd.temperature_2m_max[0]),
			low: Math.round(dd.temperature_2m_min[0]),
			sunrise: dd.sunrise[0].slice(11, 16),
			sunset: dd.sunset[0].slice(11, 16),
			hours,
			bars,
			rain: firstRain === -1 ? null : { at: hours[firstRain].time, chance: hours[firstRain].chance, now: firstRain === 0 },
			days: dd.time.map((t, i) => ({
				date: t,
				high: Math.round(dd.temperature_2m_max[i]),
				low: Math.round(dd.temperature_2m_min[i]),
				code: dd.weather_code[i],
				text: CODES[dd.weather_code[i]] || "—",
				chance: dd.precipitation_probability_max[i] ?? null
			}))
		};
	}
};
