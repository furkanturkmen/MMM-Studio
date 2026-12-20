/*
 * Agenda (half): what's coming up, grouped by day (Today, Tomorrow, then the
 * weekday), each event with its time and title. Rows that don't fit the
 * column are left out, never squeezed. Data: an events source (a calendar
 * link, or MagicMirror's own calendar module).
 */
StudioWidgets.register("agenda", {
	create (ctx) {
		const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]));
		const title = `${ctx.number ? `${ctx.number} — ` : ""}${StudioI18n.t("Agenda")}`;
		const locale = ctx.locale || "en-GB";
		let payload = {};
		let todayCount = 0;
		let lastMinute = -1;

		const dayStart = (t) => {
			const d = new Date(t);
			d.setHours(0, 0, 0, 0);
			return +d;
		};
		const time = (t) => new Date(t).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
		const dayName = (start, today) => {
			const diff = Math.round((start - today) / 864e5);
			if (diff === 0) return StudioI18n.t("Today");
			if (diff === 1) return StudioI18n.t("Tomorrow");
			return new Date(start).toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" });
		};

		const draw = () => {
			const { data, error } = payload;
			const head = `<div class="mmp-section label">${title}${error && data ? ` <span class="mmw-stale">· ${StudioI18n.t("stale")}</span>` : ""}</div>`;
			if (!data) {
				ctx.el.innerHTML = `<div class="mmw-agenda">${head}<div class="mmw-empty label">${error ? StudioI18n.t("Calendar unavailable") : StudioI18n.t("Loading…")}</div></div>`;
				return;
			}
			const now = Date.now();
			const today = dayStart(now);
			// still to come or going on now; an all-day event counts for its whole day
			const list = data.events.filter((e) => (e.allDay ? e.end > today : e.end > now)).slice(0, 30);
			todayCount = list.filter((e) => e.start < today + 864e5).length;
			if (!list.length) {
				ctx.el.innerHTML = `<div class="mmw-agenda">${head}<div class="mmw-empty label">${StudioI18n.t("Nothing planned")}</div></div>`;
				return;
			}
			const days = new Map();
			for (const e of list) {
				const d = Math.max(today, dayStart(e.start)); // started before today: show under today
				if (!days.has(d)) days.set(d, []);
				days.get(d).push(e);
			}
			let html = "";
			for (const [d, events] of days) {
				html += `<div class="mmw-agenda-day"><div class="mmw-agenda-date label">${esc(dayName(d, today))}</div>`;
				for (const e of events) {
					const when = e.allDay ? StudioI18n.t("All day") : e.start <= now ? StudioI18n.t("Now") : time(e.start);
					html += `<div class="mmw-agenda-row${e.start <= now && !e.allDay ? " is-now" : ""}">
						<span class="mmw-agenda-time label">${esc(when)}</span>
						<span class="mmw-agenda-title">${esc(e.title)}</span>
					</div>`;
				}
				html += "</div>";
			}
			const top = ctx.el.querySelector(".mmw-agenda-list")?.scrollTop || 0;
			ctx.el.innerHTML = `<div class="mmw-agenda">${head}<div class="mmw-agenda-list">${html}</div></div>`;
			ctx.el.querySelector(".mmw-agenda-list").scrollTop = top; // redrawn each minute: stay where it was scrolled to
			fit();
		};

		/*
		 * Whole events only: the last ones (and a day left without any) go, and "+3 more" says so.
		 * Not when the tile scrolls by itself (Auto-scroll on): then all of them, scrolling.
		 */
		const fit = () => {
			if (ctx.settings().tileStyle?.[ctx.slot]?.autoscroll) return;
			const box = ctx.el.querySelector(".mmw-agenda-list");
			if (!box || !box.clientHeight) return;
			box.scrollTop = 0;
			const over = () => box.scrollHeight > box.clientHeight + 1;
			const rows = [...box.querySelectorAll(".mmw-agenda-row")];
			let more = null;
			let cut = 0;
			for (let i = rows.length - 1; i > 0 && over(); i--) {
				rows[i].classList.add("is-cut");
				const day = rows[i].parentElement;
				if (!day.querySelector(".mmw-agenda-row:not(.is-cut)")) day.classList.add("is-cut");
				if (!more) {
					more = document.createElement("div");
					more.className = "mmw-more label";
					box.append(more);
				}
				more.textContent = StudioI18n.t("+{n} more", { n: ++cut });
			}
		};
		let size = "";
		let fitAt = 0; // a list that cannot get shorter is not redrawn every second

		draw();
		// a web font that arrives after the first draw changes every row's height: fit again
		// (the tick below only fits again when rows overflow, not when there is room for more)
		document.fonts?.ready.then(draw);
		return {
			onData: (_, p) => {
				payload = p;
				draw();
			},
			// "Now" and past events change with the clock
			tick: (now = new Date()) => {
				// the first draw may come before the tile has its size; a new size fits again
				const box = ctx.el.querySelector(".mmw-agenda-list");
				const s = box ? `${box.clientWidth}x${box.clientHeight}` : "";
				const overflows = box && box.scrollHeight > box.clientHeight + 1 && !ctx.settings().tileStyle?.[ctx.slot]?.autoscroll;
				if (s !== size || (overflows && now - fitAt > 3000)) {
					size = s;
					fitAt = +now;
					draw();
				}
				if (now.getMinutes() !== lastMinute) {
					lastMinute = now.getMinutes();
					draw();
				}
			},
			onResize: draw,
			// "only when something is on today"
			isEmpty: () => todayCount === 0
		};
	}
});
