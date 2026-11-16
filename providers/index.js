/*
 * Data providers, run in node_helper. Each one fetches one kind of data on an
 * interval and returns a plain object that widgets render. A provider only
 * runs while a widget on some screen needs it.
 *
 *   { interval: ms, fetch: async (options) => data }
 *
 * Options come from the module's config in config.js (see README); secrets
 * (API keys) come from environment variables, never from config.js.
 */
module.exports = {
	weather: require("./weather"),
	jellyfin: require("./jellyfin"),
	uptime: require("./uptime"),
	news: require("./news")
};
