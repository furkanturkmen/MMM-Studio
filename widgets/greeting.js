/* Greeting (edge): set vertically, outline only, follows the time of day. */
StudioWidgets.register("greeting", {
	create (ctx) {
		ctx.el.innerHTML = "<div class=\"mmp-greeting\"></div>";
		const el = ctx.el.firstElementChild;
		return {
			tick (now) {
				const text = StudioCore.greeting(now.getHours());
				if (el.textContent !== text) el.textContent = text;
			}
		};
	}
});
