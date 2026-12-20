/*
 * Spec line (line): title, ISO week and day of the year, the time and the date. Landscape adds
 * the weekday. The time is hidden when a clock tile is on screen.
 * The glass style draws a header instead (css/glass.css): the time and the date on the
 * left, the household's name ("Alex & Sam") and photo on the right.
 */
StudioWidgets.register("header", {
	create (ctx) {
		ctx.el.innerHTML = `
			<header class="mmw-header label">
				<span class="ink" data-title></span>
				<span data-day></span>
				<span>${StudioI18n.t("WK")} <span data-week></span> · Nº <span data-doy></span></span>
				<span><b class="mmw-header-time" data-htime></b><span data-date></span></span>
			</header>
			<div class="mmw-glasshead">
				<div class="mmw-glasshead-greet" data-greet></div>
				<div class="mmw-glasshead-time"><b data-time></b><span data-long></span><span class="mmw-glasshead-stack"><b data-sdate></b><span data-sday></span><i data-sweek></i></span></div>
				<div class="mmw-glasshead-who" data-who><img data-avatar alt=""><span data-household></span></div>
			</div>`; /* a div: MagicMirror styles every <header> (capitals, a rule under it) */
		const $ = (sel) => ctx.el.querySelector(sel);
		// the household's own name when it has one ("Alex & Sam"), else the title from config.js
		const title = (settings) => {
			$("[data-title]").textContent = settings.household || ctx.config.title;
		};
		title(ctx.settings());
		const pad = (v) => String(v).padStart(2, "0");
		let day = -1;
		let minute = -1;

		const who = (settings) => {
			$("[data-household]").textContent = settings.household || "";
			const img = $("[data-avatar]");
			if (settings.avatar) img.src = `/MMM-Studio/image/${settings.avatar}`;
			else img.removeAttribute("src");
			img.hidden = !settings.avatar;
			$("[data-who]").hidden = !settings.household && !settings.avatar;
		};
		who(ctx.settings());

		return {
			onSettings: (settings) => {
				who(settings);
				title(settings);
				minute = -1; // 12- or 24-hour may have changed: draw the time again on the next tick
			},
			tick (now) {
				if (now.getMinutes() !== minute) {
					minute = now.getMinutes();
					const h = now.getHours();
					const hours = ctx.theme().is12h ? String((h % 12) || 12) : pad(h);
					// the spec line's time shows only when no clock tile is on screen (css/widgets.css)
					$("[data-htime]").textContent = `${hours}:${pad(minute)}`;
					// the glass header: the minutes on their own, drawn as the Minutes setting says (css/glass.css)
					$("[data-time]").innerHTML = `${hours}:<span class="mmw-min">${pad(minute)}</span>`;
					// the soft style's greeting over the time (css/soft.css)
					$("[data-greet]").textContent = StudioI18n.t(StudioCore.greeting(h));
				}
				if (now.getDate() === day) return;
				day = now.getDate();
				$("[data-week]").textContent = StudioCore.isoWeek(now);
				// the soft style's date beside the time: date, weekday, week
				$("[data-sdate]").textContent = now.toLocaleDateString(ctx.locale, { day: "2-digit", month: "long", year: "numeric" });
				$("[data-sday]").textContent = now.toLocaleDateString(ctx.locale, { weekday: "long" });
				$("[data-sweek]").textContent = `${StudioI18n.t("Week")} ${StudioCore.isoWeek(now)}`;
				$("[data-doy]").textContent = `${StudioCore.dayOfYear(now)}/${StudioCore.daysInYear(now)}`;
				$("[data-day]").textContent = `${now.toLocaleDateString(ctx.locale, { weekday: "long" })} ${now.toLocaleDateString(ctx.locale, { day: "numeric", month: "long" })}`;
				$("[data-date]").textContent = `${pad(now.getDate())}.${pad(now.getMonth() + 1)}.${String(now.getFullYear()).slice(2)}`;
				const long = now.toLocaleDateString(ctx.locale, { weekday: "long", day: "numeric", month: "short", year: "numeric" });
				$("[data-long]").textContent = long.charAt(0).toUpperCase() + long.slice(1);
			}
		};
	}
});
