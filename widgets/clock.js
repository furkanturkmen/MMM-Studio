/*
 * Clock (hero): the giant poster clock.
 * Portrait: hours, colon and minutes in a row, with the date line and seconds bar below.
 * Landscape: hours stacked over minutes, the colon dots, AM/PM and seconds beside them
 * (the date sits in the header line there).
 */
StudioWidgets.register("clock", {
	create (ctx) {
		const stacked = ctx.layout === "landscape";
		ctx.el.innerHTML = stacked
			? `
			<div class="mmp-clock-stack">
				<div class="digits">
					<span data-hh></span>
					<span class="mmp-min" data-mm></span>
				</div>
				<div class="side">
					<span class="dot" aria-hidden="true"></span>
					<span class="dot" aria-hidden="true"></span>
					<span class="ampm label" data-ampm></span>
					<span class="sec label">Sec</span>
					<span class="ss" data-ss></span>
				</div>
			</div>`
			: `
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
		const ss = $("[data-ss]");
		const date = $("[data-date]");
		const fill = $("[data-fill]");
		const pad = (v) => String(v).padStart(2, "0");

		return {
			tick (now) {
				const h = now.getHours();
				const s = now.getSeconds();
				const is12 = ctx.theme().is12h;
				hh.textContent = is12 ? String((h % 12) || 12) : pad(h);
				mm.textContent = pad(now.getMinutes());
				ampm.textContent = is12 ? (h < 12 ? "AM" : "PM") : "";
				ss.textContent = pad(s);
				if (date) date.textContent = `${now.toLocaleDateString(ctx.locale, { weekday: "long" })}, ${now.toLocaleDateString(ctx.locale, { day: "numeric", month: "long" })}`;
				if (fill) fill.style.width = `${Math.round((s / 59) * 100)}%`;
			}
		};
	}
});
