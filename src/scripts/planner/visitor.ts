// Parts of the public planner that only make sense when the plan lives in this browser: the storage notice, the
// new-day prompt, export and import of a file.
import { parseStored, type Store } from './store';
import { localDay } from './time';
import type { PlannerState } from './types';
import { $, toast } from './ui';

export function initVisitorExtras(store: Store): void {
	const today = () => localDay(new Date());

	// ----- notices: storage blocked, new day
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
	store.subscribe(refreshNotices);
	refreshNotices(store.get());
	$('#pl-date').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
	window.addEventListener('storage', (e) => (e.key === null || e.key === 'mindtrail.planner.v1') && store.reload());
	window.addEventListener('pagehide', () => store.flush());
	document.addEventListener('visibilitychange', () => {
		if (!document.hidden) refreshNotices(store.get());
	});
}
