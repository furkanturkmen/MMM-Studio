/*
 * widgets.js — the registry built-in widgets add themselves to.
 *
 *   StudioWidgets.register("clock", {
 *     create(ctx) { ...; return { tick(now), onSettings(settings, theme), destroy() }; }
 *   });
 *
 * ctx: { el, slot, kind, number, config, settings(), theme(), locale }
 *   el        the slot element to draw into (the widget owns its contents)
 *   kind      the slot kind (line, hero, edge, half, cell, band)
 *   number    "01".. for numbered slots, else ""
 *   settings  current sanitized settings; theme = MirrorTheme.resolveTheme() result
 * Every method on the returned object is optional. tick() runs once a second.
 */
(function (root) {
	"use strict";
	const registry = {};
	root.StudioWidgets = {
		register (name, def) {
			registry[name] = def;
		},
		get (name) {
			return registry[name];
		},
		names () {
			return Object.keys(registry);
		}
	};
})(typeof self !== "undefined" ? self : this);
