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
			<div class="mmw-softbar">
				<svg class="mmw-softbar-logo" viewBox="0 0 30 20" fill="none" aria-hidden="true"><path d="M2 14c3.6 0 3.6-9 7.2-9s3.6 9 7.2 9 3.6-9 7.2-9c2.2 0 3.1 3.4 4.4 6" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/></svg>
				<nav>
					<button type="button" class="is-on" data-focus="">${StudioI18n.t("Today")}</button>
					<button type="button" data-focus="plan">${StudioI18n.t("Day plan")}</button>
					<button type="button" data-focus="cal">${StudioI18n.t("Agenda")}</button>
				</nav>
				<span class="mmw-softbar-tools">
					<button type="button" data-bar="link">${StudioI18n.t("Link calendar")}</button>
					<button type="button" data-bar="turn"></button>
					<button type="button" class="is-icon" data-bar="flip" aria-label="${StudioI18n.t("Turn the other way")}"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8a5 5 0 1 0 1.6-3.7"/><path d="M2.8 2.2v2.8h2.8"/></svg></button>
					<button type="button" class="is-round" data-bar="full" aria-label="${StudioI18n.t("Full screen")}"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 6V2.5h3.5M14 10v3.5h-3.5M14 6V2.5h-3.5M2 10v3.5h3.5"/></svg></button>
				</span>
			</div>
			<div class="mmw-glasshead">
				<div class="mmw-glasshead-greet" data-greet></div>
					<div class="mmw-glasshead-sub" data-sub></div>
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
			$("[data-sub]").textContent = settings.household || ""; // the soft style: under the greeting
			const img = $("[data-avatar]");
			if (settings.avatar) img.src = `/MMM-Studio/image/${settings.avatar}`;
			else img.removeAttribute("src");
			img.hidden = !settings.avatar;
			$("[data-who]").hidden = !settings.household && !settings.avatar;
		};
		who(ctx.settings());

		/*
		 * The soft style's bar (css/soft.css): Today shows everything; Day plan and Agenda show that
		 * one tile over the whole screen, and go back to Today by themselves after two minutes.
		 * On the right: where calendars are linked (the phone page), the screen turned on its side
		 * or back, the other way round, and full screen.
		 */
		const TILE = { plan: ".mmw-babyschedule", cal: ".mmw-week" };
		let back = 0;
		const focus = (what) => {
			const canvas = ctx.el.closest(".mms-canvas");
			if (!canvas || (what && !canvas.querySelector(`.mms-tile ${TILE[what]}`))) return;
			if (what) canvas.dataset.focus = what;
			else delete canvas.dataset.focus;
			for (const b of ctx.el.querySelectorAll("[data-focus]")) b.classList.toggle("is-on", b.dataset.focus === what);
			clearTimeout(back);
			const after = ctx.opt?.("barBack") ?? 2; // minutes; 0: stays until Today is pressed
			if (what && after) back = setTimeout(() => focus(""), after * 60000);
		};
		const turned = (settings) => {
			// named after what pressing it gives: on a screen that stands by itself, a turn lays the layout down
			const standing = (window.innerHeight >= window.innerWidth) !== !!settings.turn;
			$("[data-bar=turn]").textContent = StudioI18n.t(standing ? "Landscape" : "Portrait");
			$("[data-bar=flip]").hidden = !settings.turn;
		};
		turned(ctx.settings());
		$(".mmw-softbar").hidden = ctx.opt?.("bar") === false; // the tile's choice: without the bar
		$(".mmw-softbar").addEventListener("click", (e) => {
			const btn = e.target.closest("button");
			if (!btn) return;
			if (btn.dataset.focus !== undefined) return focus(btn.dataset.focus);
			const turn = ctx.settings().turn;
			if (btn.dataset.bar === "turn") ctx.save?.({ turn: turn ? "" : "left" });
			else if (btn.dataset.bar === "flip") ctx.save?.({ turn: turn === "left" ? "right" : "left" });
			else if (btn.dataset.bar === "link") window.open("/MMM-Studio/settings", "_blank", "noopener");
			else if (btn.dataset.bar === "full") {
				if (document.fullscreenElement) document.exitFullscreen?.();
				else document.documentElement.requestFullscreen?.().catch(() => {});
			}
		});

		return {
			destroy: () => clearTimeout(back),
			onSettings: (settings) => {
				who(settings);
				title(settings);
				turned(settings);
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
