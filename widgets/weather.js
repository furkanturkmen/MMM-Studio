/*
 * Weather (half): temperature, condition, high/low/feels, a 12-hour bar chart
 * with rainy hours hatched, and when rain starts. Data: a weather source, e.g.
 * MagicMirror's weather module (the chart needs one with type "hourly").
 * Landscape draws the compact version from PosterLandscape.dc.html.
 */
StudioWidgets.register("weather", {
	create (ctx) {
		const land = ctx.layout === "landscape";
		const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]));
		const title = `${ctx.number ? `${ctx.number} — ` : ""}Weather`;

		const draw = ({ data, error }) => {
			if (!data) {
				ctx.el.innerHTML = `<div class="mmw-weather"><div class="mmp-section label">${title}</div><div class="mmw-empty label">${error ? "Weather unavailable" : "Loading…"}</div></div>`;
				return;
			}
			// MagicMirror's own weather may have no hourly data: no bars then
			const temps = (data.bars || []).map((b) => b.temp);
			const min = temps.length ? Math.min(...temps) : 0;
			const span = temps.length ? Math.max(1, Math.max(...temps) - min) : 1;
			// bar heights in the design's range: 46–111 px portrait, 32–82 px landscape
			const [lo, hi] = land ? [32, 82] : [46, 111];
			const bars = (data.bars || []).map((b, i) => `
				<div class="${i === 0 ? "now" : ""}${b.rain ? " rain" : ""}">
					${land ? "" : `<span class="t">${b.temp}°</span>`}
					<div class="bar" style="height:${Math.round(lo + ((b.temp - min) / span) * (hi - lo))}px"></div>
					<span class="h">${b.label}</span>
				</div>`).join("");
			const rain = data.rain
				? (data.rain.now ? `Rain now${data.rain.chance != null ? ` — ${data.rain.chance}%` : ""}` : `Rain from ${data.rain.at}${data.rain.chance != null ? ` — ${data.rain.chance}%` : ""}`)
				: data.hours && data.hours.length ? "No rain in the next 12 h" : "";
			const words = esc(data.text).split(" ");
			const cond = words.length > 1 ? `${words[0]}<br>${words.slice(1).join(" ")}` : words[0];
			const stale = error ? " <span class=\"mmw-stale\">· stale</span>" : "";
			const deg = (v) => (v == null ? "—" : `${String(v).padStart(2, "0")}°`);
			const label = `H ${deg(data.high)} / L ${deg(data.low)}`;

			ctx.el.innerHTML = land
				? `
				<div class="mmw-weather is-compact">
					<div class="mmw-weather-top label"><span>${title}${stale}</span><span>${rain}</span></div>
					<div class="mmw-weather-row">
						<div class="mmw-weather-now">
							<div class="mmp-temp head var">${data.temp}°</div>
							<div class="mmw-weather-text">
								<div class="mmp-cond">${cond}</div>
								<div class="mmp-small label">${label}</div>
							</div>
						</div>
						${bars ? `<div class="mmp-bars" role="img" aria-label="Next 12 hours">${bars}</div>` : ""}
					</div>
				</div>`
				: `
				<div class="mmw-weather">
					<div class="mmp-section label">${title}${stale}</div>
					<div class="mmw-weather-now">
						<div class="mmp-temp head var">${data.temp}°</div>
						<div class="mmw-weather-text">
							<div class="mmp-cond">${cond}</div>
							<div class="mmp-small label">${label}<br>Feels ${deg(data.feels)}</div>
						</div>
					</div>
					${bars ? `<div class="mmp-bars" role="img" aria-label="Next 12 hours">${bars}</div>` : ""}
					${rain ? `<div class="mmp-rainkey label"><i></i><span>${rain}</span></div>` : ""}
				</div>`;
		};

		draw(ctx.data("weather") || {});
		return { onData: (_, payload) => draw(payload) };
	}
});
