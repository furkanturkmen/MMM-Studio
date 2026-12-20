/*
 * Shared by the baby widgets (data from MMM-BabyMirror): icons for the parts of
 * the day plan, and working out where the day is in that plan.
 */
(function (root) {
	"use strict";
	const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
	const ICONS = {
		sleep: svg("<path d=\"M3 18V7\"/><path d=\"M3 14h18v4\"/><path d=\"M21 14v-2a3 3 0 0 0-3-3h-7v5\"/><circle cx=\"7\" cy=\"11\" r=\"1.6\"/>"),
		awake: svg("<circle cx=\"12\" cy=\"12\" r=\"4\"/><path d=\"M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4\"/>"),
		feed: svg("<path d=\"M10 2h4M12 2v3\"/><path d=\"M9 5h6l-.5 3c1.5 1 2.5 2.5 2.5 4.5V20a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-7.5C7 10.5 8 9 9.5 8z\"/><path d=\"M7 14h10\"/>"),
		bath: svg("<path d=\"M3 12h18v3a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5z\"/><path d=\"M6 12V5a2 2 0 0 1 3.5-1.3\"/><path d=\"M7 20l-1 2M17 20l1 2\"/>"),
		night: svg("<path d=\"M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z\"/>"),
		other: svg("<circle cx=\"12\" cy=\"12\" r=\"3\"/>")
	};

	const minutes = (t) => {
		const [h, m] = String(t || "0:0").split(":").map(Number);
		return h * 60 + m;
	};

	/*
	 * The day plan with each part's state at `now`: done, now or later. A part runs
	 * until its own end, else until the next part starts (the last one: midnight).
	 */
	function dayState (schedule, now) {
		const at = now.getHours() * 60 + now.getMinutes();
		return (schedule || []).map((s, i, all) => {
			const start = minutes(s.from);
			const end = s.to ? minutes(s.to) : (all[i + 1] ? minutes(all[i + 1].from) : 24 * 60);
			// a part past midnight (19:00 – 07:00) is on from its start, and again until its end in the morning
			const wraps = end <= start;
			const on = wraps ? at >= start || at < end : at >= start && at < end;
			const state = on ? "now" : !wraps && at >= end ? "done" : "later";
			return { ...s, start, end, state };
		});
	}

	/* The next start of a part of one of these kinds, from now on (today, or tomorrow's first). */
	function nextOf (schedule, kinds, now) {
		const at = now.getHours() * 60 + now.getMinutes();
		const list = (schedule || []).filter((s) => kinds.includes(s.kind));
		if (!list.length) return null;
		const today = list.find((s) => minutes(s.from) > at);
		const item = today || list[0];
		const inMin = (today ? 0 : 24 * 60) + minutes(item.from) - at;
		return { ...item, inMin };
	}

	/* The last one of these kinds that started (today, else yesterday's last), and how long ago in minutes. */
	function lastOf (schedule, kinds, now) {
		const at = now.getHours() * 60 + now.getMinutes();
		const list = (schedule || []).filter((s) => kinds.includes(s.kind));
		if (!list.length) return null;
		const today = list.filter((s) => minutes(s.from) <= at).pop();
		const item = today || list[list.length - 1];
		const agoMin = (today ? 0 : 24 * 60) + at - minutes(item.from);
		return { ...item, agoMin };
	}

	/* "1 h 23 min" */
	function spanText (min) {
		const t = (s, v) => root.StudioI18n.t(s, v);
		const h = Math.floor(min / 60);
		const m = min % 60;
		return [h ? t("{n} h", { n: h }) : "", m || !h ? t("{n} min", { n: m }) : ""].filter(Boolean).join(" ");
	}

	/* "in 1 h 23 min" */
	function inText (min) {
		const t = (s, v) => root.StudioI18n.t(s, v);
		if (min < 1) return t("now");
		const h = Math.floor(min / 60);
		const m = min % 60;
		const parts = [h ? t("{n} h", { n: h }) : "", m || !h ? t("{n} min", { n: m }) : ""].filter(Boolean);
		return t("in {time}", { time: parts.join(" ") });
	}

	/* "in 1 h 23 min" today; "tomorrow" for a start after midnight (nextOf's inMin past the day's end) */
	function whenText (x, now) {
		const t = (s, v) => root.StudioI18n.t(s, v);
		const at = now.getHours() * 60 + now.getMinutes();
		return at + x.inMin >= 24 * 60 ? t("tomorrow") : inText(x.inMin);
	}

	const esc = (x) => String(x ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]));

	root.StudioBaby = { ICONS, minutes, dayState, nextOf, lastOf, spanText, inText, whenText, esc };
})(typeof self !== "undefined" ? self : this);
