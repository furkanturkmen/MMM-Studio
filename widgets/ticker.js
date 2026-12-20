/*
 * Ticker (band): the brief and the headlines, scrolling, separated by an
 * accent star. The run is duplicated so it loops without a seam.
 * Brief: rain coming, any service that is down. Headlines: RSS feeds.
 */
StudioWidgets.register("ticker", {
	create (ctx) {
		ctx.el.innerHTML = "<div class=\"mmw-ticker\"><div class=\"mmp-marquee-run head var\" data-run></div><ol class=\"mmw-ticker-list\" data-list></ol></div>";
		const run = ctx.el.querySelector("[data-run]");
		const list = ctx.el.querySelector("[data-list]");
		const scrolls = () => ["strip", "wide"].includes(ctx.size().size);
		const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]));
		const star = "<svg width=\"26\" height=\"26\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M12 1v22M1 12h22M4.2 4.2l15.6 15.6M19.8 4.2 4.2 19.8\" stroke=\"var(--mm-accent)\" stroke-width=\"3\" stroke-linecap=\"square\"/></svg>";
		let last = "";

		const items = () => {
			const out = [];
			const w = ctx.data("weather")?.data;
			if (w?.rain) out.push(w.rain.now ? StudioI18n.t("Rain right now — take an umbrella") : StudioI18n.t("Rain from {at} — take an umbrella", { at: w.rain.at }));
			else if (w && w.temp != null) out.push(w.high != null ? StudioI18n.t("{text}, {temp}° — high of {high}° today", { text: StudioI18n.t(w.text), temp: w.temp, high: w.high }) : `${StudioI18n.t(w.text)}, ${w.temp}°`);
			const up = ctx.data("services")?.data;
			if (up?.down.length) out.push(StudioI18n.t("Down: {list}", { list: up.down.join(", ") }));
			for (const h of ctx.data("headlines")?.data?.items || []) out.push({ soft: h.title });
			return out;
		};

		const draw = () => {
			const all = items();
			ctx.el.firstElementChild.classList.toggle("is-list", !scrolls());
			if (!scrolls()) {
				// a bigger tile: the brief and headlines as a list, as many as fit (the rest is clipped)
				const html = all.map((x) => (typeof x === "string" ? `<li class="ink">${esc(x)}</li>` : `<li>${esc(x.soft)}</li>`)).join("");
				if (html !== last) {
					last = html;
					list.innerHTML = html;
					run.innerHTML = "";
				}
				return;
			}
			const html = all.map((x) => (typeof x === "string" ? `<span>${esc(x)}</span>` : `<span class="soft">${esc(x.soft)}</span>`) + star).join("");
			if (html === last) return; // don't restart the scroll for nothing
			last = html;
			list.innerHTML = "";
			run.innerHTML = html ? html + html : "";
			// keep the speed constant (about 60 px/s) whatever the length
			run.style.animationDuration = `${Math.max(20, run.scrollWidth / 2 / 60)}s`;
		};

		draw();
		return { onData: draw, onResize: draw };
	}
});
