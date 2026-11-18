/*
 * Agenda (half): what's coming up, grouped by day (Today, Tomorrow, then the
 * weekday), each event with its time and title. Rows that don't fit the
 * column are left out, never squeezed. Data: an events source (a calendar
 * link, or MagicMirror's own calendar module).
 */
StudioWidgets.register("agenda", {
	create (ctx) {
		const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]));
		const title = `${ctx.number ? `${ctx.number} — ` : ""}Agenda`;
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
			if (diff === 0) return "Today";
			if (diff === 1) return "Tomorrow";
			return new Date(start).toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" });
		};

		const draw = () => {
			const { data, error } = payload;
			const head = `<div class="mmp-section label">${title}${error && data ? " <span class=\"mmw-stale\">· stale</span>" : ""}</div>`;
			if (!data) {
				ctx.el.innerHTML = `<div class="mmw-agenda">${head}<div class="mmw-empty label">${error ? "Calendar unavailable" : "Loading…"}</div></div>`;
				return;
			}
			const now = Date.now();
			const today = dayStart(now);
			// still to come or going on now; an all-day event counts for its whole day
			const list = data.events.filter((e) => (e.allDay ? e.end > today : e.end > now)).slice(0, 30);
			todayCount = list.filter((e) => e.start < today + 864e5).length;
			if (!list.length) {
				ctx.el.innerHTML = `<div class="mmw-agenda">${head}<div class="mmw-empty label">Nothing planned</div></div>`;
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
					const when = e.allDay ? "All day" : e.start <= now ? "Now" : time(e.start);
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
		};

		/* Hide the rows (and then empty days) that would overflow the column. */

		draw();
		return {
			onData: (_, p) => {
				payload = p;
				draw();
			},
			// "Now" and past events change with the clock
			tick: (now = new Date()) => {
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
