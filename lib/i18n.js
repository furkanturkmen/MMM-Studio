/*
 * i18n.js — MMM-Studio's text in the mirror's language.
 *
 * The language is MagicMirror's own (`language` in config.js), so MagicMirror's
 * modules (clock, weather, calendar) and MMM-Studio always agree. The phone page
 * gets it from the API; the mirror reads the global `config`.
 *
 *   StudioI18n.use("nl");
 *   StudioI18n.t("Day plan")                        -> "Dagplanning"
 *   StudioI18n.t("{n} widgets live", { n: 9 })      -> "9 widgets actief"
 *
 * Keys are the English text itself: a missing translation shows the English.
 * A word with two meanings gets a context before a "|": t("baby|Weight") is the
 * baby's weight (English: "Weight"), t("Weight") the font weight on the phone page.
 * Dictionaries add themselves: lib/i18n-nl.js (the mirror's widgets) and
 * lib/i18n-ui-nl.js (the phone page and the editor on the mirror).
 * Shared by the browser (window.StudioI18n) and node_helper (require).
 */
(function (root, factory) {
	if (typeof module === "object" && module.exports) module.exports = factory();
	else root.StudioI18n = factory();
})(typeof self !== "undefined" ? self : this, function () {
	"use strict";

	// the languages MMM-Studio speaks, and the locale (date and number format) each sets in config.js
	const LANGUAGES = {
		en: { label: "English", locale: "en-GB" },
		nl: { label: "Nederlands", locale: "nl-NL" }
	};
	const dict = {};
	let current = "en";

	function add (lang, entries) {
		dict[lang] = Object.assign(dict[lang] || {}, entries);
	}

	/* "nl", "nl-NL" or "NL" -> "nl"; anything unknown -> English */
	function use (lang) {
		const code = String(lang || "").toLowerCase().split(/[-_]/)[0];
		current = LANGUAGES[code] ? code : "en";
		return current;
	}

	function t (text, vars) {
		// data can be missing (a weather source without a description): nothing in, nothing out
		if (text == null) return "";
		text = String(text);
		// "context|English": the context only picks the translation; English shows what follows the "|"
		let out = (dict[current] && dict[current][text]) || text.slice(text.indexOf("|") + 1);
		if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k])));
		return out;
	}

	/* For text with a count: tn("{n} photo", "{n} photos", n) */
	function tn (one, many, n, vars) {
		return t(n === 1 ? one : many, Object.assign({ n }, vars));
	}

	return { LANGUAGES, add, use, t, tn, lang: () => current, locale: () => LANGUAGES[current].locale };
});
