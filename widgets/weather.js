/*
 * Weather (half): temperature, condition, high/low/feels, a 12-hour bar chart
 * with rainy hours hatched, and when rain starts. Data: a weather source, e.g.
 * MagicMirror's weather module (the chart needs one with type "hourly").
 * Landscape draws the compact version from PosterLandscape.dc.html.
 */
StudioWidgets.register("weather", {
	create (ctx) {
		// the compact row (PosterLandscape) for wide and strip tiles, the column otherwise
		const isCompact = () => ["wide", "strip"].includes(ctx.size().size);
		let compact = isCompact();
		let last = {};
		const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]));
		const title = `${ctx.number ? `${ctx.number} — ` : ""}${StudioI18n.t("Weather")}`;

		const draw = ({ data, error }) => {
			const land = compact;
			if (!data) {
				ctx.el.innerHTML = `<div class="mmw-weather"><div class="mmp-section label">${title}</div><div class="mmw-empty label">${error ? StudioI18n.t("Weather unavailable") : StudioI18n.t("Loading…")}</div></div>`;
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
					<div class="bar" style="height:calc(${Math.round(lo + ((b.temp - min) / span) * (hi - lo))} * var(--u, 1px))"></div>
					<span class="h">${b.label}</span>
				</div>`).join("");
			const rain = data.rain
				? (data.rain.now ? `${StudioI18n.t("Rain now")}${data.rain.chance != null ? ` — ${data.rain.chance}%` : ""}` : `${StudioI18n.t("Rain from {at}", { at: data.rain.at })}${data.rain.chance != null ? ` — ${data.rain.chance}%` : ""}`)
				: data.hours && data.hours.length ? StudioI18n.t("No rain in the next 12 h") : "";
			const words = esc(StudioI18n.t(data.text)).split(" ");
			const cond = words.length > 1 ? `${words[0]}<br>${words.slice(1).join(" ")}` : words[0];
			const stale = error ? ` <span class="mmw-stale">· ${StudioI18n.t("stale")}</span>` : "";
			const deg = (v) => (v == null ? "—" : `${String(v).padStart(2, "0")}°`);
			const label = StudioI18n.t("H {high} / L {low}", { high: deg(data.high), low: deg(data.low) });
			// no hourly bars (MagicMirror's weather in "forecast" mode): the coming days instead
			const days = !bars && (data.days || []).length > 1
				? data.days.slice(1, 6).map((d) => `
					<div class="mmw-day">
						<span class="label">${esc(new Date(`${d.date}T12:00`).toLocaleDateString(ctx.locale, { weekday: "short" }))}</span>
						<span class="mmw-day-text">${esc(StudioI18n.t(d.text))}</span>
						<i class="mmw-wx3d" data-wx="${esc(d.kind || "")}" aria-hidden="true"></i>
						<span class="mmw-day-t"><b>${deg(d.high)}</b> ${deg(d.low)}</span>
					</div>`).join("")
				: "";

			// a dial of ticks from today's low to its high, the ticks up to now's temperature lit
			// (drawn in the glass styles only, css/frame.css)
			const dial = (() => {
				if (data.temp == null || data.low == null || data.high == null) return "";
				const lo = Math.min(data.low, data.temp);
				const hi = Math.max(data.high, data.temp, lo + 1);
				const at = (data.temp - lo) / (hi - lo);
				const N = 41;
				const pt = (f, r) => {
					const a = (-120 + f * 240) * Math.PI / 180;
					return [(50 + r * Math.sin(a)).toFixed(2), (50 - r * Math.cos(a)).toFixed(2)];
				};
				let ticks = "";
				for (let i = 0; i < N; i++) {
					const f = i / (N - 1);
					const [x1, y1] = pt(f, 46);
					const [x2, y2] = pt(f, i % 5 === 0 ? 39 : 42);
					ticks += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"${f <= at + 0.001 ? " class=\"on\"" : ""}/>`;
				}
				const [kx, ky] = pt(at, 46);
				return `<svg class="mmw-wx-dial" viewBox="0 0 100 100" aria-hidden="true">${ticks}<circle class="knob" cx="${kx}" cy="${ky}" r="3.4"/></svg>`;
			})();

			// the soft style's row (css/soft.css): picture, temperature, the words, then the next hours
			// (a source without hours: the next days)
			// the tile's choices (StudioCore.OPTIONS): hours or days, how many, or none
			const ahead = ctx.opt?.("wxAhead") ?? "hours";
			const count = ctx.opt?.("wxCount") ?? 4;
			const next = ahead === "off" ? "" : ahead === "hours" && (data.hours || []).length > 1
				? data.hours.slice(1, 1 + count).map((x) => `<div><span>${esc(String(x.time).slice(0, 2).replace(/^0/, ""))}</span><i class="mmw-wx3d" data-wx="${x.rain ? "rain" : ""}" aria-hidden="true"></i><b>${x.temp}°</b></div>`).join("")
				: (data.days || []).slice(1, 1 + count).map((d) => `<div><span>${esc(new Date(`${d.date}T12:00`).toLocaleDateString(ctx.locale, { weekday: "short" }))}</span><i class="mmw-wx3d" data-wx="${esc(d.kind || "")}" aria-hidden="true"></i><b>${d.high == null ? "—" : `${d.high}°`}</b></div>`).join("");
			const soft = `
				<div class="mmw-wxsoft">
					<i class="mmw-wx3d is-now" data-wx="${esc(data.kind || "")}" aria-hidden="true"></i>
					<b class="mmw-wxsoft-t">${data.temp}°</b>
					<span class="mmw-wxsoft-m"><b>${esc(StudioI18n.t(data.text))}</b><span>${esc([String(data.place || "").split(",")[0], data.feels == null ? "" : StudioI18n.t("feels like {t}", { t: `${data.feels}°` })].filter(Boolean).join(" · "))}</span></span>
					<span class="mmw-wxsoft-h">${next}</span>
				</div>`;

			ctx.el.innerHTML = land
				? `
				<div class="mmw-weather is-compact">
					<div class="mmw-weather-top label"><span>${title}${stale}</span><span>${rain}</span></div>
					<div class="mmw-weather-row">
						<div class="mmw-weather-now">
							${dial}
							<div class="mmp-temp head var">${data.temp}°</div>
							<i class="mmw-wx3d is-now" data-wx="${esc(data.kind || "")}" aria-hidden="true"></i>
							<div class="mmw-weather-text">
								<div class="mmp-cond">${cond}</div>
								<div class="mmp-small label">${label}</div>
							</div>
						</div>
						${bars ? `<div class="mmp-bars" role="img" aria-label="${StudioI18n.t("Next 12 hours")}">${bars}</div>` : days ? `<div class="mmw-days is-row">${days}</div>` : ""}
					</div>
					${soft}
				</div>`
				: `
				<div class="mmw-weather">
					<div class="mmp-section label">${title}${stale}</div>
					<div class="mmw-weather-now">
						${dial}
						<div class="mmp-temp head var">${data.temp}°</div>
						<i class="mmw-wx3d is-now" data-wx="${esc(data.kind || "")}" aria-hidden="true"></i>
						<div class="mmw-weather-text">
							<div class="mmp-cond">${cond}</div>
							<div class="mmp-small label">${label}<br>${StudioI18n.t("Feels {t}", { t: deg(data.feels) })}</div>
						</div>
					</div>
					${bars ? `<div class="mmp-bars" role="img" aria-label="${StudioI18n.t("Next 12 hours")}">${bars}</div>` : ""}
					${days ? `<div class="mmw-days">${days}</div>` : ""}
					${rain ? `<div class="mmp-rainkey label"><i></i><span>${rain}</span></div>` : ""}
				${soft}
				</div>`;
		};

		// the days beside the temperature (a wide, low tile): as many whole days as fit next to it,
		// from tomorrow on; fewer than two fit: none (squeezed, they run into each other)
		const fitRow = () => {
			const row = ctx.el.querySelector(".mmw-days.is-row");
			if (!row) return;
			const s = `${ctx.el.clientWidth}x${ctx.el.clientHeight}`; // the tile's: a hidden row has no size of its own
			if (row.dataset.fit === s) return;
			row.dataset.fit = s;
			row.classList.remove("is-cut");
			const days = [...row.querySelectorAll(".mmw-day")];
			for (const d of days) d.classList.remove("is-cut");
			const squeezed = () => row.scrollWidth > row.clientWidth + 1 || days.some((d) => !d.classList.contains("is-cut") && [...d.children].some((c) => c.scrollWidth > d.clientWidth + 1));
			let shown = days.length;
			while (shown > 0 && squeezed()) days[--shown].classList.add("is-cut");
			if (shown < 2) row.classList.add("is-cut");
		};

		// the days below: whole rows only, fitted again after a redraw or a new size
		// (the first draw may come before the tile has its size)
		const fitDays = () => {
			fitRow();
			const box = ctx.el.querySelector(".mmw-days:not(.is-row)");
			if (!box) return;
			const s = `${box.clientWidth}x${box.clientHeight}`;
			// fitted for this size and still fits (a web font arriving late makes rows taller)
			const t = Date.now();
			if (box.dataset.fit === s && (box.scrollHeight <= box.clientHeight + 1 || t - box.__fitAt < 3000)) return;
			box.dataset.fit = s;
			box.__fitAt = t;
			for (const el of box.querySelectorAll(".is-cut")) el.classList.remove("is-cut");
			StudioFit.whole(box, box, { after: null });
		};
		draw((last = ctx.data("weather") || {}));
		return {
			tick: fitDays,
			onData: (_, payload) => {
				draw((last = payload));
				fitDays();
			},
			onResize: () => {
				if (isCompact() !== compact) {
					compact = isCompact();
					draw(last);
				}
			}
		};
	}
});
