// The signed-in owner's sync (/me/defog/ only): the browser copy is merged with the account's on load, when the tab
// comes back and when the connection does, and each saved day is sent right after it is saved. Newest updatedAt wins
// per day; deletions travel as markers. These calls are the only place page text leaves the browser.
import type { DefogPage } from './app';
import { localEntry, mergeWithServer, type DefogStore, type WirePage } from './pages';

export type SyncStatus = 'syncing' | 'synced' | 'offline' | 'signin' | 'error';

const API = '/api/me/defog';
const RETRY_MS = 60_000;

export function startSync(store: DefogStore, page: DefogPage, onStatus: (s: SyncStatus) => void): { sync(): Promise<void> } {
	let running: Promise<void> | null = null;
	let again = false;
	let failed = false;

	const request = async (path: string, init?: RequestInit): Promise<'signin' | 'offline' | 'error' | Response> => {
		let res: Response;
		try {
			res = await fetch(path, { credentials: 'same-origin', redirect: 'manual', ...init });
		} catch {
			return 'offline';
		}
		if (res.type === 'opaqueredirect' || res.status === 401 || res.status === 403) return 'signin';
		if (res.status === 400 || res.status === 413) return 'error'; // the server will never take this one
		return res.ok ? res : 'offline';
	};

	const send = async (p: WirePage) => {
		const r = p.deleted
			? await request(`${API}/${p.day}?updatedAt=${encodeURIComponent(p.updatedAt)}`, { method: 'DELETE' })
			: await request(`${API}/${p.day}`, {
					method: 'PUT',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify({ text: p.text, updatedAt: p.updatedAt }),
				});
		return r instanceof Response ? 'ok' : r;
	};

	const stop = (s: SyncStatus) => {
		failed = s === 'offline' || s === 'signin';
		onStatus(s);
	};

	async function run(): Promise<void> {
		onStatus('syncing');
		page.save();
		const got = await request(API);
		if (!(got instanceof Response)) return stop(got === 'error' ? 'offline' : got);
		const { pages } = (await got.json()) as { pages: WirePage[] };
		const { doc, push } = mergeWithServer(store.doc(), pages);
		if (JSON.stringify(doc) !== JSON.stringify(store.doc())) {
			store.replace(doc);
			page.refresh();
		}
		let worst: SyncStatus = 'synced';
		for (const p of push) {
			const r = await send(p);
			if (r === 'signin' || r === 'offline') return stop(r);
			if (r === 'error') worst = 'error';
		}
		stop(worst);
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

	// a saved day goes out at once; if that fails, the next full sync sends it (this browser's copy is newer)
	page.onSaved(async (day) => {
		const entry = localEntry(store.doc(), day);
		if (!entry) return;
		if (running) {
			again = true; // the sync under way may have read the copy before this save; run it once more
			return;
		}
		onStatus('syncing');
		const r = await send(entry);
		stop(r === 'ok' ? 'synced' : r);
	});
	document.addEventListener('visibilitychange', () => !document.hidden && void sync());
	addEventListener('online', () => void sync());
	setInterval(() => failed && void sync(), RETRY_MS);
	void sync();
	return { sync };
}
