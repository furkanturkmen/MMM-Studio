/* RSS or Atom feeds → headlines, newest first across all feeds. */
const { get } = require("./http");

const decode = (s) => s
	.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
	.replace(/<[^>]+>/g, "")
	.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;|&apos;/g, "'")
	.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
	.replace(/\s+/g, " ")
	.trim();

const tag = (xml, name) => {
	const m = new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`).exec(xml);
	return m ? decode(m[1]) : "";
};

module.exports = {
	label: "News feed (RSS)",
	desc: "Headlines from one or more RSS or Atom feeds",
	shape: "headlines",
	interval: 15 * 60,
	fields: {
		feeds: { label: "Feed addresses", type: "list", required: true, hint: "One per line, e.g. https://feeds.nos.nl/nosnieuwsalgemeen" },
		count: { label: "How many", type: "number", default: 10, min: 1, max: 50 }
	},

	async fetch ({ feeds, count }) {
		const results = await Promise.allSettled(feeds.map((url) => get(url, { as: "text" })));
		const items = [];
		results.forEach((r, i) => {
			if (r.status !== "fulfilled") return;
			const xml = r.value;
			const source = tag(xml.replace(/<(item|entry)[\s>][\s\S]*/, ""), "title") || new URL(feeds[i]).host;
			for (const it of xml.match(/<(item|entry)[\s>][\s\S]*?<\/(item|entry)>/g) || []) {
				const title = tag(it, "title");
				if (!title) continue;
				const when = Date.parse(tag(it, "pubDate") || tag(it, "updated") || tag(it, "published"));
				items.push({ title, desc: tag(it, "description") || tag(it, "summary"), source, at: Number.isNaN(when) ? null : when });
			}
		});
		if (!items.length && results.every((r) => r.status === "rejected")) throw new Error("no feed could be read");
		items.sort((a, b) => (b.at || 0) - (a.at || 0));
		return { items: items.slice(0, count) };
	}
};
