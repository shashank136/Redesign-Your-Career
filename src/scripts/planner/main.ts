import { HAND_FONTS, INKS, type Ink, type PlannerState } from './types';
import { createStore, parseStored } from './store';
import { localDay } from './time';
import { initMatrix } from './matrix';
import { initDay } from './day';
import { initPrint } from './print';
import { initSync } from './sync';
import { initRouter } from './router';
import { $, initToast, toast } from './ui';

const store = createStore();
const planner = $('#planner');
initToast();
initMatrix(store);
const day = initDay(store);
initPrint();
initSync(store);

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

// ----- notices: storage blocked, example tasks, new day
const today = () => localDay(new Date());
const banner = $('#pl-newday-banner');
const notice = $('#pl-storage-notice');
const refreshNotices = (s: PlannerState) => {
	notice.hidden = store.persistent;
	banner.hidden = s.day === today();
};

const startFresh = () =>
	store.update((d) => {
		d.tasks = d.tasks.filter((t) => !t.done).map((t) => ({ ...t, star: false, starAt: undefined }));
		d.blocks = [];
		d.day = today();
	});
$('#pl-banner-fresh').addEventListener('click', startFresh);
$('#pl-banner-keep').addEventListener('click', () =>
	store.update((d) => {
		d.day = today();
	}),
);

const newDayDlg = $<HTMLDialogElement>('#pl-dlg-newday');
$('#pl-newday').addEventListener('click', () => newDayDlg.showModal());
$('#pl-newday-cancel').addEventListener('click', () => newDayDlg.close());
$('#pl-newday-yes').addEventListener('click', () => {
	startFresh();
	newDayDlg.close();
	toast('Fresh day');
});

// ----- export / import
const menu = $<HTMLDetailsElement>('#pl-menu');
const file = $<HTMLInputElement>('#pl-file');
const importDlg = $<HTMLDialogElement>('#pl-dlg-import');
let pending: PlannerState | null = null;
document.addEventListener('click', (e) => {
	if (menu.open && !menu.contains(e.target as Node)) menu.open = false;
});
menu.addEventListener('keydown', (e) => {
	if (e.key === 'Escape') {
		menu.open = false;
		$('summary', menu).focus();
	}
});
$('#pl-export').addEventListener('click', () => {
	menu.open = false;
	const blob = new Blob([JSON.stringify(store.get(), null, 2)], { type: 'application/json' });
	const a = document.createElement('a');
	a.href = URL.createObjectURL(blob);
	a.download = `mindtrail-planner-${today()}.json`;
	a.click();
	URL.revokeObjectURL(a.href);
});
$('#pl-import').addEventListener('click', () => {
	menu.open = false;
	file.click();
});
file.addEventListener('change', async () => {
	const f = file.files?.[0];
	file.value = '';
	if (!f) return;
	pending = parseStored(await f.text());
	if (!pending) return toast("That file isn't a valid planner export.");
	$('#pl-import-summary').textContent = `${pending.tasks.length} tasks and ${pending.blocks.length} blocks will replace your current plan.`;
	importDlg.showModal();
});
$('#pl-import-cancel').addEventListener('click', () => importDlg.close());
$('#pl-import-yes').addEventListener('click', () => {
	if (pending) store.replace(pending);
	pending = null;
	importDlg.close();
	toast('Plan imported');
});

// ----- wiring
store.subscribe((s) => {
	applyPrefs(s);
	refreshNotices(s);
});
applyPrefs(store.get());
refreshNotices(store.get());
$('#pl-date').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
initRouter((v) => v === 'timeblock' && day.refreshNow());
window.addEventListener('storage', (e) => (e.key === null || e.key === 'mindtrail.planner.v1') && store.reload());
window.addEventListener('pagehide', () => store.flush());
document.addEventListener('visibilitychange', () => {
	if (!document.hidden) refreshNotices(store.get());
});
setInterval(day.refreshNow, 60_000);
