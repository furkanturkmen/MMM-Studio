/*
 * colors.js: a colour picker that speaks HEX, RGBA and HSL, with transparency.
 *
 * A colour is stored as a 6-digit hex (what the theme reads) plus, when it is not
 * fully opaque, an alpha in settings.alpha.<key> (0..1). The picker shows and takes
 * the colour in any of the three notations; whatever is typed is read back to
 * hex + alpha. Shared by the phone page and the editor on the mirror.
 *
 *   StudioColors.parse("rgba(255, 0, 0, .5)")      -> { hex: "#ff0000", alpha: 0.5 }
 *   StudioColors.format("#ff0000", 0.5, "hsl")      -> "hsla(0, 100%, 50%, 0.5)"
 *   StudioColors.picker({ hex, alpha, withAlpha, onChange(hex, alpha) })  -> an element
 */
(function (root, factory) {
	if (typeof module === "object" && module.exports) module.exports = factory();
	else root.StudioColors = factory();
})(typeof self !== "undefined" ? self : this, function () {
	"use strict";

	const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
	const round = (v, d = 0) => Number(v.toFixed(d));

	function toRgb (hex) {
		const n = parseInt(String(hex).replace("#", "").slice(0, 6), 16);
		return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
	}
	function toHex (r, g, b) {
		return "#" + [r, g, b].map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0")).join("");
	}
	function rgbToHsl (r, g, b) {
		r /= 255; g /= 255; b /= 255;
		const max = Math.max(r, g, b);
		const min = Math.min(r, g, b);
		const l = (max + min) / 2;
		let h = 0;
		let s = 0;
		if (max !== min) {
			const d = max - min;
			s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
			h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
			h *= 60;
		}
		return [h, s * 100, l * 100];
	}
	function hslToRgb (h, s, l) {
		h = ((h % 360) + 360) % 360; s = clamp(s, 0, 100) / 100; l = clamp(l, 0, 100) / 100;
		const k = (n) => (n + h / 30) % 12;
		const a = s * Math.min(l, 1 - l);
		const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
		return [f(0) * 255, f(8) * 255, f(4) * 255];
	}

	/* "#abc", "#aabbcc", "#aabbccdd", "rgb(a)(...)", "hsl(a)(...)" -> { hex, alpha }, or null */
	function parse (text) {
		const s = String(text || "").trim().toLowerCase();
		let m = /^#?([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(s);
		if (m) {
			let h = m[1];
			if (h.length === 3) h = h.split("").map((c) => c + c).join("");
			return { hex: "#" + h.slice(0, 6), alpha: h.length === 8 ? round(parseInt(h.slice(6), 16) / 255, 2) : 1 };
		}
		const num = (v, pct, max) => (String(v).endsWith("%") ? (parseFloat(v) / 100) * pct : parseFloat(v)) / (max || 1);
		m = /^rgba?\(\s*([\d.]+%?)[\s,]+([\d.]+%?)[\s,]+([\d.]+%?)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(s);
		if (m) {
			const [r, g, b] = [m[1], m[2], m[3]].map((v) => num(v, 255));
			if ([r, g, b].some(Number.isNaN)) return null;
			return { hex: toHex(r, g, b), alpha: m[4] === undefined ? 1 : clamp(round(num(m[4], 1), 2), 0, 1) };
		}
		m = /^hsla?\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%?[\s,]+([\d.]+)%?(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(s);
		if (m) {
			const [r, g, b] = hslToRgb(parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3]));
			return { hex: toHex(r, g, b), alpha: m[4] === undefined ? 1 : clamp(round(num(m[4], 1), 2), 0, 1) };
		}
		return null;
	}

	/* A colour written in one of the notations: "hex", "rgb" or "hsl" (with alpha when below 1). */
	function format (hex, alpha = 1, as = "hex") {
		const [r, g, b] = toRgb(hex);
		const a = round(clamp(alpha, 0, 1), 2);
		if (as === "rgb") return a < 1 ? `rgba(${r}, ${g}, ${b}, ${a})` : `rgb(${r}, ${g}, ${b})`;
		if (as === "hsl") {
			const [h, s, l] = rgbToHsl(r, g, b).map((v) => Math.round(v));
			return a < 1 ? `hsla(${h}, ${s}%, ${l}%, ${a})` : `hsl(${h}, ${s}%, ${l}%)`;
		}
		const hx = String(hex).toLowerCase();
		return a < 1 ? hx + Math.round(a * 255).toString(16).padStart(2, "0") : hx;
	}

	/* The CSS colour of hex + alpha (rgba when see-through, else the hex). */
	function css (hex, alpha = 1) {
		if (alpha >= 1) return hex;
		const [r, g, b] = toRgb(hex);
		return `rgba(${r}, ${g}, ${b}, ${round(alpha, 2)})`;
	}

	let lastFormat = "hex"; // the notation chosen last, for the next picker that opens
	try { lastFormat = localStorage.getItem("studio-color-format") || "hex"; } catch { /* no storage */ }

	/*
	 * The picker: a swatch over a checkerboard (so transparency shows), the system
	 * colour wheel, a transparency slider, the notation (HEX, RGBA, HSL) and the value
	 * as text, which can be typed or pasted in any notation.
	 */
	function picker ({ hex, alpha = 1, withAlpha = true, labels = {}, onChange }) {
		const L = Object.assign({ wheel: "Pick", alpha: "Transparency", value: "Value", invalid: "Not a colour" }, labels);
		const el = document.createElement("div");
		el.className = "scp";
		let state = { hex, alpha: withAlpha ? alpha : 1 };
		let fmt = lastFormat;
		el.innerHTML = `
			<div class="scp-top">
				<span class="scp-swatch"><i></i></span>
				<label class="scp-wheel"><input type="color" aria-label="${L.wheel}"><span>${L.wheel}</span></label>
			</div>
			${withAlpha ? `<label class="scp-alpha"><span>${L.alpha}<output></output></span><input type="range" min="0" max="100" step="1"></label>` : ""}
			<div class="scp-fmt" role="group">${["hex", "rgb", "hsl"].map((f) => `<button type="button" data-f="${f}">${f === "rgb" ? (withAlpha ? "RGBA" : "RGB") : f.toUpperCase()}</button>`).join("")}</div>
			<label class="scp-text"><span class="visually-hidden">${L.value}</span><input type="text" spellcheck="false" autocomplete="off"><small></small></label>`;
		const $ = (s) => el.querySelector(s);
		const paint = (except) => {
			$(".scp-swatch i").style.background = css(state.hex, state.alpha);
			if (except !== "wheel") $(".scp-wheel input").value = state.hex;
			if (withAlpha) {
				if (except !== "alpha") $(".scp-alpha input").value = Math.round(state.alpha * 100);
				$(".scp-alpha output").textContent = `${Math.round(state.alpha * 100)}%`;
			}
			if (except !== "text") $(".scp-text input").value = format(state.hex, state.alpha, fmt);
			for (const b of el.querySelectorAll(".scp-fmt button")) b.setAttribute("aria-pressed", String(b.dataset.f === fmt));
			$(".scp-text small").textContent = "";
		};
		const set = (next, except) => {
			state = Object.assign({}, state, next);
			paint(except);
			onChange?.(state.hex, state.alpha);
		};
		$(".scp-wheel input").addEventListener("input", (e) => set({ hex: e.target.value }, "wheel"));
		if (withAlpha) $(".scp-alpha input").addEventListener("input", (e) => set({ alpha: Number(e.target.value) / 100 }, "alpha"));
		el.querySelector(".scp-fmt").addEventListener("click", (e) => {
			const b = e.target.closest("[data-f]");
			if (!b) return;
			fmt = b.dataset.f;
			lastFormat = fmt;
			try { localStorage.setItem("studio-color-format", fmt); } catch { /* no storage */ }
			paint();
		});
		$(".scp-text input").addEventListener("input", (e) => {
			const got = parse(e.target.value);
			if (!got) {
				$(".scp-text small").textContent = L.invalid;
				return;
			}
			set({ hex: got.hex, alpha: withAlpha ? got.alpha : 1 }, "text");
		});
		$(".scp-text input").addEventListener("blur", () => paint());
		paint();
		return el;
	}

	return { parse, format, css, picker, toRgb };
});
