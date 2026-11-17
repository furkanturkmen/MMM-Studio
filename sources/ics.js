/*
 * A calendar link (iCal / .ics: Google, iCloud, Outlook, holidays) → events,
 * with repeating events expanded. The link is usually secret (it holds a
 * private token), so it is a secret field: kept on the server only.
 */
const ical = require("node-ical");
const { get } = require("./http");

module.exports = {
	label: "Calendar link (iCal)",
	desc: "Any calendar with an iCal (.ics) address: Google, iCloud, Outlook, holidays",
	shape: "events",
	interval: 10 * 60,
	fields: {
		url: { label: "Calendar address", type: "secret", required: true, hint: "In Google Calendar: settings → your calendar → Secret address in iCal format" },
		name: { label: "Calendar name", type: "text", hint: "Shown next to its events, e.g. Work" },
		days: { label: "Days ahead", type: "number", default: 30, min: 1, max: 365 }
	},

	async fetch ({ url, name, days }) {
		// webcal:// is https:// in disguise
		const text = await get(url.replace(/^webcal:/i, "https:"), { as: "text", timeout: 20000 });
		const data = ical.sync.parseICS(text);
		const from = new Date();
		from.setHours(0, 0, 0, 0);
		const to = new Date(+from + days * 864e5);
		const events = [];
		for (const ev of Object.values(data)) {
			if (ev.type !== "VEVENT" || ev.status === "CANCELLED") continue;
			let instances;
			try {
				instances = ical.expandRecurringEvent(ev, { from, to, expandOngoing: true });
			} catch {
				continue; // one broken event shouldn't hide the rest
			}
			for (const i of instances) {
				events.push({
					title: String(i.summary || ev.summary || "").trim() || "(no title)",
					start: +i.start,
					end: +i.end,
					allDay: Boolean(i.isFullDay),
					location: typeof ev.location === "string" ? ev.location : ev.location?.val || "",
					calendar: name || ""
				});
			}
		}
		events.sort((a, b) => a.start - b.start || Number(b.allDay) - Number(a.allDay));
		return { events: events.slice(0, 200) };
	}
};
