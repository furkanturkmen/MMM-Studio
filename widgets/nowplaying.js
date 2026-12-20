/*
 * Now playing (cell): what Jellyfin is playing, a progress bar that moves
 * every second between polls, and EQ bars while it plays. Data: a media source (Jellyfin).
 */
StudioWidgets.register("nowplaying", {
	create (ctx) {
		const label = `${ctx.number ? `${ctx.number} — ` : ""}${StudioI18n.t("Now playing")}`;
		ctx.el.innerHTML = `
			<div class="mmw-cell mmw-np">
				<div class="mmw-cell-top">
					<div class="cap label">${label}</div>
					<div class="mmp-eq" aria-hidden="true"><i></i><i></i><i></i></div>
				</div>
				<div class="mmw-np-body">
					<div class="song head" data-title></div>
					<div class="sub label" data-sub></div>
					<div class="mmw-np-progress"><div class="mmp-progress"><div data-fill></div></div><span class="label" data-time></span></div>
				</div>
			</div>`;
		const $ = (sel) => ctx.el.querySelector(sel);
		const root = $(".mmw-np");
		let item = null;

		const fmt = (sec) => {
			sec = Math.max(0, Math.floor(sec));
			const h = Math.floor(sec / 3600);
			const m = Math.floor((sec % 3600) / 60);
			const s = String(sec % 60).padStart(2, "0");
			return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
		};

		const show = ({ data, error }) => {
			item = data?.playing || null;
			root.classList.toggle("is-idle", !item || item.paused);
			root.classList.toggle("is-empty", !item);
			$("[data-title]").textContent = item ? item.title : error && !data ? StudioI18n.t("Unavailable") : StudioI18n.t("Nothing playing");
			$("[data-title]").title = item?.subtitle || "";
			$("[data-sub]").textContent = item ? [item.subtitle, item.user].filter(Boolean).join(" · ") : "";
			update();
		};

		const update = () => {
			if (!item) {
				$("[data-fill]").style.width = "0%";
				$("[data-time]").textContent = "";
				return;
			}
			const pos = Math.min(item.runtime || Infinity, item.paused ? item.position : item.position + (Date.now() - item.at) / 1000);
			$("[data-fill]").style.width = item.runtime ? `${((pos / item.runtime) * 100).toFixed(1)}%` : "0%";
			$("[data-time]").textContent = item.paused ? StudioI18n.t("Paused") : fmt(pos);
		};

		show(ctx.data("media") || {});
		return { onData: (_, payload) => show(payload), tick: update, isEmpty: () => !item };
	}
});
