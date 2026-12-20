/* Sun & day (edge): sunrise, how much of the day has gone, sunset. Computed locally. */
StudioWidgets.register("sun", {
	create (ctx) {
		ctx.el.innerHTML = `
			<div class="mmp-sun label">
				<span data-rise></span>
				<span class="ink"><span data-pct></span>% of today</span>
				<span data-set></span>
			</div>`;
		const $ = (sel) => ctx.el.querySelector(sel);
		const time = (d) => d.toLocaleTimeString(ctx.locale, { hour: "2-digit", minute: "2-digit", hour12: ctx.theme().is12h });
		let day = -1;
		let fmt = null;

		return {
			tick (now) {
				const is12 = ctx.theme().is12h;
				if (now.getDate() !== day || fmt !== is12) {
					day = now.getDate();
					fmt = is12;
					const { lat, lon } = ctx.config;
					// no place set in config.js: no sunrise and sunset
					const sun = Number.isFinite(lat) && Number.isFinite(lon) ? StudioCore.sunTimes(now, lat, lon) : null;
					$("[data-rise]").textContent = sun ? `↑ ${StudioI18n.t("Sunrise")} ${time(sun.sunrise)}` : "";
					$("[data-set]").textContent = sun ? `${StudioI18n.t("Sunset")} ${time(sun.sunset)} ↓` : "";
				}
				$("[data-pct]").textContent = Math.round(((now.getHours() * 60 + now.getMinutes()) / 1440) * 100);
			}
		};
	}
});
