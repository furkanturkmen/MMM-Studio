/*
 * Services (cell): how many monitors are up, in the big number style of the
 * design's "Home" cell, with the server's load and memory. When something is
 * down, the number turns to the accent colour and names it. A bigger tile
 * also lists the services (down ones first).
 * Data: a services source (Uptime Kuma) and a host source (this server).
 */
StudioWidgets.register("uptime", {
	create (ctx) {
		const label = `${ctx.number ? `${ctx.number} — ` : ""}${StudioI18n.t("Services")}`;
		ctx.el.innerHTML = `
			<div class="mmw-cell mmw-uptime">
				<div class="cap label">${label}</div>
				<div class="mmw-uptime-body">
					<span class="home head var" data-big></span>
					<span class="label mmw-uptime-side" data-side></span>
				</div>
				<ul class="mmw-uptime-list" data-list></ul>
			</div>`;
		const $ = (sel) => ctx.el.querySelector(sel);
		const root = $(".mmw-uptime");

		const show = () => {
			const { data, error } = ctx.data("services") || {};
			const host = ctx.data("host")?.data;
			const side = $("[data-side]");
			if (!data) {
				$("[data-big]").textContent = "—";
				side.textContent = error ? StudioI18n.t("Unavailable") : "";
				return;
			}
			const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]));
			const monitors = (data.monitors || []).slice().sort((a, b) => (a.status === 0 ? -1 : 0) - (b.status === 0 ? -1 : 0));
			$("[data-list]").innerHTML = monitors.map((m) => `<li class="${m.status === 0 ? "is-down" : ""}"><i></i><span>${esc(m.name)}</span></li>`).join("");
			const down = data.down.length;
			root.classList.toggle("is-alert", down > 0);
			$("[data-big]").textContent = down ? StudioI18n.t("{n} down", { n: down }) : `${data.up}/${data.total}`;
			if (down) {
				side.textContent = data.down.slice(0, 2).join(", ") + (down > 2 ? ` +${down - 2}` : "");
			} else {
				side.innerHTML = host ? `${StudioI18n.t("Up")}<span class="detail"><br>${StudioI18n.t("Load {l} · RAM {r}%", { l: host.load.toFixed(1), r: Math.round(host.memUsed * 100) })}</span>` : StudioI18n.t("Up");
			}
		};

		show();
		// "only when a service is down"
		return { onData: show, isEmpty: () => !(ctx.data("services")?.data?.down || []).length };
	}
});
