/*
 * Baby (half or cell): the baby's name, age counting up, length and weight,
 * after the user's "Baby X" e-ink display. Data: a baby source (MMM-BabyMirror).
 *
 * By tile size (css/baby.css):
 *   m, l, wide  caption, name, "Born … in …", then age | length | weight
 *   tall        the same, the three stats under each other
 *   s           name and age
 *   strip       name, then the three stats on one line
 */
StudioWidgets.register("babystats", {
	create (ctx) {
		ctx.el.innerHTML = `
			<div class="mmw-baby">
				<div class="mmw-baby-cover" aria-hidden="true"></div>
				<div class="mmw-baby-head">
					<div class="cap label" data-cap></div>
					<div class="mmw-baby-name head" data-name></div>
					<div class="mmw-baby-born"><i aria-hidden="true"></i><span data-born></span><i aria-hidden="true"></i></div>
				</div>
				<div class="mmw-kid"><b data-kname></b><span class="mmw-kid-age" data-kage></span><span class="mmw-kid-born" data-kborn></span></div>
				<div class="mmw-baby-weeks"><b data-weeks></b><span data-days></span></div>
				<div class="mmw-baby-stats">
					<div class="mmw-baby-stat" data-stat="age">
						<span class="label">${StudioI18n.t("baby|Age")}</span>
						<span class="mmw-baby-num"><b class="head" data-num></b><em data-unit></em></span>
						<span class="mmw-baby-detail" data-detail></span>
					</div>
					<i class="mmw-baby-div" aria-hidden="true"></i>
					<div class="mmw-baby-stat" data-stat="length">
						<span class="label">${StudioI18n.t("baby|Length")}</span>
						<span class="mmw-baby-num"><b class="head" data-length></b><em>cm</em></span>
						<span class="mmw-baby-detail" data-measured></span>
					</div>
					<i class="mmw-baby-div" aria-hidden="true"></i>
					<div class="mmw-baby-stat" data-stat="weight">
						<span class="label">${StudioI18n.t("baby|Weight")}</span>
						<span class="mmw-baby-num"><b class="head" data-weight></b><em>kg</em></span>
						<span class="mmw-baby-detail" data-measured></span>
					</div>
				</div>
			</div>`;
		const $ = (sel) => ctx.el.querySelector(sel);
		const root = $(".mmw-baby");
		let ready = false;

		const show = () => {
			const { data, error } = ctx.data("baby") || {};
			ready = Boolean(data?.ready);
			root.classList.toggle("is-empty", !ready);
			const caption = data?.kicker || StudioI18n.t("Our little one");
			$("[data-cap]").textContent = `${ctx.number ? `${ctx.number} — ` : ""}${caption}`;
			if (!data) {
				$("[data-name]").textContent = error ? StudioI18n.t("Unavailable") : StudioI18n.t("Baby");
				$("[data-born]").textContent = StudioI18n.t("Add the details on the phone page");
				return;
			}
			$("[data-name]").textContent = data.name;
			$(".mmw-baby-head").dataset.initial = (data.name || "").trim().charAt(0).toUpperCase();
			// the first photo, for the glass styles' card with a photo along its top (css/frame.css)
			const cover = (data.photos && data.photos[0]) || data.photo || "";
			$(".mmw-baby-cover").style.backgroundImage = cover ? `url("${encodeURI(String(cover)).replace(/"/g, "%22")}")` : "";
			$(".mmw-baby").classList.toggle("has-cover", Boolean(cover));
			$("[data-born]").textContent = data.city ? StudioI18n.t("Born {date} in {city}", { date: data.born, city: data.city }) : StudioI18n.t("Born {date}", { date: data.born });
			$("[data-num]").textContent = data.age.num;
			$("[data-unit]").textContent = data.age.unit;
			$("[data-detail]").textContent = data.age.detail;
			// the glass style's age box: "11 weeks and 3 days", "(80 days old)"
			$("[data-weeks]").textContent = data.weeksText || "";
			$("[data-days]").textContent = data.daysText ? `(${data.daysText})` : "";
			// the soft style's line: the name, "15 weeks + 4 days", "born 2 September 2026"
			$("[data-kname]").textContent = data.name || "";
			$("[data-kage]").textContent = data.weeksText || `${data.age.num} ${data.age.unit}`;
			$("[data-kborn]").textContent = data.born ? StudioI18n.t("born {date}", { date: data.born }) : "";
			$("[data-length]").textContent = data.length || "—";
			// "3.9" kg: the decimal point as a round dot, as on the e-ink display
			const [whole, frac] = String(data.weight || "").split(".");
			const w = $("[data-weight]");
			w.textContent = whole || "—";
			if (frac) {
				const dot = document.createElement("span");
				dot.className = "mmw-baby-dec";
				w.append(dot, frac);
			}
			for (const el of ctx.el.querySelectorAll("[data-measured]")) el.textContent = data.measured || "";
		};

		show();
		return { onData: show, isEmpty: () => !ready };
	}
});
