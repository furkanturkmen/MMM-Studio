/*
 * widgets.js — the registry built-in widgets add themselves to.
 *
 *   StudioWidgets.register("clock", {
 *     create(ctx) { ...; return { tick(now), onSettings(settings, theme), destroy() }; }
 *   });
 *
 * ctx: { el, slot, kind, number, config, settings(), theme(), locale, data(shape), size() }
 *   el        the slot element to draw into (the widget owns its contents)
 *   kind      the slot kind (line, hero, edge, half, cell, band)
 *   number    "01".. for numbered slots, else ""
 *   settings  current sanitized settings; theme = MirrorTheme.resolveTheme() result
 *   size      { size, w, h }: the tile's size class (see sizeClass) and content box
 * Every method on the returned object is optional. tick() runs once a second;
 * onResize(size) runs when the tile's size class changes.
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
		},

		/*
		 * A tile's size class, from its content box in design pixels:
		 *   tall   narrow and high (a vertical strip)     strip  one row, wide
		 *   s      small (a cell)                          m      medium (a column)
		 *   l      large                                   wide   wide but low
		 * Widgets lay themselves out per class (css/sizes.css) and size their type to the tile.
		 */
		sizeClass (w, h) {
			if (w < 220 && h >= 1.8 * w) return "tall";
			if (h < 160 && w >= 2.2 * h) return "strip";
			if (w >= 560 && h >= 380) return "l";
			if (h < 300 && w >= 560) return "wide";
			if (w < 300 || h < 250) return "s";
			return "m";
		}
	};
})(typeof self !== "undefined" ? self : this);
