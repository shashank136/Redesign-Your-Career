import { canon, mergeStates, toDoc, trackDeletes, type SyncDoc } from './merge';
import type { Store } from './store';
import type { PlannerState } from './types';
import { $ } from './ui';

// Sync is opt-in and only for the site owner: choose "Sync devices" in the ⋯ menu (or open /planner/?sync) once to
// switch it on in this browser. Until then the planner stays purely local.
const FLAG = 'mindtrail.planner.sync';
const API = '/api/planner';
const PUSH_DELAY_MS = 1500;
const POLL_MS = 60_000;

interface Remote {
	version: number;
	doc: SyncDoc | null;
}

export function initSync(store: Store): void {
	const turnOn = $('#pl-sync-on');
	try {
		if (new URLSearchParams(location.search).has('sync')) {
			localStorage.setItem(FLAG, '1');
			history.replaceState(null, '', location.pathname + location.hash);
		}
		if (localStorage.getItem(FLAG) === '1') return start(store, turnOn);
	} catch {
		/* storage blocked: sync cannot be switched on either */
	}
	turnOn.addEventListener('click', () => {
		try {
			localStorage.setItem(FLAG, '1');
		} catch {
			return;
		}
		start(store, turnOn);
	});
}

function start(store: Store, turnOn: HTMLElement): void {
	turnOn.hidden = true;
	const el = $('#pl-sync');
	el.hidden = false;
	let prev: PlannerState = store.get();
	let applying = false;
	let busy = false;
	let again = false;
	let timer: ReturnType<typeof setTimeout> | undefined;

	const apply = (next: PlannerState) => {
		applying = true;
		store.replace(next);
		applying = false;
		prev = next;
	};

	const status = (text: string, signIn = false) => {
		el.textContent = '';
		if (signIn) {
			const a = document.createElement('a');
			a.href = '/api/session';
			a.textContent = text;
			el.append(a);
		} else el.textContent = text;
	};

	const signedOut = (res: Response) => res.type === 'opaqueredirect' || res.status === 401 || res.status === 403;

	async function run(): Promise<void> {
		for (let attempt = 0; attempt < 4; attempt++) {
			const res = await fetch(API, { redirect: 'manual' });
			if (signedOut(res)) return status('Sign in to sync', true);
			if (!res.ok) throw new Error(`GET ${res.status}`);
			const remote = (await res.json()) as Remote;
			let local = store.get();
			if (remote.doc) {
				const merged = mergeStates(local, remote.doc, Date.now());
				if (canon(toDoc(merged)) !== canon(toDoc(local))) apply(merged);
				local = store.get();
			}
			if (remote.doc && canon(toDoc(local)) === canon(remote.doc)) return status(`Synced · ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
			const put = await fetch(API, {
				method: 'PUT',
				redirect: 'manual',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ baseVersion: remote.version, doc: toDoc(local) }),
			});
			if (signedOut(put)) return status('Sign in to sync', true);
			if (put.status === 409) continue; // someone saved in between: fetch, merge again
			if (!put.ok) throw new Error(`PUT ${put.status}`);
			return status(`Synced · ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
		}
		status('Sync busy, will retry');
	}

	async function sync(): Promise<void> {
		if (busy) {
			again = true;
			return;
		}
		busy = true;
		status('Syncing…');
		try {
			await run();
		} catch {
			status('Offline · will sync');
		} finally {
			busy = false;
			if (again) {
				again = false;
				void sync();
			}
		}
	}

	store.subscribe((s) => {
		if (applying) return;
		const tracked = trackDeletes(prev, s, Date.now());
		if (tracked) apply(tracked);
		else prev = s;
		clearTimeout(timer);
		timer = setTimeout(() => void sync(), PUSH_DELAY_MS);
	});
	document.addEventListener('visibilitychange', () => !document.hidden && void sync());
	addEventListener('online', () => void sync());
	setInterval(() => !document.hidden && void sync(), POLL_MS);
	void sync();
}
