/*
 * Mirror zone: the part of the glass kept clear for your reflection. Draws
 * nothing, unless Reflection guide is on (then a dashed outline).
 */
StudioWidgets.register("zone", {
	create (ctx) {
		ctx.el.innerHTML = `<div class="mmp-zone"><span>[ ${StudioI18n.t("Reflection zone")} ]</span></div>`;
		return {};
	}
});
