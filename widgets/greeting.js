/*
 * Greeting (edge): set vertically, outline only, follows the time of day.
 * The soft style (css/soft.css) sets it upright with the household's name under it.
 */
StudioWidgets.register("greeting", {
	create (ctx) {
		ctx.el.innerHTML = "<div class=\"mmp-greeting\"></div><div class=\"mmw-softgreet\"><b data-greet></b><span data-sub></span></div>";
		const el = ctx.el.firstElementChild;
		const $ = (sel) => ctx.el.querySelector(sel);
		const who = (settings) => {
			const name = ctx.opt?.("greetName") === false ? "" : settings.household || "";
			$("[data-sub]").textContent = name;
			$("[data-sub]").hidden = !name;
		};
		who(ctx.settings());
		return {
			onSettings: who,
			tick (now) {
				const text = StudioI18n.t(StudioCore.greeting(now.getHours()));
				if (el.textContent !== text) {
					el.textContent = text;
					$("[data-greet]").textContent = text;
				}
			}
		};
	}
});
