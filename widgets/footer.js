/* Footer (line): the current preset and how many slots are live. */
StudioWidgets.register("footer", {
	create (ctx) {
		ctx.el.innerHTML = "<footer class=\"mmw-footer label\"><span data-left></span><span data-right></span></footer>";
		const $ = (sel) => ctx.el.querySelector(sel);
		const update = (settings) => {
			const live = Object.values(StudioCore.resolveSlots(settings)).filter(Boolean).length;
			$("[data-left]").textContent = `${ctx.config.title.split(" — ")[0]} · ${settings.preset}`;
			$("[data-right]").textContent = `${live} widgets live`;
		};
		update(ctx.settings());
		return { onSettings: update };
	}
});
