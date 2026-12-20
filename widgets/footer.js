/*
 * Footer (line): the household (or the title) and the current preset.
 * The Nursery style shows only the time and the date instead, centred, like the e-ink display's
 * "Updated" line (the time only when no clock tile is on screen).
 */
StudioWidgets.register("footer", {
	create (ctx) {
		ctx.el.innerHTML = "<footer class=\"mmw-footer label\"><span data-left></span><span class=\"mmw-footer-date\"><b class=\"mmw-footer-time\" data-time></b><span data-date></span></span><span data-right></span></footer>";
		const $ = (sel) => ctx.el.querySelector(sel);
		const update = (settings) => {
			// the household and the look, as a colophon; the widget count was for us, not for the room
			$("[data-left]").textContent = settings.household || ctx.config.title.split(" — ")[0];
			$("[data-right]").textContent = settings.preset;
		};
		update(ctx.settings());
		let day = -1;
		let minute = -1;
		const pad = (v) => String(v).padStart(2, "0");
		return {
			onSettings: (settings) => {
				update(settings);
				minute = -1; // 12- or 24-hour may have changed: draw the time again on the next tick
			},
			tick (now) {
				if (now.getMinutes() !== minute) {
					minute = now.getMinutes();
					const h = now.getHours();
					$("[data-time]").textContent = ctx.theme().is12h ? `${(h % 12) || 12}:${pad(minute)}` : `${pad(h)}:${pad(minute)}`;
				}
				if (now.getDate() === day) return;
				day = now.getDate();
				$("[data-date]").textContent = now.toLocaleDateString(ctx.locale || "en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
			}
		};
	}
});
