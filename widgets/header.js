/* Spec line (line): title, ISO week and day of the year, date. Landscape adds the weekday. */
StudioWidgets.register("header", {
	create (ctx) {
		ctx.el.innerHTML = `
			<header class="mmw-header label">
				<span class="ink" data-title></span>
				<span data-day></span>
				<span>WK <span data-week></span> · Nº <span data-doy></span></span>
				<span data-date></span>
			</header>`;
		const $ = (sel) => ctx.el.querySelector(sel);
		$("[data-title]").textContent = ctx.config.title;
		const pad = (v) => String(v).padStart(2, "0");
		let day = -1;

		return {
			tick (now) {
				if (now.getDate() === day) return;
				day = now.getDate();
				$("[data-week]").textContent = StudioCore.isoWeek(now);
				$("[data-doy]").textContent = `${StudioCore.dayOfYear(now)}/${StudioCore.daysInYear(now)}`;
				$("[data-day]").textContent = `${now.toLocaleDateString(ctx.locale, { weekday: "long" })} ${now.toLocaleDateString(ctx.locale, { day: "numeric", month: "long" })}`;
				$("[data-date]").textContent = `${pad(now.getDate())}.${pad(now.getMonth() + 1)}.${String(now.getFullYear()).slice(2)}`;
			}
		};
	}
});
