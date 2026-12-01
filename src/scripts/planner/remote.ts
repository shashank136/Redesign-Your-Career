// The signed-in planner's store: same interface as the browser store, but the plan lives on the server, one day at a
// time. Edits are kept in a pending list (also in localStorage, so nothing is lost offline) and sent about a second
// later; loading a day merges the server's copy with whatever is still pending. Newest change wins per item.
import { DEFAULT_PREFS, HAND_FONTS, INKS, type PlannerState, type Prefs, type Task } from './types';
import type { Store } from './store';
import { diffDay, mergeDay, type DayData, type WireBlock, type WireTask } from './remote-merge';

export type SyncStatus = 'syncing' | 'synced' | 'offline' | 'signin' | 'error';

export interface DayInfo {
	/** False on a fresh account: the one-time import is offered. */
	hasAny: boolean;
	/** Unfinished tasks of the latest earlier day, offered when this day is empty. */
	carry: { day: string; tasks: Task[] } | null;
}

export interface RemoteStore extends Store {
	readonly day: string;
	load(day: string): Promise<DayInfo>;
	sync(): Promise<void>;
	onStatus(fn: (status: SyncStatus, at: Date) => void): void;
}

type Entry = { day: string; kind: 'task' | 'block'; item: WireTask | WireBlock };

const PUSH_DELAY_MS = 1000;
const RETRY_MS = 30_000;

export function createRemoteStore(userId: string, startDay: string): RemoteStore {
	const key = (name: string) => `mindtrail.me.${userId}.${name}`;
	const read = <T>(name: string, fallback: T): T => {
		try {
			const raw = localStorage.getItem(key(name));
			return raw ? (JSON.parse(raw) as T) : fallback;
		} catch {
			return fallback;
		}
	};
	const write = (name: string, value: unknown) => {
		try {
			localStorage.setItem(key(name), JSON.stringify(value));
		} catch {
			/* the plan still syncs; only the offline copy is lost */
		}
	};

	const savedPrefs = read<Partial<Prefs>>('prefs', {});
	const prefs: Prefs = {
		font: HAND_FONTS.some((f) => f.name === savedPrefs.font) ? (savedPrefs.font as Prefs['font']) : DEFAULT_PREFS.font,
		ink: typeof savedPrefs.ink === 'string' && savedPrefs.ink in INKS ? savedPrefs.ink : DEFAULT_PREFS.ink,
		buffer: typeof savedPrefs.buffer === 'boolean' ? savedPrefs.buffer : DEFAULT_PREFS.buffer,
	};

	let state: PlannerState = { version: 1, day: startDay, tasks: [], blocks: [], prefs };
	const pending: Record<string, Entry> = read('pending', {});
	const listeners = new Set<(s: PlannerState) => void>();
	const statusListeners: Array<(s: SyncStatus, at: Date) => void> = [];
	let timer: ReturnType<typeof setTimeout> | undefined;
	let running: Promise<void> | null = null;
	let again = false;

	const notify = () => listeners.forEach((fn) => fn(state));
	const setStatus = (s: SyncStatus) => statusListeners.forEach((fn) => fn(s, new Date()));
	const savePending = () => write('pending', pending);

	const pendingFor = (day: string): DayData => {
		const out: DayData = { tasks: [], blocks: [] };
		for (const e of Object.values(pending)) {
			if (e.day !== day) continue;
			if (e.kind === 'task') out.tasks.push(e.item as WireTask);
			else out.blocks.push(e.item as WireBlock);
		}
		return out;
	};

	/** Show the server's copy of the current day with unsent changes laid over it (unless nothing changed). */
	const applyServer = (day: string, server: DayData) => {
		const merged = mergeDay(server, pendingFor(day));
		const next: PlannerState = { ...state, day, tasks: merged.tasks, blocks: merged.blocks };
		if (JSON.stringify(next) === JSON.stringify(state)) return;
		state = next;
		notify();
	};

	const request = async (path: string, init?: RequestInit) => {
		const res = await fetch(path, { credentials: 'same-origin', redirect: 'manual', ...init });
		const signedOut = res.type === 'opaqueredirect' || res.status === 401 || res.status === 403;
		return { res, signedOut };
	};

	/** Send everything pending. Returns how it went; what was sent is dropped from the list only if unchanged since. */
	async function push(): Promise<'ok' | 'signin' | 'offline' | 'error'> {
		const days = [...new Set(Object.values(pending).map((e) => e.day))];
		for (const day of days) {
			const sent = Object.entries(pending).filter(([, e]) => e.day === day);
			const body = {
				day,
				tasks: sent.filter(([, e]) => e.kind === 'task').map(([, e]) => e.item),
				blocks: sent.filter(([, e]) => e.kind === 'block').map(([, e]) => e.item),
			};
			let result;
			try {
				result = await request('/api/me/planner/sync', {
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify(body),
				});
			} catch {
				return 'offline';
			}
			if (result.signedOut) return 'signin';
			if (result.res.status === 400 || result.res.status === 413) {
				// The server will never accept this batch; keeping it would block every later save.
				for (const [k, e] of sent) if (pending[k] === e) delete pending[k];
				savePending();
				return 'error';
			}
			if (!result.res.ok) return 'offline';
			for (const [k, e] of sent) if (pending[k] === e) delete pending[k];
			savePending();
		}
		return 'ok';
	}

	async function pull(day: string): Promise<DayInfo | 'signin' | 'offline'> {
		let result;
		try {
			result = await request(`/api/me/planner/day?day=${day}`);
		} catch {
			return 'offline';
		}
		if (result.signedOut) return 'signin';
		if (!result.res.ok) return 'offline';
		const data = (await result.res.json()) as DayData & DayInfo;
		write(`day.${day}`, { tasks: data.tasks, blocks: data.blocks });
		if (day === state.day) applyServer(day, data);
		return { hasAny: data.hasAny, carry: data.carry };
	}

	async function run(): Promise<void> {
		setStatus('syncing');
		const sent = await push();
		if (sent === 'signin' || sent === 'offline') return setStatus(sent);
		const pulled = await pull(state.day);
		if (typeof pulled === 'string') return setStatus(pulled);
		setStatus(sent === 'error' ? 'error' : 'synced');
	}

	function sync(): Promise<void> {
		if (running) {
			again = true;
			return running;
		}
		running = run().finally(() => {
			running = null;
			if (again) {
				again = false;
				void sync();
			}
		});
		return running;
	}

	/** Record what a local edit changed, and send it soon. */
	const record = (prev: PlannerState, next: PlannerState) => {
		const diff = diffDay(prev, next, Date.now());
		for (const t of diff.tasks) pending[`task:${t.id}`] = { day: next.day, kind: 'task', item: t };
		for (const b of diff.blocks) pending[`block:${b.id}`] = { day: next.day, kind: 'block', item: b };
		if (diff.tasks.length || diff.blocks.length) {
			savePending();
			clearTimeout(timer);
			timer = setTimeout(() => void sync(), PUSH_DELAY_MS);
		}
		if (JSON.stringify(prev.prefs) !== JSON.stringify(next.prefs)) write('prefs', next.prefs);
	};

	// retry while something is waiting to be sent (offline, or signed out until the page is reloaded after signing in)
	setInterval(() => Object.keys(pending).length && void sync(), RETRY_MS);

	return {
		get: () => state,
		get day() {
			return state.day;
		},
		update(fn) {
			const prev = state;
			const draft = structuredClone(state);
			fn(draft);
			state = draft;
			record(prev, draft);
			notify();
		},
		replace(next) {
			const prev = state;
			state = { ...next, day: prev.day };
			record(prev, state);
			notify();
		},
		subscribe(fn) {
			listeners.add(fn);
			return () => listeners.delete(fn);
		},
		flush() {
			clearTimeout(timer);
			if (Object.keys(pending).length) void sync();
		},
		reload() {},
		persistent: true,
		sync,
		onStatus: (fn) => void statusListeners.push(fn),
		async load(day) {
			state = { ...state, day, tasks: [], blocks: [] };
			notify();
			setStatus('syncing');
			const pulled = await pull(day);
			if (typeof pulled === 'string') {
				// Offline or signed out: show the copy kept from the last visit, plus unsent changes.
				applyServer(day, read<DayData>(`day.${day}`, { tasks: [], blocks: [] }));
				setStatus(pulled);
				return { hasAny: true, carry: null };
			}
			void sync(); // also sends anything left pending from an earlier visit
			return pulled;
		},
	};
}
