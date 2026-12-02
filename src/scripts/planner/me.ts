// Entry of the signed-in planner (/me/planner/): the plan lives on the server, one day per page.
import { startPlanner } from './app';
import { activeOn, sessionBlockLength, type ExpeditionInfo } from './expeditions';
import { createRemoteStore, type DayInfo, type SyncStatus } from './remote';
import { parseStored, uid } from './store';
import { DAY_END, DAY_START, addDays, findFreeStart, localDay, parseDay } from './time';
import { DEFAULT_PREFS, type PlannerState, type Task } from './types';
import { $, toast } from './ui';

const today = () => localDay(new Date());
const isDay = (s: string | null): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
const userId = $('#pl-user').dataset.id ?? '';

const fromUrl = new URLSearchParams(location.search).get('day');
const store = createRemoteStore(userId, isDay(fromUrl) ? fromUrl : today());
const expeditions = JSON.parse($('#pl-expeditions').textContent || '[]') as ExpeditionInfo[];
startPlanner(store, { expeditions });

// ----- sync status
const statusEl = $('#pl-sync');
store.onStatus((s: SyncStatus, at) => {
	statusEl.textContent = '';
	if (s === 'signin') {
		const a = document.createElement('a');
		a.href = location.pathname + location.search;
		a.textContent = 'Sign in again to sync';
		statusEl.append(a);
		return;
	}
	statusEl.textContent =
		s === 'syncing'
			? 'Syncing…'
			: s === 'offline'
				? 'Offline · will sync'
				: s === 'error'
					? "Couldn't save some changes"
					: `Synced · ${at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
});
document.addEventListener('visibilitychange', () => !document.hidden && void store.sync());
addEventListener('online', () => void store.sync());
addEventListener('pagehide', () => store.flush());

// ----- day navigation: ‹ ›, a date picker and Today. Nothing is ever deleted by moving between days.
const input = $<HTMLInputElement>('#pl-day-input');
let info: DayInfo = { hasAny: true, carry: null };

const label = (day: string) =>
	parseDay(day).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }) + (day === today() ? ' · Today' : '');

async function go(day: string) {
	history.replaceState(null, '', (day === today() ? location.pathname : `${location.pathname}?day=${day}`) + location.hash);
	input.value = day;
	$('#pl-date').textContent = label(day);
	$('#pl-day-today').hidden = day === today();
	info = await store.load(day);
	showBanners();
}
$('#pl-day-prev').addEventListener('click', () => void go(addDays(store.day, -1)));
$('#pl-day-next').addEventListener('click', () => void go(addDays(store.day, 1)));
$('#pl-day-today').addEventListener('click', () => void go(today()));
input.addEventListener('change', () => isDay(input.value) && void go(input.value));

// ----- carry over unfinished tasks to an empty today
const carryBanner = $('#pl-carry-banner');
const importBanner = $('#pl-import-banner');
const dismissed = (name: string) => sessionStorage.getItem(`mindtrail.me.${userId}.${name}`) === '1';
const dismiss = (name: string) => sessionStorage.setItem(`mindtrail.me.${userId}.${name}`, '1');
const importKey = `mindtrail.me.${userId}.import-declined`;

function showBanners() {
	const empty = store.get().tasks.length === 0;
	const carry = info.carry;
	const showCarry = store.day === today() && empty && !!carry && carry.tasks.length > 0 && !dismissed(`carry.${today()}`);
	carryBanner.hidden = !showCarry;
	if (showCarry && carry)
		$('#pl-carry-text').textContent = `It's a new day. Carry over ${carry.tasks.length} unfinished ${carry.tasks.length === 1 ? 'task' : 'tasks'} from ${label(carry.day)}?`;
	importBanner.hidden = info.hasAny || localStorage.getItem(importKey) === '1' || !(localState() || legacyState);
	$('#pl-import-local').hidden = !localState();
	$('#pl-import-legacy').hidden = !legacyState;
}
$('#pl-carry-yes').addEventListener('click', () => {
	const tasks = info.carry?.tasks ?? [];
	const now = Date.now();
	store.update((d) => {
		tasks.forEach((t: Task, i) => d.tasks.push({ id: uid(), q: t.q, text: t.text, estMin: t.estMin, star: false, done: false, createdAt: now + i, updatedAt: now + i }));
	});
	carryBanner.hidden = true;
	toast('Carried over');
});
$('#pl-carry-no').addEventListener('click', () => {
	dismiss(`carry.${today()}`);
	carryBanner.hidden = true;
});

// ----- one-time import: what this browser saved before, and the copy the earlier sync kept on the server
const localState = (): PlannerState | null => {
	const s = parseStored(localStorage.getItem('mindtrail.planner.v1'));
	return s && !s.showSeedNote && (s.tasks.length || s.blocks.length) ? s : null;
};
let legacyState: PlannerState | null = null;
fetch('/api/me/planner/legacy', { credentials: 'same-origin', redirect: 'manual' })
	.then((r) => (r.ok ? r.json() : null))
	.then((b: { doc?: { day?: string; tasks?: unknown; blocks?: unknown } | null } | null) => {
		const doc = b?.doc;
		if (!doc) return;
		legacyState = parseStored(JSON.stringify({ version: 1, day: doc.day, tasks: doc.tasks, blocks: doc.blocks, prefs: DEFAULT_PREFS }));
		showBanners();
	})
	.catch(() => {});

async function bringOver(source: PlannerState | null) {
	if (!source) return;
	// The plan goes onto the day it was made for; "carry over" then offers its unfinished tasks for today.
	if (source.day !== store.day) await go(source.day);
	store.update((d) => {
		const ids = new Set(d.tasks.map((t) => t.id));
		for (const t of source.tasks) if (!ids.has(t.id)) d.tasks.push(structuredClone(t));
		const blockIds = new Set(d.blocks.map((b) => b.id));
		for (const b of source.blocks) if (!blockIds.has(b.id)) d.blocks.push(structuredClone(b));
	});
	info = { ...info, hasAny: true };
	importBanner.hidden = true;
	toast(`Brought over ${source.tasks.length} tasks and ${source.blocks.length} blocks`);
}
$('#pl-import-local').addEventListener('click', () => void bringOver(localState()));
$('#pl-import-legacy').addEventListener('click', () => void bringOver(legacyState));
$('#pl-import-no').addEventListener('click', () => {
	localStorage.setItem(importKey, '1');
	importBanner.hidden = true;
});

// ----- log a session after the fact: a done block tagged with the expedition, on any past day
const sessionBtn = $<HTMLButtonElement>('#pl-logsession');
const sessionDlg = $<HTMLDialogElement>('#pl-dlg-session');
const sessionErr = $('#pl-ss-err');
sessionBtn.hidden = expeditions.length === 0;
sessionBtn.addEventListener('click', () => {
	const sel = $<HTMLSelectElement>('#pl-ss-exp');
	sel.innerHTML = '';
	for (const e of expeditions) sel.add(new Option(e.title, e.id));
	$<HTMLInputElement>('#pl-ss-day').value = store.day;
	sessionErr.hidden = true;
	sessionDlg.showModal();
});
$('#pl-ss-cancel').addEventListener('click', () => sessionDlg.close());
$('#pl-session-form').addEventListener('submit', async (e) => {
	e.preventDefault();
	const exp = expeditions.find((x) => x.id === $<HTMLSelectElement>('#pl-ss-exp').value);
	const minutes = Number($<HTMLInputElement>('#pl-ss-min').value);
	const day = $<HTMLInputElement>('#pl-ss-day').value;
	const fail = (text: string) => {
		sessionErr.textContent = text;
		sessionErr.hidden = false;
	};
	if (!exp) return fail('Pick an expedition.');
	if (!Number.isInteger(minutes) || minutes < 5 || minutes > 480) return fail('Minutes: 5 to 480.');
	if (!isDay(day) || day > today()) return fail('Pick today or an earlier day.');
	if (!activeOn([exp], day).length) return fail(`${exp.title} runs from ${exp.start} to ${exp.end}.`);
	try {
		const dayRes = await fetch(`/api/me/planner/day?day=${day}`, { credentials: 'same-origin' });
		if (!dayRes.ok) throw new Error('load');
		const existing = (await dayRes.json()) as { blocks: Array<{ startMin: number; durMin: number; deleted?: boolean }> };
		const dur = sessionBlockLength(minutes);
		const startMin = findFreeStart(existing.blocks.filter((b) => !b.deleted), DAY_START, dur);
		if (startMin + dur > DAY_END || existing.blocks.some((b) => !b.deleted && startMin < b.startMin + b.durMin && b.startMin < startMin + dur))
			return fail('That day has no free time left for it.');
		const block = { id: uid(), text: `${exp.title} session`, startMin, durMin: dur, updatedAt: Date.now(), expeditionId: exp.id, done: true };
		const res = await fetch('/api/me/planner/sync', {
			method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ day, tasks: [], blocks: [block] }),
		});
		if (!res.ok) throw new Error('save');
		sessionDlg.close();
		toast(`Logged ${minutes} minutes of ${exp.title}`);
		await go(store.day); // show it if it landed on the day you are looking at
	} catch {
		fail("Couldn't save it. Check your connection and try again.");
	}
});

store.subscribe(() => {
	if (!carryBanner.hidden && store.get().tasks.length > 0) carryBanner.hidden = true;
});
void go(store.day);
