// The planner screen shared by the public page (/planner/) and the signed-in page (/me/planner/):
// matrix, time-block day, print, handwriting font and ink. Where the plan is stored is up to the store passed in.
import { HAND_FONTS, INKS, type Ink, type PlannerState } from './types';
import type { Store } from './store';
import type { ExpeditionInfo } from './expeditions';
import { initMatrix } from './matrix';
import { initDay } from './day';
import { initPrint } from './print';
import { initRouter } from './router';
import { $, initToast } from './ui';

export function startPlanner(store: Store, opts: { expeditions?: ExpeditionInfo[] } = {}): void {
	const planner = $('#planner');
	initToast();
	initMatrix(store);
	const day = initDay(store, opts);
	initPrint();

	// ----- preferences: handwriting font and ink colour
	const fontSel = $<HTMLSelectElement>('#pl-font');
	const swatches = [...document.querySelectorAll<HTMLButtonElement>('.pl-sw')];
	const applyPrefs = (s: PlannerState) => {
		const cssVar = HAND_FONTS.find((f) => f.name === s.prefs.font)?.cssVar ?? '--f-hand-caveat';
		planner.style.setProperty('--hand', `var(${cssVar})`);
		planner.style.setProperty('--pen', INKS[s.prefs.ink].color);
		fontSel.value = s.prefs.font;
		swatches.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.ink === s.prefs.ink)));
	};
	fontSel.addEventListener('change', () =>
		store.update((d) => {
			d.prefs.font = fontSel.value as PlannerState['prefs']['font'];
		}),
	);
	swatches.forEach((b) =>
		b.addEventListener('click', () =>
			store.update((d) => {
				d.prefs.ink = b.dataset.ink as Ink;
			}),
		),
	);
	store.subscribe(applyPrefs);
	applyPrefs(store.get());

	initRouter((v) => v === 'timeblock' && day.refreshNow());
	setInterval(day.refreshNow, 60_000);
	initDefogTip();
}

/** The one-line pointer to Defog under the tasks, shown until it is dismissed (remembered in this browser). */
function initDefogTip(): void {
	const KEY = 'mindtrail.planner.defog-tip.v1';
	const tip = $('#pl-defog');
	try {
		if (localStorage.getItem(KEY) === 'hidden') return;
	} catch {
		/* storage blocked: show it; it can still be hidden for this visit */
	}
	tip.hidden = false;
	$('#pl-defog-x', tip).addEventListener('click', () => {
		tip.hidden = true;
		try {
			localStorage.setItem(KEY, 'hidden');
		} catch {
			/* nothing more to do */
		}
	});
}
