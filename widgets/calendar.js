/*
 * Calendar views from the same events as the agenda (an events source: MagicMirror's
 * calendar module with one or more iCal links; each calendar's colour comes along):
 *   nextup    what's next: the next appointment big, counting down, the two after it small
 *   calmonth  this month as a grid, a dot (or the title, when there is room) per appointment
 *   calweek   this week, Monday to Sunday, a column per day
 *   calday    today as a timeline, appointments placed by their hours, a line at now
 * The baby's day plan (MMM-BabyMirror) joins in as appointments: the next feeding and sleep in
 * nextup, today's feedings and naps in the week, today's whole plan in the day view.
 * Past events of this month only show when the calendar module broadcasts them
 * (broadcastPastEvents and pastDaysCount in its config).
 */
(function () {
	const t = (s, v) => StudioI18n.t(s, v);
	const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]));
	// a calendar's own colour, only when it is a plain colour (it goes into a style attribute)
	// (the baby's feedings and sleeps: the style's own colours for them, as in the baby tiles)
	const BABY = { feed: "#ffb35c", sleep: "#ff8fb1", night: "#9fb4ff" };
	const colour = (e) => (e.baby ? `var(--fr-${e.baby}, ${BABY[e.baby]})` : /^(#[0-9a-f]{3,8}|[a-z]{3,20})$/i.test(e.color || "") ? e.color : "");
	const dot = (e) => (colour(e) ? ` style="--ev:${colour(e)}"` : "");
	const DAY = 864e5;
	const dayStart = (t0) => {
		const d = new Date(t0);
		d.setHours(0, 0, 0, 0);
		return +d;
	};
	const addDays = (t0, n) => {
		const d = new Date(t0);
		d.setDate(d.getDate() + n);
		return +d;
	};
	// Monday-first weeks (the Dutch week)
	const weekStart = (t0) => addDays(dayStart(t0), -((new Date(t0).getDay() + 6) % 7));
	// the events on the day starting at d (an event over several days is on each of them)
	const onDay = (events, d) => events.filter((e) => e.start < addDays(d, 1) && (e.allDay ? e.end > d : e.end > d || e.start >= d));
	const head = (title, error, data) => `<div class="mmp-section label">${esc(title)}${error && data ? ` <span class="mmw-stale">· ${t("stale")}</span>` : ""}</div>`;
	const empty = (title, payload) => `${head(title)}<div class="mmw-empty label">${payload.error ? t("Calendar unavailable") : t("Loading…")}</div>`;

	/*
	 * The baby's day plan as appointments, for `days` days from the day starting at day0: the parts
	 * of these kinds, each as long as it lasts in the plan (a night runs into the next morning).
	 */
	function babyEvents (baby, day0, days, kinds) {
		const out = [];
		if (!baby?.schedule?.length || typeof StudioBaby === "undefined") return out;
		for (let n = 0; n < days; n++) {
			const d = addDays(day0, n);
			for (const s of StudioBaby.dayState(baby.schedule, new Date(d))) {
				if (!kinds.includes(s.kind)) continue;
				const at = (min) => new Date(d).setHours(0, min, 0, 0); // by the clock, also on a DST day
				const start = at(s.start);
				const end = s.end > s.start ? at(s.end) : addDays(at(s.end), 1);
				out.push({ title: s.label, start, end, allDay: false, calendar: baby.name || "", baby: s.kind });
			}
		}
		return out;
	}

	/*
	 * Shared shell: keeps the payload, redraws on new data, each minute and on a new size.
	 * draw(payload, now) returns the inner HTML; after() runs once it is in the page.
	 */
	function view (name, cls, { draw, after, isEmpty, baby }) {
		StudioWidgets.register(name, {
			create (ctx) {
				const locale = ctx.locale || "en-GB";
				let payload = ctx.data?.("events") || {};
				let minute = -1;
				let size = "";
				const box = document.createElement("div");
				box.className = cls;
				box.lang = locale.slice(0, 2); // hyphenation of long words in narrow columns
				ctx.el.replaceChildren(box);
				// the calendar's events with the baby's plan added (when this view takes it and there is one)
				const merged = (now) => {
					const extra = baby && payload.data ? baby(ctx.data?.("baby")?.data, now) : [];
					return extra.length ? { ...payload, data: { ...payload.data, events: payload.data.events.concat(extra) } } : payload;
				};
				const redraw = () => {
					const p = merged(Date.now());
					box.innerHTML = draw(p, Date.now(), { locale, ctx });
					after?.(box, p, { locale, ctx });
				};
				box.__redraw = redraw; // for a view with buttons of its own (the soft style's week)
				redraw();
				document.fonts?.ready.then(redraw);
				return {
					onData: (shape, p) => {
						if (shape !== "baby") payload = p || {};
						redraw();
					},
					tick: (now = new Date()) => {
						const s = `${ctx.el.clientWidth}x${ctx.el.clientHeight}`;
						if (now.getMinutes() !== minute || s !== size) {
							minute = now.getMinutes();
							size = s;
							redraw();
						}
					},
					onResize: redraw,
					isEmpty: () => (isEmpty ? isEmpty(merged(Date.now()), Date.now()) : false)
				};
			}
		});
	}

	/* Rows that don't fit are taken off from the end, and "+n more" says how many. */
	function trim (list, rowSel, moreAt) {
		if (!list) return;
		const rows = [...list.querySelectorAll(rowSel)];
		let cut = 0;
		for (let i = rows.length - 1; i >= 0 && list.scrollHeight > list.clientHeight + 1; i--) {
			rows[i].remove();
			cut++;
		}
		if (!cut) return;
		const more = document.createElement("div");
		more.className = "mmw-more label";
		more.textContent = t("+{n} more", { n: cut });
		(moreAt || list).append(more);
		// the "+n" itself takes a line: take one more if it no longer fits
		const left = list.querySelectorAll(rowSel);
		if (list.scrollHeight > list.clientHeight + 1 && left.length) {
			left[left.length - 1].remove();
			more.textContent = t("+{n} more", { n: cut + 1 });
		}
	}

	/* ---------- What's next ---------- */
	const timeOf = (ms, locale) => new Date(ms).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
	function when (e, now, locale) {
		const today = dayStart(now);
		if (e.allDay) {
			if (e.start <= now) return t("Today, all day");
			if (dayStart(e.start) === addDays(today, 1)) return t("Tomorrow, all day");
			return new Date(e.start).toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" });
		}
		if (e.start <= now) return t("Now · until {time}", { time: timeOf(e.end, locale) });
		const mins = Math.round((e.start - now) / 6e4);
		if (mins < 60) return t("In {n} min", { n: Math.max(1, mins) });
		const day = dayStart(e.start);
		if (day === today) return t("Today {time}", { time: timeOf(e.start, locale) });
		if (day === addDays(today, 1)) return t("Tomorrow {time}", { time: timeOf(e.start, locale) });
		return `${new Date(e.start).toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" })} ${timeOf(e.start, locale)}`;
	}
	// still to come or going on now; appointments with a time before all-day ones of the same day
	const upcoming = (events, now) => events
		.filter((e) => (e.allDay ? e.end > dayStart(now) : e.end > now))
		.sort((a, b) => (dayStart(a.start) - dayStart(b.start)) || (a.allDay - b.allDay) || (a.start - b.start));

	view("nextup", "mmw-nextup", {
		draw (p, now, { locale }) {
			const title = t("Next up");
			if (!p.data) return empty(title, p);
			const list = upcoming(p.data.events, now).slice(0, 8);
			if (!list.length) return `${head(title, p.error, p.data)}<div class="mmw-empty label">${t("Nothing planned")}</div>`;
			const [first, ...rest] = list;
			const soon = !first.allDay && first.start > now && first.start - now < 36e5;
			return `${head(title, p.error, p.data)}
				<div class="mmw-nu-main${first.start <= now && !first.allDay ? " is-now" : ""}${soon ? " is-soon" : ""}"${dot(first)}>
					<span class="mmw-nu-when label">${esc(when(first, now, locale))}</span>
					<b class="mmw-nu-title">${esc(first.title)}</b>
					${first.location ? `<span class="mmw-nu-where">${esc(first.location)}</span>` : ""}
				</div>
				<div class="mmw-nu-list">${rest.map((e) => `<div class="mmw-nu-row"${dot(e)}><span class="mmw-nu-at label">${esc(when(e, now, locale))}</span><span class="mmw-nu-what">${esc(e.title)}</span></div>`).join("")}</div>`;
		},
		// "+n more" goes in the heading, so it takes no row of its own
		after: (box) => trim(box.querySelector(".mmw-nu-list"), ".mmw-nu-row", box.querySelector(".mmp-section")),
		// the next feeding and the next sleep (a nap or the night) still to start
		baby: (b, now) => {
			const next = babyEvents(b, dayStart(now), 2, ["feed", "sleep", "night"]).filter((e) => e.start > now).sort((x, y) => x.start - y.start);
			// "Name · Feeding": whose it is, between the parents' appointments
			return [next.find((e) => e.baby === "feed"), next.find((e) => e.baby !== "feed")].filter(Boolean).map((e) => (b.name ? { ...e, title: `${b.name} · ${e.title}` } : e));
		},
		isEmpty: (p, now) => !p.data || !upcoming(p.data.events, now).length
	});

	/* ---------- Month ---------- */
	view("calmonth", "mmw-cal mmw-month", {
		draw (p, now, { locale }) {
			const first = new Date(now);
			first.setDate(1);
			first.setHours(0, 0, 0, 0);
			const title = first.toLocaleDateString(locale, { month: "long", year: "numeric" });
			if (!p.data) return empty(title, p);
			const today = dayStart(now);
			const start = weekStart(+first);
			const next = new Date(first);
			next.setMonth(next.getMonth() + 1);
			const weeks = Math.ceil((+next - start) / DAY / 7 - 1e-9);
			let names = "";
			for (let i = 0; i < 7; i++) names += `<span>${esc(new Date(addDays(start, i)).toLocaleDateString(locale, { weekday: "narrow" }))}</span>`;
			let cells = "";
			for (let i = 0; i < weeks * 7; i++) {
				const d = addDays(start, i);
				const evs = onDay(p.data.events, d);
				const out = new Date(d).getMonth() !== first.getMonth();
				cells += `<div class="mmw-month-day${out ? " is-out" : ""}${d === today ? " is-today" : ""}${d < today ? " is-past" : ""}">
					<span class="mmw-month-n">${new Date(d).getDate()}</span>
					<span class="mmw-month-dots">${evs.slice(0, 4).map((e) => `<i${dot(e)}></i>`).join("")}</span>
					<span class="mmw-month-evs">${evs.slice(0, 3).map((e) => `<span class="mmw-month-ev"${dot(e)}>${esc(e.title)}</span>`).join("")}${evs.length > 3 ? `<span class="mmw-month-ev is-more">+${evs.length - 3}</span>` : ""}</span>
				</div>`;
			}
			return `${head(title, p.error, p.data)}<div class="mmw-month-names label">${names}</div><div class="mmw-month-grid" style="--weeks:${weeks}">${cells}</div>`;
		},
		// titles in a day (big tile): whole ones only, "+n" for the rest; when fewer than two
		// titles fit under the day's number, the whole month shows coloured dots instead
		// (one cramped title per day reads worse than dots)
		after: (box) => {
			box.classList.remove("is-dots");
			const all = [...box.querySelectorAll(".mmw-month-evs")].filter((e) => e.offsetParent);
			const chip = box.querySelector(".mmw-month-evs .mmw-month-ev");
			if (!all.length || !chip) return;
			if (chip.offsetHeight * 2 > all[0].clientHeight + 1) {
				box.classList.add("is-dots");
				return;
			}
			for (const evs of all) {
				const items = [...evs.querySelectorAll(".mmw-month-ev:not(.is-more)")];
				let more = evs.querySelector(".is-more");
				let hidden = Number(more?.textContent.slice(1)) || 0;
				for (let i = items.length - 1; i >= 0 && evs.scrollHeight > evs.clientHeight + 1; i--) {
					if (!more) {
						more = document.createElement("span");
						more.className = "mmw-month-ev is-more";
						evs.append(more);
					}
					items[i].remove();
					more.textContent = `+${++hidden}`;
				}
			}
		}
	});

	/* ---------- Week ---------- */
	/*
	 * The soft style's week has buttons (css/soft.css): three days, the week or the month, and
	 * arrows to move through them. It opens with the view the tile chose (StudioCore.OPTIONS); another
	 * view or week chosen on the screen stays for two minutes.
	 */
	const SOFT_VIEWS = ["3d", "week", "month"];
	function softState (ctx) {
		const opens = ctx.opt?.("calView") || "3d"; // the tile's choice (the phone page)
		if (!ctx.softCal) ctx.softCal = { view: opens, shift: 0, back: 0 };
		return ctx.softCal;
	}
	function softClick (e, box, ctx) {
		const btn = e.target.closest("[data-calview], [data-calgo]");
		if (!btn || ctx.settings().style !== "soft") return;
		const cal = softState(ctx);
		const opens = ctx.opt?.("calView") || "3d";
		if (btn.dataset.calview) {
			cal.view = SOFT_VIEWS.includes(btn.dataset.calview) ? btn.dataset.calview : opens;
			cal.shift = 0;
		} else {
			const go = Number(btn.dataset.calgo);
			cal.shift = go ? Math.max(-12, Math.min(12, cal.shift + go)) : 0;
		}
		// another view or another week: for two minutes, then back to what the tile opens with, today
		clearTimeout(cal.back);
		if (cal.shift || cal.view !== opens) cal.back = setTimeout(() => { cal.shift = 0; cal.view = opens; box.__redraw?.(); }, 120000);
		box.__redraw?.();
	}
	/* The month of the day `first`: six weeks of days, each with its appointments (trimmed to fit in after()). */
	function softMonth (events, first, today, locale) {
		const start = weekStart(first);
		const month = new Date(first).getMonth();
		let names = "";
		for (let i = 0; i < 7; i++) names += `<span>${esc(new Date(addDays(start, i)).toLocaleDateString(locale, { weekday: "short" }))}</span>`;
		let cells = "";
		for (let i = 0; i < 42; i++) {
			const d = addDays(start, i);
			const evs = onDay(events, d).sort((a, b) => (b.allDay - a.allDay) || (a.start - b.start));
			cells += `<div class="mmw-mo-c${new Date(d).getMonth() !== month ? " is-out" : ""}${d === today ? " is-today" : ""}"><u><span>${new Date(d).getDate()}</span></u>${evs.map((e) => `<span class="mmw-mo-e"${dot(e)}>${esc(e.title)}</span>`).join("")}</div>`;
		}
		return `<div class="mmw-mo"><div class="mmw-mo-names">${names}</div><div class="mmw-mo-grid">${cells}</div></div>`;
	}

	/*
	 * A week the way calendar apps draw it: Monday to Sunday side by side, the hours down the
	 * side, each appointment placed at its time and as tall as it lasts (side by side where
	 * they overlap), all-day ones in a row on top, a line at now in today's column. The hours
	 * shown run from the week's first appointment to its last (at least 8 to 23, so the evening fits).
	 */
	view("calweek", "mmw-cal mmw-week", {
		draw (p, now, { locale, ctx }) {
			// the soft style (its design): yesterday, today and tomorrow, wide enough to read, in a panel
			// that names the next appointment first (css/soft.css)
			const soft = ctx.settings().style === "soft";
			const today = dayStart(now);
			// soft: three days, the week or the month (its buttons, kept on this screen), moved back and forth
			// with the arrows; what is shown slides back to today after two minutes (softClick)
			const cal = soft ? softState(ctx) : { view: "week", shift: 0 };
			const short = (d) => new Date(d).toLocaleDateString(locale, { day: "numeric", month: "short" });
			let start = weekStart(now);
			let title = `${t("This week")} · ${t("WK")} ${StudioCore.isoWeek(new Date(now))}`;
			let chip = "";
			if (soft && cal.view === "3d") {
				start = addDays(today, cal.shift - 1);
				title = cal.shift ? `${short(start)} – ${short(addDays(start, 2))}` : t("Yesterday, today, tomorrow");
				chip = `${t("WK")} ${StudioCore.isoWeek(new Date(addDays(start, 1)))}`;
			} else if (soft && cal.view === "week") {
				start = addDays(weekStart(now), cal.shift * 7);
				title = cal.shift ? `${short(start)} – ${short(addDays(start, 6))}` : t("This week");
				chip = `${t("WK")} ${StudioCore.isoWeek(new Date(start))}`;
			} else if (soft) {
				const m = new Date(today);
				m.setDate(1);
				m.setMonth(m.getMonth() + cal.shift);
				start = +m;
				title = m.toLocaleDateString(locale, { month: "long", year: "numeric" });
				title = title.charAt(0).toUpperCase() + title.slice(1);
				chip = m.toLocaleDateString(locale, { month: "short" }).replace(".", "").toUpperCase();
			}
			if (!p.data) return empty(soft ? title : t("This week"), p);
			const days = Array.from({ length: soft && cal.view !== "week" ? 3 : 7 }, (_, i) => addDays(start, i));
			const per = days.map((d) => onDay(p.data.events, d));
			const timed = per.map((evs, i) => evs.filter((e) => !e.allDay).map((e) => ({
				e,
				a: Math.max(0, (e.start - days[i]) / 36e5),
				b: Math.min(24, (e.end - days[i]) / 36e5)
			})));
			let from = 8;
			let to = 23;
			for (const col of timed) for (const x of col) {
				if (x.e.baby) continue; // the baby's plan fits in the hours the appointments set
				from = Math.min(from, Math.floor(x.a));
				to = Math.max(to, Math.ceil(x.b));
			}
			// soft: a few hours by the clock (five, or the tile's choice), this hour in the middle (at 17:20: 15 to 20), so what is on
			// now and next is big enough to read; appointments outside those hours are not drawn
			const window = soft ? ctx.opt?.("calHours") ?? 5 : 24; // the tile's choice; 24: the whole day, as above
			if (soft && window < 24) {
				from = Math.max(0, Math.min(24 - window, new Date(now).getHours() - Math.floor(window / 2)));
				to = from + window;
			}
			const span = Math.max(1, to - from);
			const pct = (h) => `${(((h - from) / span) * 100).toFixed(3)}%`;
			const style = (e) => (colour(e) ? `;--ev:${colour(e)}` : "");

			// today's column twice as wide: it carries the most (the baby's plan beside the appointments)
			const cols7 = days.length === 3 ? ` style="--wk-cols:repeat(3, minmax(0, 1fr))"` : soft ? ` style="--wk-cols:repeat(7, minmax(0, 1fr))"` : days.includes(today) ? ` style="--wk-cols:${days.map((d) => (d === today ? "minmax(0, 2fr)" : "minmax(0, 1fr)")).join(" ")}"` : "";
			const heads = days.map((d) => `<div class="mmw-wk-head${d === today ? " is-today" : ""}${d < today ? " is-past" : ""}"><span class="label">${esc(new Date(d).toLocaleDateString(locale, { weekday: days.length === 3 ? "long" : "short" }))}</span><b>${new Date(d).getDate()}</b></div>`).join("");
			const allDay = per.some((evs) => evs.some((e) => e.allDay))
				? `<div class="mmw-wk-allday">${per.map((evs, i) => `<div class="${days[i] < today ? "is-past" : ""}">${evs.filter((e) => e.allDay).map((e) => `<span class="mmw-wk-chip"${dot(e)}>${esc(e.title)}</span>`).join("")}</div>`).join("")}</div>`
				: "";
			let hours = "";
			for (let h = from; h <= to; h += span > 12 ? 2 : 1) hours += `<div class="mmw-wk-hour" style="top:${pct(h)}"><span class="label">${String(h).padStart(2, "0")}</span></div>`;
			const cols = timed.map((col, i) => {
				// side by side where appointments overlap
				const lanes = [];
				const placed = col.map((x) => ({ ...x, a: Math.max(from, x.a), b: Math.min(to, x.b) })).filter((x) => x.b > x.a).sort((x, y) => x.a - y.a).map((x) => {
					let lane = lanes.findIndex((end) => end <= x.a);
					if (lane === -1) { lane = lanes.length; lanes.push(0); }
					lanes[lane] = x.b;
					return { ...x, lane };
				});
				const w = 100 / Math.max(1, lanes.length);
				// soft: one that overlaps another runs on to the column's edge, over the earlier one, so its
				// title has room (side by side in halves, a week's narrow days leave a letter each)
				const blocks = placed.map(({ e, a, b, lane }) => `<div class="mmw-wk-ev${e.baby ? " is-baby" : ""}${e.end <= now ? " is-done" : ""}${e.start <= now && e.end > now ? " is-now" : ""}${soft && lane ? " is-over" : ""}" style="top:${pct(a)};height:max(calc(1.2em + 6px), calc(${(((b - a) / span) * 100).toFixed(3)}% - 2px));left:calc(${lane * (soft ? Math.min(w, 28) : w)}% + 2px);width:calc(${soft ? 100 - lane * Math.min(w, 28) : w}% - 4px)${soft && lane ? `;z-index:${lane + 1}` : ""}${style(e)}"><b>${esc(e.title)}</b><span class="label">${esc(timeOf(e.start, locale))}</span></div>`).join("");
				const nowH = (now - days[i]) / 36e5;
				const line = days[i] === today && nowH >= from && nowH <= to ? `<div class="mmw-wk-now" style="top:${pct(nowH)}"></div>` : "";
				return `<div class="mmw-wk-col${days[i] === today ? " is-today" : ""}${days[i] < today ? " is-past" : ""}">${blocks}${line}</div>`;
			}).join("");
			// the soft style's panel: the next appointment (the parents', not the baby's plan), and whose calendars these are
			const mine = p.data.events.filter((e) => !e.baby);
			const seen = new Map();
			for (const e of mine) if (e.calendar && !seen.has(e.calendar)) seen.set(e.calendar, e);
			// one line per calendar (a household: each one's next appointment), the soonest first; without
			// calendar names, the next appointment of all
			const upcoming = mine.filter((e) => e.start > now).sort((x, y) => x.start - y.start);
			const whose = seen.size ? [...seen].map(([name, any]) => ({ name, any, next: upcoming.find((e) => e.calendar === name) })) : [{ name: "", any: upcoming[0], next: upcoming[0] }];
			whose.sort((x, y) => (x.next ? x.next.start : Infinity) - (y.next ? y.next.start : Infinity));
			const lines = ctx.opt?.("calNexts") ?? 3; // the tile's choice; 0: no panel
			const nexts = whose.slice(0, lines).map(({ name, any, next }) => `
				<li${any ? dot(any) : ""}>
					<span class="mmw-wk-nx-what"><b>${esc(next ? next.title : t("Nothing planned"))}</b><span><i></i>${esc(name)}</span></span>
					<em>${next ? esc(when(next, now, locale)) : ""}</em>
				</li>`).join("");
			const panel = !lines ? "" : `
				<div class="mmw-wk-panel">
					<div class="mmw-wk-ph"><span class="mmw-wk-ring"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" aria-hidden="true"><rect x="2.4" y="3.4" width="11.2" height="10.2" rx="2"/><path d="M2.4 6.4h11.2M5.6 2.2v2.2M10.4 2.2v2.2"/></svg></span><b>${t("Up next on the calendar")}</b></div>
					<ul class="mmw-wk-nexts">${nexts}</ul>
				</div>`;
			const legend = ctx.opt?.("calLegend") === false ? "" : `<div class="mmw-wk-legend">${[...seen].map(([name, e]) => `<span${dot(e)}><i></i>${esc(name)}</span>`).join("")}</div>`;
			if (soft) {
				const seg = (v, text) => `<button type="button" data-calview="${v}"${cal.view === v ? " class=\"is-on\"" : ""}>${text}</button>`;
				const top = `
					<div class="mmw-wk-top"><b>${esc(title)}</b><em>${esc(chip)}</em></div>
					<div class="mmw-wk-nav">
						<button type="button" data-calgo="-1" aria-label="${t("Earlier")}">‹</button>
						<button type="button" data-calgo="0">${t("Today")}</button>
						<button type="button" data-calgo="1" aria-label="${t("Later")}">›</button>
						<span class="mmw-wk-seg">${seg("3d", t("3 days"))}${seg("week", t("Week"))}${seg("month", t("Month"))}</span>
					</div>`;
				const body = cal.view === "month"
					? softMonth(mine, start, today, locale)
					: `<div class="mmw-wk-grid"${cols7}>
						<div class="mmw-wk-heads"><i></i>${heads}</div>
						${allDay ? `<div class="mmw-wk-allrow"><i></i>${allDay}</div>` : ""}
						<div class="mmw-wk-body"><div class="mmw-wk-hours">${hours}</div><div class="mmw-wk-cols">${cols}</div></div>
					</div>`;
				return `${panel}<div class="mmw-wk-card">${top}${body}${legend}</div>`;
			}
			return `${panel}
				<div class="mmw-wk-card">
					${head(title, p.error, p.data)}
					<div class="mmw-wk-grid"${cols7}>
						<div class="mmw-wk-heads"><i></i>${heads}</div>
						${allDay ? `<div class="mmw-wk-allrow"><i></i>${allDay}</div>` : ""}
						<div class="mmw-wk-body"><div class="mmw-wk-hours">${hours}</div><div class="mmw-wk-cols">${cols}</div></div>
					</div>
					${legend}
				</div>`;
		},
		// every block is at least one line high (its title); its time only when there is room
		after: (box, p, { ctx }) => {
			box.onclick = (e) => softClick(e, box, ctx);
			// the month: as many appointments in a day as fit, the rest counted
			// each title whole where it can be: a little smaller first, then on two lines
			for (const chip of box.querySelectorAll(".mmw-mo-e")) {
				const cut = () => chip.scrollWidth > chip.clientWidth;
				const full = parseFloat(getComputedStyle(chip).fontSize);
				for (let size = full; size >= full * 0.87 && cut(); size -= 0.5) chip.style.fontSize = `${size}px`;
				if (cut()) chip.classList.add("is-wrap");
			}
			for (const cell of box.querySelectorAll(".mmw-mo-c")) {
				const chips = [...cell.querySelectorAll(".mmw-mo-e")];
				let n = chips.length;
				const all = n;
				const over = () => cell.scrollHeight > cell.clientHeight + 1;
				while (n > 0 && over()) chips[--n].remove();
				// how many are left out: beside the day's number, so it costs no line of its own
				if (n < all) cell.querySelector("u").insertAdjacentHTML("beforeend", `<i>+${all - n}</i>`);
			}
			// soft: an all-day appointment is read whole: smaller first, then on two lines (a week's days are narrow)
			if (ctx.settings().style === "soft") {
				for (const chip of box.querySelectorAll(".mmw-wk-chip")) {
					const cut = () => chip.scrollWidth > chip.clientWidth;
					for (let size = 13; size >= 11 && cut(); size -= 0.5) chip.style.fontSize = `${size}px`;
					if (cut()) chip.classList.add("is-wrap");
				}
			}
			for (const ev of box.querySelectorAll(".mmw-wk-ev")) {
				const b = ev.querySelector("b");
				// a week's days: less padding, and the title smaller until it fits on its line whole
				// (cut only when even the smallest does not)
				if (ev.classList.toggle("is-narrow", ev.clientWidth < 130)) {
					for (let size = 13; size >= 10 && (size === 13 || b.scrollWidth > b.clientWidth); size -= 0.5) b.style.fontSize = `${size}px`;
				}
				const time = ev.querySelector(".label");
				const cs = getComputedStyle(ev);
				if (ev.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) >= b.offsetHeight + time.offsetHeight) continue;
				// soft: the time stays, beside the title (css/soft.css), where the block is wide enough for both;
				// elsewhere the title alone
				if (ctx.settings().style === "soft" && ev.clientWidth >= 130) ev.classList.add("is-short");
				else time.remove();
			}
		},
		// today's feedings and naps, in today's column (every day's would bury the appointments)
		baby: (b, now) => babyEvents(b, dayStart(now), 1, ["feed", "sleep"])
	});

	/* ---------- Day ---------- */
	view("calday", "mmw-cal mmw-dayview", {
		draw (p, now, { locale, ctx }) {
			const title = new Date(now).toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" });
			if (!p.data) return empty(title, p);
			const today = dayStart(now);
			const evs = onDay(p.data.events, today);
			const allDay = evs.filter((e) => e.allDay);
			const timed = evs.filter((e) => !e.allDay).sort((a, b) => a.start - b.start);
			// the hours shown: as many as the tile has room for (about 48 px an hour),
			// starting an hour before now, so what's coming is always in view
			const hourOf = (ms) => (ms - today) / 36e5;
			const room = Math.max(4, Math.min(18, Math.round((ctx.el.clientHeight || 400) / 48)));
			const from = Math.max(0, Math.min(24 - room, Math.floor(hourOf(now)) - 1));
			const to = from + room;
			const span = to - from;
			const pct = (h) => `${((h - from) / span) * 100}%`;
			// side by side where appointments overlap
			const lanes = [];
			const placed = timed.filter((e) => hourOf(e.end) > from && hourOf(e.start) < to).map((e) => {
				let lane = lanes.findIndex((end) => end <= e.start);
				if (lane === -1) { lane = lanes.length; lanes.push(0); }
				lanes[lane] = e.end;
				return { e, lane };
			});
			const width = 100 / Math.max(1, lanes.length);
			let hours = "";
			for (let h = from; h <= to; h++) hours += `<div class="mmw-dv-hour" style="top:${pct(h)}"><span class="label">${String(h).padStart(2, "0")}</span></div>`;
			const blocks = placed.map(({ e, lane }) => {
				const a = Math.max(from, hourOf(e.start));
				const b = Math.min(to, hourOf(e.end));
				return `<div class="mmw-dv-ev${e.baby ? " is-baby" : ""}${e.end <= now ? " is-done" : ""}${e.start <= now && e.end > now ? " is-now" : ""}" style="top:${pct(a)};height:max(1.4em, calc(${((b - a) / span) * 100}% - 3px));left:${lane * width}%;width:calc(${width}% - 4px)${colour(e) ? `;--ev:${colour(e)}` : ""}"><b>${esc(e.title)}</b><span class="label">${esc(timeOf(e.start, locale))}–${esc(timeOf(e.end, locale))}</span></div>`;
			}).join("");
			const nowH = hourOf(now);
			const line = nowH >= from && nowH <= to ? `<div class="mmw-dv-now" style="top:${pct(nowH)}"></div>` : "";
			return `${head(title, p.error, p.data)}
				${allDay.length ? `<div class="mmw-dv-allday">${allDay.map((e) => `<span class="mmw-dv-chip"${dot(e)}>${esc(e.title)}</span>`).join("")}</div>` : ""}
				<div class="mmw-dv-body"><div class="mmw-dv-hours">${hours}</div><div class="mmw-dv-lane">${blocks}${line}</div></div>
				${!evs.length ? `<div class="mmw-dv-free label">${t("Nothing planned today")}</div>` : ""}`;
		},
		// today's feedings, naps and night (last night's too, into this morning)
		baby: (b, now) => babyEvents(b, addDays(dayStart(now), -1), 2, ["feed", "sleep", "night"])
	});
}());
