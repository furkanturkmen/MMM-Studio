/*
 * Baby photo (half or cell): the photos chosen on MMM-BabyMirror's phone page,
 * shown in turn (how long each stays: the "interval" setting there), with a soft
 * crossfade. In black and white with the accent laid over them (how strong: the
 * "tint" setting), and the name and age under them in bigger tiles.
 * Data: a baby source (MMM-BabyMirror).
 */
StudioWidgets.register("babyphoto", {
	create (ctx) {
		ctx.el.innerHTML = `
			<div class="mmw-babyphoto">
				<div class="cap label" data-cap></div>
				<div class="mmw-babyphoto-frame">
					<img data-img alt="">
					<img data-img alt="">
					<i class="mmw-babyphoto-tint" aria-hidden="true"></i>
					<div class="mmw-babyphoto-none">
						<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
							<rect x="5" y="8" width="30" height="24" rx="2"></rect><circle cx="15" cy="17" r="3"></circle><path d="M5 28l9-8 7 6 5-4 9 7"></path>
						</svg>
						<span class="label">${StudioI18n.t("Add photos on the phone page")}</span>
					</div>
				</div>
				<div class="mmw-babyphoto-line"><span class="head" data-name></span><span class="label" data-age></span></div>
			</div>`;
		const $ = (sel) => ctx.el.querySelector(sel);
		const root = $(".mmw-babyphoto");
		const layers = [...ctx.el.querySelectorAll("[data-img]")];
		let photos = [];
		let interval = 30;
		let index = 0;
		let front = 0; // the layer on top
		let shownAt = 0;

		// the next photo is loaded on the hidden layer, then faded in over the one on screen
		const showPhoto = (url) => {
			if (layers[front].getAttribute("src") === url) return;
			const back = 1 - front;
			const img = layers[back];
			img.onload = () => {
				img.onload = null;
				img.classList.add("is-on");
				layers[front].classList.remove("is-on");
				front = back;
			};
			img.src = url;
		};

		const show = () => {
			const data = ctx.data("baby")?.data;
			$("[data-cap]").textContent = `${ctx.number ? `${ctx.number} — ` : ""}${data?.name || StudioI18n.t("Baby")}`;
			$("[data-name]").textContent = data?.name || "";
			$("[data-age]").textContent = data?.ready ? `${data.age.num} ${data.age.unit}` : "";
			// a module from before there could be several photos sends just "photo"
			const next = data?.photos || (data?.photo ? [data.photo] : []);
			interval = Number(data?.interval) || 30;
			if (next.join("\n") !== photos.join("\n")) {
				const current = photos[index];
				photos = next;
				// stay on the photo on screen if it is still there
				index = Math.max(0, photos.indexOf(current));
				shownAt = Date.now();
			}
			root.classList.toggle("has-photo", photos.length > 0);
			if (photos.length) showPhoto(photos[index]);
			else for (const img of layers) { img.classList.remove("is-on"); img.removeAttribute("src"); }
			$(".mmw-babyphoto-tint").style.opacity = String(data?.tint ?? 0.6);
		};

		show();
		return {
			onData: show,
			isEmpty: () => !photos.length,
			tick (now) {
				if (photos.length < 2 || now - shownAt < interval * 1000) return;
				shownAt = now.getTime();
				index = (index + 1) % photos.length;
				showPhoto(photos[index]);
			}
		};
	}
});
