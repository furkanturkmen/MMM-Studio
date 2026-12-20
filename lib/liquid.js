/*
 * liquid.js: Apple's "Liquid Glass" for the Liquid presets of the Glass style.
 *
 * Frosted glass blurs what is behind it; liquid glass bends it, like a thick lens:
 * the middle of a panel shows the room behind it sharp, and near the rounded rim
 * the picture is pulled in from further out, so straight lines curve at the edges.
 *
 * How: every glass surface gets its own SVG filter, used as its backdrop-filter.
 * The filter displaces the backdrop by a map drawn for that surface's size and
 * corner radius (grey = stay, red/green = move sideways/up-down along the rim's
 * normal). Chromium only (Electron, Chrome, Edge); elsewhere the surface keeps the
 * plain blur from css/glass.css. Maps are drawn again only when a size changes.
 *
 *   StudioLiquid.apply(stage)   after a layout or a resize; clears itself when off
 */
(function (root) {
	"use strict";

	const NS = "http://www.w3.org/2000/svg";
	// the glass surfaces: tiles that are cards (not the photo, the clock or open space),
	// and the small glass parts inside and around them
	const SURFACES = [
		".mms-tile:not(:empty):not([data-kind=\"zone\"]):not([data-draw=\"hero\"]):not(:has(.mmw-babyphoto)):not(:has(.mmw-babynext))",
		".mmw-nx li",
		".mmw-nx-now",
		".mmw-glasshead-who:not([hidden])"
	].join(", ");
	const STEP = 2; // the map is drawn at half size and stretched: smooth enough, four times cheaper

	let defs = null;
	let count = 0;

	function svgDefs () {
		if (defs && defs.isConnected) return defs;
		const svg = document.createElementNS(NS, "svg");
		svg.setAttribute("width", "0");
		svg.setAttribute("height", "0");
		svg.setAttribute("aria-hidden", "true");
		svg.style.position = "absolute";
		defs = document.createElementNS(NS, "defs");
		svg.append(defs);
		document.body.append(svg);
		return defs;
	}

	/* The displacement map of a rounded rectangle w x h with radius r, bending within `edge` of the rim. */
	function lensMap (w, h, r, edge) {
		const cw = Math.max(1, Math.round(w / STEP));
		const ch = Math.max(1, Math.round(h / STEP));
		const canvas = document.createElement("canvas");
		canvas.width = cw;
		canvas.height = ch;
		const g = canvas.getContext("2d");
		const img = g.createImageData(cw, ch);
		const d = img.data;
		for (let y = 0; y < ch; y++) {
			for (let x = 0; x < cw; x++) {
				// signed distance to the rounded rectangle, in px (negative inside)
				const px = (x + 0.5) * STEP - w / 2;
				const py = (y + 0.5) * STEP - h / 2;
				const qx = Math.abs(px) - (w / 2 - r);
				const qy = Math.abs(py) - (h / 2 - r);
				const ox = Math.max(qx, 0);
				const oy = Math.max(qy, 0);
				const dist = Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r;
				const t = Math.max(0, Math.min(1, 1 + dist / edge)); // 0 well inside, 1 on the rim
				const s = t * t * t; // the bend grows sharply towards the rim, like a lens's curve
				let nx = 0;
				let ny = 0;
				if (qx > 0 && qy > 0) {
					const l = Math.hypot(ox, oy) || 1;
					nx = (ox / l) * Math.sign(px);
					ny = (oy / l) * Math.sign(py);
				} else if (qx > qy) nx = Math.sign(px);
				else ny = Math.sign(py);
				const i = (y * cw + x) * 4;
				d[i] = 128 - nx * s * 127;
				d[i + 1] = 128 - ny * s * 127;
				d[i + 2] = 128;
				d[i + 3] = 255;
			}
		}
		g.putImageData(img, 0, 0);
		return canvas.toDataURL();
	}

	function filterFor (el, w, h) {
		const radius = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, w / 2, h / 2);
		const edge = Math.max(10, Math.min(42, Math.min(w, h) * 0.22));
		const id = el.dataset.lg || `mms-lg-${++count}`;
		el.dataset.lg = id;
		let f = document.getElementById(id);
		if (!f) {
			f = document.createElementNS(NS, "filter");
			f.id = id;
			svgDefs().append(f);
		}
		const scale = Math.round(Math.min(80, edge * 1.9));
		f.setAttribute("x", "0");
		f.setAttribute("y", "0");
		f.setAttribute("width", String(w));
		f.setAttribute("height", String(h));
		f.setAttribute("filterUnits", "userSpaceOnUse");
		f.setAttribute("primitiveUnits", "userSpaceOnUse");
		f.setAttribute("color-interpolation-filters", "sRGB");
		f.innerHTML = `
			<feImage href="${lensMap(w, h, radius, edge)}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="map"/>
			<feDisplacementMap in="SourceGraphic" in2="map" scale="${scale}" xChannelSelector="R" yChannelSelector="G" result="bent"/>
			<feGaussianBlur in="bent" stdDeviation="3.5" result="soft"/>
			<feColorMatrix in="soft" type="saturate" values="1.45"/>`;
		return id;
	}

	function clear (stage) {
		for (const el of stage.querySelectorAll("[data-lg]")) {
			document.getElementById(el.dataset.lg)?.remove();
			el.style.removeProperty("backdrop-filter");
			el.style.removeProperty("-webkit-backdrop-filter");
			delete el.dataset.lg;
			delete el.dataset.lgSize;
		}
	}

	function apply (stage) {
		if (!stage) return;
		if (!stage.hasAttribute("data-liquid")) {
			clear(stage);
			return;
		}
		for (const el of stage.querySelectorAll(SURFACES)) {
			const w = el.offsetWidth;
			const h = el.offsetHeight;
			if (w < 8 || h < 8) continue;
			const size = `${w}x${h}`;
			if (el.dataset.lgSize === size && document.getElementById(el.dataset.lg)) continue;
			el.dataset.lgSize = size;
			const id = filterFor(el, w, h);
			el.style.setProperty("backdrop-filter", `url(#${id})`);
			el.style.setProperty("-webkit-backdrop-filter", `url(#${id})`);
		}
		// filters of surfaces that are gone (a new layout) go too
		if (defs) {
			for (const f of [...defs.children]) {
				if (!stage.querySelector(`[data-lg="${f.id}"]`)) f.remove();
			}
		}
	}

	root.StudioLiquid = { apply };
}(typeof self !== "undefined" ? self : this));
