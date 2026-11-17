/*
 * Ticker (band): the brief and the headlines, scrolling, separated by an
 * accent star. The run is duplicated so it loops without a seam.
 * Brief: rain coming, any service that is down. Headlines: RSS feeds.
 */
StudioWidgets.register("ticker", {
	create (ctx) {
		ctx.el.innerHTML = "<div class=\"mmp-marquee-run head var\" data-run></div>";
		const run = ctx.el.firstElementChild;
		const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]));
		const star = "<svg width=\"26\" height=\"26\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M12 1v22M1 12h22M4.2 4.2l15.6 15.6M19.8 4.2 4.2 19.8\" stroke=\"var(--mm-accent)\" stroke-width=\"3\" stroke-linecap=\"square\"/></svg>";
		let last = "";

		const items = () => {
			const out = [];
			const w = ctx.data("weather")?.data;
			if (w?.rain) out.push(w.rain.now ? "Rain right now — take an umbrella" : `Rain from ${w.rain.at} — take an umbrella`);
			else if (w && w.temp != null) out.push(w.high != null ? `${w.text}, ${w.temp}° — high of ${w.high}° today` : `${w.text}, ${w.temp}°`);
			const up = ctx.data("services")?.data;
			if (up?.down.length) out.push(`Down: ${up.down.join(", ")}`);
			for (const h of ctx.data("headlines")?.data?.items || []) out.push({ soft: h.title });
			return out;
		};

		const draw = () => {
			const list = items();
			const html = list.map((x) => (typeof x === "string" ? `<span>${esc(x)}</span>` : `<span class="soft">${esc(x.soft)}</span>`) + star).join("");
			if (html === last) return; // don't restart the scroll for nothing
			last = html;
			run.innerHTML = html ? html + html : "";
			// keep the speed constant (about 60 px/s) whatever the length
			run.style.animationDuration = `${Math.max(20, run.scrollWidth / 2 / 60)}s`;
		};

		draw();
		return { onData: draw };
	}
});
