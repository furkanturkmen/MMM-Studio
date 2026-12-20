/*
 * Spotify (cell or half): "Now on Spotify" with the album art, title and artist,
 * the player's buttons and a progress bar that moves every second between updates;
 * the Spotify logo big when nothing plays, and the connected account. Data: a
 * music source (MMM-MCHF-Echo, which talks to Spotify). The name in the corner is
 * settings.spotifyName (empty: none). The buttons show the state
 * only: the mirror does not control the music.
 */
/* Only Spotify's own image hosts (Echo checks this too; again here: it goes in an <img> or a CSS url()). */
StudioWidgets.spotifyArt = (url) => (/^https:\/\/([a-z0-9-]+\.)*(scdn\.co|spotifycdn\.com)\/[^"'()\s\\]+$/.test(url || "") ? url : "");

StudioWidgets.register("spotify", {
	create (ctx) {
		const t = StudioI18n.t;
		const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]));
		// Spotify's own mark (the white logo in Echo's folder), and simple player glyphs
		const LOGO = "/modules/MMM-MCHF-Echo/assets/spotify-logo-white.svg";
		const svg = (d, fill) => `<svg viewBox="0 0 24 24" aria-hidden="true" ${fill ? "fill=\"currentColor\"" : "fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\""}>${d}</svg>`;
		const I = {
			shuffle: svg("<path d=\"M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5\"/>"),
			prev: svg("<path d=\"M6 5v14\"/><path d=\"M19 5 9 12l10 7z\" fill=\"currentColor\"/>"),
			next: svg("<path d=\"M18 5v14\"/><path d=\"M5 5l10 7-10 7z\" fill=\"currentColor\"/>"),
			play: svg("<path d=\"M8 5.5v13a1 1 0 0 0 1.5.86l10.6-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z\"/>", true),
			pause: svg("<rect x=\"6.5\" y=\"5\" width=\"4\" height=\"14\" rx=\"1.2\"/><rect x=\"13.5\" y=\"5\" width=\"4\" height=\"14\" rx=\"1.2\"/>", true),
			repeat: svg("<path d=\"M17 2l4 4-4 4\"/><path d=\"M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4\"/><path d=\"M21 13v2a3 3 0 0 1-3 3H3\"/>"),
			heart: svg("<path d=\"M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z\"/>")
		};
		ctx.el.innerHTML = `
			<div class="mmw-sp">
				<div class="mmw-sp-head"><svg class="mmw-sp-mark" viewBox="11.8 3.2 218.8 218.8" aria-label="Spotify" role="img"><path fill="#1ED760" d="m125.52,3.31C65.14.91,14.26,47.91,11.86,108.29c-2.4,60.38,44.61,111.26,104.98,113.66,60.38,2.4,111.26-44.6,113.66-104.98C232.89,56.59,185.89,5.7,125.52,3.31Zm46.18,160.28c-1.36,2.4-4.01,3.6-6.59,3.24-.79-.11-1.580-.37-2.32-.79-14.46-8.23-30.22-13.59-46.84-15.930-16.62-2.34-33.25-1.53-49.42,2.4-3.51.85-7.04-1.3-7.89-4.81-.85-3.51,1.3-7.04,4.81-7.890,17.78-4.32,36.06-5.21,54.32-2.64,18.26,2.57,35.58,8.46,51.49,17.51,3.13,1.79,4.23,5.77,2.45,8.91Zm14.38-28.72c-2.23,4.12-7.39,5.66-11.51,3.43-16.92-9.15-35.24-15.16-54.45-17.86-19.21-2.7-38.47-1.97-57.26,2.16-1.02.22-2.03.26-3.01.12-3.41-.48-6.33-3.02-7.11-6.59-1.01-4.58,1.890-9.11,6.47-10.12,20.77-4.57,42.06-5.38,63.28-2.4,21.21,2.98,41.46,9.62,60.16,19.74,4.13,2.23,5.66,7.38,3.43,11.51Zm15.94-32.38c-2.1,4.04-6.47,6.13-10.73,5.53-1.15-.16-2.28-.52-3.37-1.08-19.7-10.25-40.92-17.02-63.07-20.13-22.15-3.11-44.42-2.45-66.18,1.970-5.66,1.15-11.17-2.51-12.32-8.16-1.15-5.66,2.51-11.17,8.16-12.32,24.1-4.89,48.74-5.62,73.25-2.18,24.51,3.44,47.99,10.94,69.81,22.29,5.12,2.66,7.11,8.97,4.45,14.09Z"/></svg><span class="cap label">${esc(t("Now on Spotify"))}</span><span class="mmw-sp-who label" data-who></span></div>
				<div class="mmw-sp-track">
					<img class="mmw-sp-art" alt="" data-art>
					<div class="mmw-sp-words"><b class="mmw-sp-title" data-title></b><span class="mmw-sp-artist" data-artist></span></div>
					<span class="mmw-sp-heart">${I.heart}</span>
				</div>
				<div class="mmw-sp-controls" aria-hidden="true">
					<span>${I.shuffle}</span><span>${I.prev}</span><span class="mmw-sp-play" data-play></span><span>${I.next}</span><span>${I.repeat}</span>
				</div>
				<div class="mmw-sp-bar"><div class="mmw-sp-track-line"><i data-fill></i></div><div class="mmw-sp-times label"><span data-at></span><span data-len></span></div></div>
				<div class="mmw-sp-idle"><img src="${LOGO}" alt="Spotify"><span class="label" data-idle></span></div>
			</div>`;
		const $ = (s) => ctx.el.querySelector(s);
		const root = $(".mmw-sp");
		let item = null;
		let lastArt = "";

		const fmt = (ms) => {
			const s = Math.max(0, Math.floor(ms / 1000));
			return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
		};
		// where the song is now: the last update, plus the time since, while it plays
		const position = () => {
			if (!item) return 0;
			const ran = item.paused ? 0 : Date.now() - seenAt;
			return Math.min(item.durationMs || 0, (item.progressMs || 0) + ran);
		};
		const tick = () => {
			if (!item) return;
			const at = position();
			$("[data-fill]").style.width = item.durationMs ? `${(at / item.durationMs) * 100}%` : "0";
			$("[data-at]").textContent = fmt(at);
		};
		let seenAt = 0; // when this tile got the latest data (its own clock, so a screen whose clock is off still counts right)
		const show = ({ data, error }) => {
			item = data?.playing || null;
			seenAt = Date.now();
			root.classList.toggle("is-idle", !item);
			root.classList.toggle("is-paused", Boolean(item?.paused));
			// whose music it is: the name chosen in the settings (settings.spotifyName), not the account's
			$("[data-who]").textContent = ctx.settings().spotifyName || "";
			$("[data-idle]").textContent = error && !data ? t("Spotify unavailable") : t("Nothing playing");
			if (!item) return;
			$("[data-title]").textContent = item.title;
			$("[data-artist]").textContent = item.artist || item.album || "";
			const art = StudioWidgets.spotifyArt(item.image);
			if (art !== lastArt) {
				lastArt = art;
				if (art) $("[data-art]").src = art;
				else $("[data-art]").removeAttribute("src");
			}
			$("[data-play]").innerHTML = item.paused ? I.play : I.pause;
			$("[data-len]").textContent = fmt(item.durationMs || 0);
			tick();
		};
		show(ctx.data("music") || {});
		return {
			onData: (_, payload) => show(payload || {}),
			onSettings: () => { $("[data-who]").textContent = ctx.settings().spotifyName || ""; },
			tick,
			isEmpty: () => false
		};
	}
});

/*
 * Album (cell, half or big): the album art of what plays now, filling the tile, with the
 * title and artist over its foot. Nothing playing: the Spotify logo, small. Data: the
 * same music source as the Spotify tile. The art can also fill the whole mirror's
 * background: settings.albumBackdrop (MMM-Studio.js).
 */
StudioWidgets.register("album", {
	create (ctx) {
		const t = StudioI18n.t;
		ctx.el.innerHTML = `
			<div class="mmw-album">
				<img class="mmw-album-art" alt="" data-art>
				<div class="mmw-album-words"><b data-title></b><span data-artist></span></div>
				<div class="mmw-album-idle"><img src="/modules/MMM-MCHF-Echo/assets/spotify-logo-white.svg" alt="Spotify"><span class="label" data-idle></span></div>
			</div>`;
		const $ = (s) => ctx.el.querySelector(s);
		const root = $(".mmw-album");
		let item = null;
		let lastArt = "";
		const show = ({ data, error }) => {
			item = data?.playing || null;
			const art = item && StudioWidgets.spotifyArt(item.image);
			root.classList.toggle("is-idle", !art);
			root.classList.toggle("is-paused", Boolean(item?.paused));
			$("[data-idle]").textContent = error && !data ? t("Spotify unavailable") : t("Nothing playing");
			if (!art) return;
			$("[data-title]").textContent = item.title;
			$("[data-artist]").textContent = item.artist || item.album || "";
			if (art !== lastArt) {
				lastArt = art;
				const img = $("[data-art]");
				img.classList.add("is-swap");
				img.onload = () => img.classList.remove("is-swap");
				img.src = art;
			}
		};
		show(ctx.data("music") || {});
		return {
			onData: (_, payload) => show(payload || {}),
			// "only while something plays"
			isEmpty: () => !item
		};
	}
});
