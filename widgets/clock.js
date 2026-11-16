/* Clock (hero): the giant poster clock, the date line and the seconds bar. */
StudioWidgets.register("clock", {
	create (ctx) {
		ctx.el.innerHTML = `
			<div class="mmp-clock">
				<span data-hh></span>
				<span class="mmp-colon" aria-hidden="true"><i></i><i></i></span>
				<span class="mmp-min" data-mm></span>
				<span class="mmp-ampm label" data-ampm></span>
			</div>
			<div class="mmp-dateline">
				<div class="mmp-date" data-date></div>
				<div class="mmp-sec label">
					<span>Sec</span>
					<div class="track"><div class="fill" data-fill></div></div>
					<span class="num" data-ss></span>
				</div>
			</div>`;
		const $ = (sel) => ctx.el.querySelector(sel);
		const hh = $("[data-hh]");
		const mm = $("[data-mm]");
		const ampm = $("[data-ampm]");
		const date = $("[data-date]");
		const fill = $("[data-fill]");
		const ss = $("[data-ss]");
		const pad = (v) => String(v).padStart(2, "0");

		return {
			tick (now) {
				const h = now.getHours();
				const s = now.getSeconds();
				const is12 = ctx.theme().is12h;
				hh.textContent = is12 ? String((h % 12) || 12) : pad(h);
				mm.textContent = pad(now.getMinutes());
				ampm.textContent = is12 ? (h < 12 ? "AM" : "PM") : "";
				date.textContent = `${now.toLocaleDateString(ctx.locale, { weekday: "long" })}, ${now.toLocaleDateString(ctx.locale, { day: "numeric", month: "long" })}`;
				fill.style.width = `${Math.round((s / 59) * 100)}%`;
				ss.textContent = pad(s);
			}
		};
	}
});
