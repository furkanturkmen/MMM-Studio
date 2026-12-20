/* global StudioBaby */
/*
 * The baby widgets beyond the stats and the photos, all from MMM-BabyMirror's
 * "baby" data (filled in on its phone page):
 *   babygrowth      Growth: the latest weight, length and head, with the change since the measurement before
 *   babymilestones  Development: the milestones, newest first
 *   babyschedule    Day plan: done ticked, now marked, the rest to come
 *   babynext        Next: the next feeding and the next sleep, counting down
 *   babytips        Tips for this week of age
 */
(function () {
	"use strict";
	const { ICONS, dayState, nextOf, lastOf, whenText, esc } = StudioBaby;
	const fitWhole = StudioFit.whole;
	const t = (s, v) => StudioI18n.t(s, v);
	const caption = (ctx, text) => `${ctx.number ? `${ctx.number} — ` : ""}${text}`;

	/* A widget: a caption, a body drawn from the data, redrawn on new data (and every minute when it asks). */
	function widget (name, title, draw, { everyMinute = false, empty, fit, short } = {}) {
		StudioWidgets.register(name, {
			create (ctx) {
				ctx.el.innerHTML = `<div class="mmw-bb mmw-${name}"><div class="cap label" data-cap></div><div class="mmw-bb-body" data-body></div></div>`;
				const cap = ctx.el.querySelector("[data-cap]");
				const body = ctx.el.querySelector("[data-body]");
				let minute = -1;
				const show = () => {
					const data = ctx.data("baby")?.data;
					cap.textContent = caption(ctx, typeof title === "function" ? title(data) : t(title));
					if (short) cap.dataset.short = t(short);
					body.innerHTML = data ? draw(data, new Date(), ctx) : `<p class="mmw-bb-none label">${t("Waiting for MMM-BabyMirror")}</p>`;
					body.classList.remove("is-tight");
					// whole items only; the tile may not have its size yet on the first draw (the next tick fits again)
					if (data && fit) fit(body);
				};
				let size = "";
				let fitAt = 0; // a list that cannot get shorter is not redrawn every second
				show();
				// a web font that arrives after the first draw changes every row's height: fit again
				// (the tick only fits again when rows overflow, not when there is room for more)
				if (fit) document.fonts?.ready.then(show);
				return {
					onData: show,
					isEmpty: () => (empty ? empty(ctx.data("baby")?.data) : false),
					tick (now) {
						// a new size (layout, page), or rows grown taller (a web font arriving late): fit again
						const s = `${body.clientWidth}x${body.clientHeight}`;
						if (fit && (s !== size || (body.scrollHeight > body.clientHeight + 1 && now - fitAt > 3000))) {
							size = s;
							fitAt = +now;
							show();
						}
						if (!everyMinute || now.getMinutes() === minute) return;
						minute = now.getMinutes();
						show();
					}
				};
			}
		});
	}

	const none = (text) => `<p class="mmw-bb-none label">${t(text)}</p>`;

	widget("babygrowth", "Growth", (d) => {
		const g = d.growth || {};
		const row = (label, m, unit, key) => (m ? `
			<div class="mmw-gr-row is-${key}">
				<span class="label">${label}</span>
				<span class="mmw-gr-val"><b class="head">${esc(m.value)}</b><em>${unit}</em></span>
				<span class="mmw-gr-delta">${m.delta ? `${esc(m.delta)} ${unit}` : ""}</span>
			</div>` : "");
		const rows = row(t("baby|Weight"), g.weight, "kg", "weight") + row(t("baby|Length"), g.length, "cm", "length") + row(t("baby|Head"), g.head, "cm", "head");
		return rows ? `<div class="mmw-gr">${rows}</div><p class="mmw-bb-foot label">${esc(g.last?.at || "")}</p>` : none("Add a measurement on the phone page");
	}, {
		empty: (d) => !d?.growth?.count,
		// the date of the measurement goes first, then the last measures (weight stays)
		fit: (body) => {
			if (body.scrollHeight > body.clientHeight + 1) body.querySelector(".mmw-bb-foot")?.classList.add("is-cut");
			fitWhole(body, body.querySelector(".mmw-gr"), { after: null });
		}
	});

	widget("babymilestones", "Development", (d) => {
		const list = (d.milestones || []).slice().reverse();
		if (!list.length) return none("Add milestones on the phone page");
		return `<ul class="mmw-ms">${list.map((m) => `
			<li><span class="mmw-ms-text">${esc(m.text)}</span><span class="label">${esc(m.at)} · ${esc(m.when)}</span></li>`).join("")}</ul>`;
	}, { empty: (d) => !(d?.milestones || []).length, fit: (body) => fitWhole(body, body.querySelector(".mmw-ms")) });

	// the soft style's day plan follows its design to the letter: these line icons, and the black row
	// is the part that comes next ("in 45 min"), everything already started counting as done
	const softIcon = (d) => `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
	const SOFT_ICONS = {
		awake: softIcon("<circle cx=\"10\" cy=\"10\" r=\"3.6\"/><path d=\"M10 1.8v2.1M10 16.1v2.1M1.8 10h2.1M16.1 10h2.1M4.2 4.2l1.5 1.5M14.3 14.3l1.5 1.5M15.8 4.2l-1.5 1.5M5.7 14.3l-1.5 1.5\"/>"),
		sleep: softIcon("<path d=\"M2.4 14.6V6.6M2.4 10.4h15.2v4.2M17.6 14.6v-2.4\"/><circle cx=\"6.6\" cy=\"7.9\" r=\"1.7\" stroke-width=\"1.6\"/>"),
		bath: softIcon("<path d=\"M2.6 10.8h14.8v2a3.6 3.6 0 0 1-3.6 3.6H6.2a3.6 3.6 0 0 1-3.6-3.6z\"/><path d=\"M5.6 10.8V5a1.9 1.9 0 0 1 3.5-.9\"/>"),
		feed: softIcon("<path d=\"M8 2h4M8.8 2v2L7 6.4v10.3a1.5 1.5 0 0 0 1.5 1.5h3a1.5 1.5 0 0 0 1.5-1.5V6.4L11.2 4V2\" stroke-width=\"1.6\"/><path d=\"M7 9.6h6M7 12.6h6\" stroke-width=\"1.4\"/>"),
		night: softIcon("<path d=\"M16.4 12.2A7 7 0 0 1 7.8 3.6a7 7 0 1 0 8.6 8.6z\"/>"),
		other: softIcon("<circle cx=\"10\" cy=\"10\" r=\"2.6\"/>")
	};

	widget("babyschedule", (d) => (d?.name ? t("{name} · Day plan", { name: d.name }) : t("Day plan")), (d, now, ctx) => {
		let parts = dayState(d.schedule, now);
		if (!parts.length) return none("Fill in the day plan on the phone page");
		const soft = ctx?.settings?.().style === "soft";
		const icons = soft ? SOFT_ICONS : ICONS;
		let until = 0;
		// the tile's choices (StudioCore.OPTIONS): the black row on what comes next (the design) or on what is going on
		const lastsShown = ctx?.opt?.("planLasts") !== false;
		if (soft && ctx?.opt?.("planMark") !== "now") {
			const at = now.getHours() * 60 + now.getMinutes();
			let cur = parts.findIndex((s) => s.start > at);
			// nothing more to come today: the last part is the one going on ("Now", not "in 23 hours")
			if (cur < 0) cur = parts.length - 1;
			until = parts[cur].start > at ? parts[cur].start - at : 0;
			parts = parts.map((s, i) => ({ ...s, state: i === cur ? "now" : s.start <= at ? "done" : "later" }));
		}
		const span = (min) => (min >= 60 ? t("{h} h and {m} min", { h: Math.floor(min / 60), m: String(min % 60).padStart(2, "0") }) : t("{n} min", { n: min }));
		const hhmm = (s) => (s.to ? `${s.from} ${soft ? "-" : "–"} ${s.to}` : s.from);
		const full = d?.name ? t("{name} · Day plan", { name: d.name }) : t("Day plan");
		// how long a part with an end lasts ("90 min"); the soft style shows it at the end of the row
		const lasts = (s) => (s.to ? t("{n} min", { n: (s.end > s.start ? s.end : s.end + 24 * 60) - s.start }) : "");
		return `<p class="mmw-sch-title"><span class="mmw-sch-titleicon">${icons.sleep}</span>${esc(full)}</p>
			<p class="mmw-sch-all"><b>${t("Whole day")}</b><i></i><span>${StudioI18n.tn("{n} moment", "{n} moments", parts.length)}</span></p>
			<ol class="mmw-sch">${parts.map((s) => `
			<li class="is-${s.state}" data-kind="${esc(s.kind)}">
				<i class="mmw-sch-dot" aria-hidden="true"></i>
				<span class="mmw-sch-time">${hhmm(s)}</span>
				<span class="mmw-sch-icon">${icons[s.kind] || icons.other}</span>
				<span class="mmw-sch-label">${esc(s.label)}</span>
				${s.state === "now" ? `<span class="mmw-sch-now label">${soft && until ? t("in {time}", { time: span(until) }) : t("Now")}</span>` : `<span class="mmw-sch-dur">${lastsShown ? lasts(s) : ""}</span>`}
			</li>`).join("")}</ol>`;
	}, {
		everyMinute: true,
		empty: (d) => !(d?.schedule || []).length,
		short: "Day plan",
		// around "now": the oldest parts go first, then the last ones
		fit: (body) => {
			const list = body.querySelector(".mmw-sch");
			const rows = list ? [...list.children] : [];
			let keepFrom = rows.findIndex((li) => li.classList.contains("is-now"));
			if (keepFrom < 0) keepFrom = rows.findIndex((li) => li.classList.contains("is-later"));
			if (keepFrom < 0) keepFrom = rows.length - 1;
			fitWhole(body, list, { keepFrom, before: "+{n} earlier", after: "+{n} later" });
		}
	});

	// the soft style's cards: a bottle and a moon drawn in line, low in the corner (css/soft.css)
	const DECO = {
		feed: "<svg class=\"mmw-nx-deco\" viewBox=\"0 0 120 232\" fill=\"none\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M48 38C48 16 50 7 60 7s12 9 12 31\" stroke-width=\"5.5\"/><rect x=\"39\" y=\"38\" width=\"42\" height=\"17\" rx=\"6\" stroke-width=\"5.5\"/><path d=\"M44 55h32a8 8 0 0 1 8 8v142a20 20 0 0 1-20 20H56a20 20 0 0 1-20-20V63a8 8 0 0 1 8-8z\" stroke-width=\"5.5\"/><path d=\"M50 92h18M50 122h18M50 152h18\" stroke-width=\"4.5\"/></svg>",
		sleep: "<svg class=\"mmw-nx-deco\" viewBox=\"0 0 200 200\" fill=\"none\" aria-hidden=\"true\"><path d=\"M175 106.6A75 75 0 1 1 93.4 25 58.3 58.3 0 0 0 175 106.6z\" stroke=\"currentColor\" stroke-width=\"7\" stroke-linejoin=\"round\"/><path d=\"M170 24l4.4 11.6L186 40l-11.6 4.4L170 56l-4.4-11.6L154 40l11.6-4.4z\" fill=\"currentColor\"/><path d=\"M143 66l2.8 7.4 7.4 2.8-7.4 2.8-2.8 7.4-2.8-7.4-7.4-2.8 7.4-2.8z\" fill=\"currentColor\"/></svg>"
	};

	widget("babynext", "Next moments", (d, now, ctx) => {
		// the next feeding and the next sleep (by the clock); in the glass style two coloured boxes
		const items = [
			["feed", t("Next feeding"), nextOf(d.schedule, ["feed"], now), lastOf(d.schedule, ["feed"], now), t("Last feeding")],
			["sleep", t("Next sleep"), nextOf(d.schedule, ["sleep", "night"], now), lastOf(d.schedule, ["sleep", "night"], now), t("Last sleep")]
		].filter(([, , x]) => x);
		// the soft style also shows when the last one was and how far it is to the next (css/soft.css)
		const gone = (x, last) => (last ? Math.round((100 * last.agoMin) / Math.max(1, last.agoMin + x.inMin)) : 0);
		const clock = (min) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;
		const span = (min) => (min >= 60 ? t("{h} h and {m} min", { h: Math.floor(min / 60), m: min % 60 }) : t("{n} min", { n: min }));
		if (!items.length) return none("Add feedings and sleeps to the day plan");
		// what is on now, since when: "Night · since 18:30"
		const cur = dayState(d.schedule, now).find((s) => s.state === "now");
		const head = cur ? `<p class="mmw-nx-now"><span class="mmw-nx-now-icon">${ICONS[cur.kind] || ICONS.other}</span><b>${esc(cur.label)}</b><span class="label">${t("since {time}", { time: esc(cur.from) })}</span></p>` : "";
		return `${head}<ul class="mmw-nx">${items.map(([key, what, x, last, lastWhat]) => `
			<li class="is-${key}">
				${ctx?.opt?.("nextDeco") === false ? "" : DECO[key]}
				<span class="mmw-nx-icon">${ICONS[x.kind] || ICONS.other}</span>
				<span class="mmw-nx-text">
					<span class="mmw-nx-what">${esc(what)}</span>
					<b class="mmw-nx-time">${esc(x.from)}<span class="mmw-nx-unit"> ${t("o'clock")}</span></b>
					<span class="mmw-nx-in label">${whenText(x, now)}</span>
					${last ? `<span class="mmw-nx-last">${esc(lastWhat)}<br>${t("{time} h ago", { time: clock(last.agoMin) })}</span>` : ""}
					<span class="mmw-nx-track"><i style="width:${gone(x, last)}%"></i></span>
					<span class="mmw-nx-row"><span>${t("In")}</span><b>${span(x.inMin)}</b></span>
				</span>
			</li>`).join("")}</ul>`;
	}, {
		everyMinute: true,
		empty: (d) => !(d?.schedule || []).some((s) => ["feed", "sleep", "night"].includes(s.kind)),
		// too small: first without the icons in the boxes, then without the "now" line, then one box
		fit: (body) => {
			const over = () => body.clientHeight && body.scrollHeight > body.clientHeight + 1;
			if (over()) body.classList.add("is-tight");
			if (over()) body.querySelector(".mmw-nx-now")?.classList.add("is-cut");
			fitWhole(body, body.querySelector(".mmw-nx"), { after: null });
		}
	});

	widget("babytips", (d) => (d?.tips ? t("Tips · week {n}", { n: d.tips.week }) : t("Tips")), (d) => {
		if (!d.tips) return none("Add tips on the phone page");
		return `<ul class="mmw-tips">${d.tips.items.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`;
	}, { empty: (d) => !d?.tips, fit: (body) => fitWhole(body, body.querySelector(".mmw-tips")) });
})();
