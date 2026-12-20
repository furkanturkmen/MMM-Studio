/*
 * Clock: the giant poster clock, laid out for its tile.
 *   row    hours, colon and minutes in a row, the date and seconds bar below
 *          (the portrait design); for wide tiles
 *   stack  hours over minutes, the colon dots, AM/PM and seconds beside them
 *          (the landscape design); for squarish and tall tiles
 *   (row or stack: whichever makes the digits bigger in this tile)
 *   strip  the time with the date beside it, one line
 * The type is sized to the tile (css/sizes.css); "Clock size" scales it.
 */
StudioWidgets.register("clock", {
	create (ctx) {
		const pad = (v) => String(v).padStart(2, "0");
		let layout = "";
		let refs = {};

		// whichever gives the bigger digits (the same sizes as css/sizes.css: row min(50cqw, 98cqh), stack min(76cqw, 62cqh))
		const layoutFor = ({ size, w, h }) => {
			if (size === "strip") return "strip";
			if (size === "tall") return "stack";
			if (!w || !h) return "row";
			return Math.min(w * 0.5, h * 0.98) >= Math.min(w * 0.76, h * 0.62) ? "row" : "stack";
		};

		const build = () => {
			layout = layoutFor(ctx.size());
			ctx.el.innerHTML = layout === "stack"
				? `
				<div class="mmw-clock is-stack">
					<div class="mmp-clock-stack">
						<div class="digits">
							<span data-hh></span>
							<span class="mmp-min" data-mm></span>
						</div>
						<div class="side">
							<span class="dot" aria-hidden="true"></span>
							<span class="dot" aria-hidden="true"></span>
							<span class="ampm label" data-ampm></span>
							<span class="sec label">${StudioI18n.t("Sec")}</span>
							<span class="ss" data-ss></span>
						</div>
					</div>
				</div>
				<div class="mmw-softclock"><b data-stime></b><span class="mmw-softclock-stack"><b data-sdate></b><span data-sday></span><i data-sweek></i></span></div>`
				: `
				<div class="mmw-clock is-${layout}">
					<div class="mmp-clock">
						<span data-hh></span>
						<span class="mmp-colon" aria-hidden="true"><i></i><i></i></span>
						<span class="mmp-min" data-mm></span>
						<span class="mmp-ampm label" data-ampm></span>
					</div>
					<div class="mmp-dateline">
						<div class="mmp-date" data-date></div>
						<div class="mmp-sec label">
							<span>${StudioI18n.t("Sec")}</span>
							<div class="track"><div class="fill" data-fill></div></div>
							<span class="num" data-ss></span>
						</div>
					</div>
				</div>
				<div class="mmw-softclock"><b data-stime></b><span class="mmw-softclock-stack"><b data-sdate></b><span data-sday></span><i data-sweek></i></span></div>`;
			const $ = (sel) => ctx.el.querySelector(sel);
			// the soft style (css/soft.css): the time with the date, the weekday and the week stacked beside it
			$(".mmw-softclock-stack").hidden = ctx.opt?.("clockDate") === false;
			$("[data-sweek]").hidden = ctx.opt?.("clockWeek") === false;
			refs = { stime: $("[data-stime]"), sdate: $("[data-sdate]"), sday: $("[data-sday]"), sweek: $("[data-sweek]"), hh: $("[data-hh]"), mm: $("[data-mm]"), ampm: $("[data-ampm]"), ss: $("[data-ss]"), date: $("[data-date]"), fill: $("[data-fill]") };
			tick(new Date());
		};

		const tick = (now) => {
			const h = now.getHours();
			const s = now.getSeconds();
			const is12 = ctx.theme().is12h;
			refs.hh.textContent = is12 ? String((h % 12) || 12) : pad(h);
			refs.mm.textContent = pad(now.getMinutes());
			refs.ampm.textContent = is12 ? (h < 12 ? "AM" : "PM") : "";
			refs.ss.textContent = pad(s);
			if (refs.date) {
				const long = ctx.size().size !== "s" && ctx.size().size !== "strip";
				refs.date.textContent = long
					? `${now.toLocaleDateString(ctx.locale, { weekday: "long" })}, ${now.toLocaleDateString(ctx.locale, { day: "numeric", month: "long" })}`
					: now.toLocaleDateString(ctx.locale, { weekday: "short", day: "numeric", month: "short" });
			}
			refs.stime.textContent = `${refs.hh.textContent}:${refs.mm.textContent}`;
			refs.sdate.textContent = now.toLocaleDateString(ctx.locale, { day: "2-digit", month: "long", year: "numeric" });
			refs.sday.textContent = now.toLocaleDateString(ctx.locale, { weekday: "long" });
			refs.sweek.textContent = `${StudioI18n.t("Week")} ${StudioCore.isoWeek(now)}`;
			if (refs.fill) refs.fill.style.width = `${Math.round((s / 59) * 100)}%`;
		};

		build();
		return {
			tick,
			onResize: (size) => {
				if (layoutFor(size) !== layout) build();
				else tick(new Date());
			}
		};
	}
});
