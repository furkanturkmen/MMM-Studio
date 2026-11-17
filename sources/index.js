/*
 * Source types, run in node_helper. A source is one configured instance of a
 * type (see lib/source-store.js); its fetch() returns data in the type's
 * shape (lib/shapes.js), which any widget for that shape can draw.
 *
 *   {
 *     label, desc,
 *     shape,             // what the data looks like: weather, events, ...
 *     interval,          // seconds between fetches
 *     intervalFrom(o)?,  // or taken from the options
 *     fields: { key: { label, type: text|url|number|list|secret, default, required, hint, min, max } },
 *     fetch: async (options, state) => data   // state: kept between fetches of this source
 *   }
 *
 * A field's value (or default) may be "env:NAME": it is read from that
 * environment variable on the server, so keys stay in .env.
 */
module.exports = {
	"open-meteo": require("./open-meteo"),
	ics: require("./ics"),
	rss: require("./rss"),
	"uptime-kuma": require("./uptime-kuma"),
	host: require("./host"),
	jellyfin: require("./jellyfin"),
	qbittorrent: require("./qbittorrent"),
	arr: require("./arr"),
	json: require("./json")
};
