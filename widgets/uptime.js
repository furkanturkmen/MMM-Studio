/*
 * Services (cell): how many monitors are up, in the big number style of the
 * design's "Home" cell, with the host's load and memory. When something is
 * down, the number turns to the accent colour and names it.
 * Data: providers/uptime.js (an Uptime Kuma status page).
 */
StudioWidgets.register("uptime", {
	create (ctx) {
		const label = `${ctx.number ? `${ctx.number} — ` : ""}Services`;
		ctx.el.innerHTML = `
			<div class="mmw-cell mmw-uptime">
				<div class="cap label">${label}</div>
				<div class="mmw-uptime-body">
					<span class="home head var" data-big></span>
					<span class="label mmw-uptime-side" data-side></span>
				</div>
			</div>`;
		const $ = (sel) => ctx.el.querySelector(sel);
		const root = $(".mmw-uptime");

		const show = ({ data, error }) => {
			if (!data) {
				$("[data-big]").textContent = "—";
				$("[data-side]").textContent = error ? "Unavailable" : "";
				return;
			}
			const down = data.down.length;
			root.classList.toggle("is-alert", down > 0);
			$("[data-big]").textContent = down ? `${down} down` : `${data.up}/${data.total}`;
			const side = $("[data-side]");
			if (down) {
				side.textContent = data.down.slice(0, 2).join(", ") + (down > 2 ? ` +${down - 2}` : "");
			} else {
				side.innerHTML = `Up<span class="detail"><br>Load ${data.load.toFixed(1)} · RAM ${Math.round(data.memUsed * 100)}%</span>`;
			}
		};

		show(ctx.data("uptime") || {});
		return { onData: (_, payload) => show(payload) };
	}
});
