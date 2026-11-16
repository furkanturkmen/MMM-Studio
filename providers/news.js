/*
 * Headlines from RSS feeds, for the ticker.
 * Options: feeds: [url, ...], headlines (how many in total, default 6).
 */
const { get } = require("./http");

const decode = (s) => s
	.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
	.replace(/<[^>]+>/g, "")
	.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;|&apos;/g, "'")
	.replace(/\s+/g, " ")
	.trim();

module.exports = {
	interval: 15 * 60 * 1000,

	async fetch ({ feeds = [], headlines = 6 }) {
		if (!feeds.length) return { headlines: [] };
		const results = await Promise.allSettled(feeds.map((url) => get(url, { as: "text" })));
		const titles = [];
		for (const r of results) {
			if (r.status !== "fulfilled") continue;
			for (const item of r.value.match(/<item[\s>][\s\S]*?<\/item>/g) || []) {
				const t = /<title[^>]*>([\s\S]*?)<\/title>/.exec(item);
				if (t) titles.push(decode(t[1]));
			}
		}
		if (!titles.length && results.every((r) => r.status === "rejected")) throw new Error("no feed could be read");
		return { headlines: titles.filter(Boolean).slice(0, headlines) };
	}
};
