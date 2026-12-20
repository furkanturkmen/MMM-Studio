/*
 * fit.js — lists that show whole items only: no row cut in half at a tile's edge and
 * no fade over data. Used by the agenda, the weather's days and the baby widgets.
 */
(function (root) {
	"use strict";

	/*
	 * Fit a list to its box with whole items only: no row cut in half, no fade over data.
	 * Rows before `keepFrom` go first (the oldest), then rows from the end; a small
	 * "+3 earlier" / "+2 later" row says what is left out (none when `after` is null: a
	 * short list where a count says little). Measured, so it needs the list in the page;
	 * called again when the list is redrawn.
	 */
	function whole (box, list, { keepFrom = 0, before = "+{n} earlier", after = "+{n} more" } = {}) {
		const t = (s, v) => root.StudioI18n.t(s, v);
		if (!box || !list || !box.clientHeight) return;
		box.scrollTop = 0;
		const over = () => box.scrollHeight > box.clientHeight + 1;
		if (!over()) return;
		const rows = [...list.children];
		const tag = list.tagName === "UL" || list.tagName === "OL" ? "li" : "div";
		const more = (where) => {
			const el = document.createElement(tag);
			el.className = "mmw-more label";
			if (where === "before") list.prepend(el);
			else list.append(el);
			return el;
		};
		let head = null;
		let cut = 0;
		// keep the row just before keepFrom: what happened last is still worth a look
		for (let i = 0; i < keepFrom - 1 && over(); i++) {
			rows[i].classList.add("is-cut");
			head = head || more("before");
			head.textContent = t(before, { n: ++cut });
		}
		let tail = null;
		cut = 0;
		for (let i = rows.length - 1; i > Math.max(0, keepFrom) && over(); i--) {
			rows[i].classList.add("is-cut");
			if (after === null) continue;
			tail = tail || more("after");
			tail.textContent = t(after, { n: ++cut });
		}
	}

	root.StudioFit = { whole };
})(typeof self !== "undefined" ? self : this);
