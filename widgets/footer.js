/* Footer (line): the current preset and how many tiles are live. */
StudioWidgets.register("footer", {
	create (ctx) {
		ctx.el.innerHTML = "<footer class=\"mmw-footer label\"><span data-left></span><span data-right></span></footer>";
		const $ = (sel) => ctx.el.querySelector(sel);
		const update = (settings) => {
			// filled tiles, plus the spec line and this footer
			const live = StudioCore.resolveTiles(settings, ctx.layout, ctx.page && ctx.page()).filter((t) => t.content && t.content !== "zone").length + 2;
			$("[data-left]").textContent = `${ctx.config.title.split(" — ")[0]} · ${settings.preset}`;
			$("[data-right]").textContent = `${live} widgets live`;
		};
		update(ctx.settings());
		return { onSettings: update };
	}
});
