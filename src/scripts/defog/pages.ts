// Defog's data: one page of free text per local calendar day, kept in this browser under mindtrail.defog.v1.
// Pure helpers plus a small store over localStorage; no DOM, no network. Only non-empty pages are ever kept.
// A page that is deleted (or emptied) leaves a small marker in `deleted` (day -> when), so the signed-in owner's sync
// can remove it on the server too instead of bringing it back (see me.ts).
import { addDays, localDay, parseDay } from '../planner/time';

export const STORAGE_KEY = 'mindtrail.defog.v1';
export const MAX_TEXT = 100_000;

export interface Page {
	text: string;
	/** ISO 8601, from the device that wrote it. */
	updatedAt: string;
}
export interface Doc {
	version: 1;
	pages: Record<string, Page>;
	/** Pages deleted on this device: day -> ISO time of the deletion. */
	deleted?: Record<string, string>;
}

export interface StorageLike {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
}

/** A real calendar day written as YYYY-MM-DD (2026-02-31 is not). */
export const isDay = (s: unknown): s is string =>
	typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && localDay(parseDay(s)) === s;
export const isIso = (s: unknown): s is string =>
	typeof s === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(s) && !Number.isNaN(Date.parse(s));
export const isBlank = (text: string) => text.trim() === '';

export { addDays, localDay };

/** "Tuesday, December 8" (with `year`: "Tuesday, December 8, 2026"). English, like the rest of the site. */
export const longDate = (day: string, year = false) =>
	parseDay(day).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', ...(year ? { year: 'numeric' } : {}) });
/** "Mon, Dec 7" */
export const shortDate = (day: string) => parseDay(day).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Read what was stored. null = nothing yet. 'foreign' = something this version can't read (another version, or broken):
 * it is left exactly as it is and never overwritten. Otherwise the doc, with anything malformed or blank dropped.
 */
export function parseDoc(raw: string | null): Doc | 'foreign' | null {
	if (raw === null) return null;
	let data: unknown;
	try {
		data = JSON.parse(raw);
	} catch {
		return 'foreign';
	}
	if (!isObj(data) || data.version !== 1 || !isObj(data.pages)) return 'foreign';
	const doc: Doc = { version: 1, pages: {} };
	for (const [day, p] of Object.entries(data.pages)) {
		if (isDay(day) && isObj(p) && typeof p.text === 'string' && !isBlank(p.text) && p.text.length <= MAX_TEXT && isIso(p.updatedAt))
			doc.pages[day] = { text: p.text, updatedAt: p.updatedAt };
	}
	if (isObj(data.deleted)) {
		const deleted: Record<string, string> = {};
		for (const [day, at] of Object.entries(data.deleted)) if (isDay(day) && isIso(at) && !doc.pages[day]) deleted[day] = at;
		if (Object.keys(deleted).length) doc.deleted = deleted;
	}
	return doc;
}

export interface DefogStore {
	/** The page's text, or '' when there is none. */
	text(day: string): string;
	/** Days with a page, oldest first. */
	days(): string[];
	page(day: string): Page | undefined;
	/** Save a day's text. Blank text removes the page. Returns false when it could not be stored on this device. */
	set(day: string, text: string): boolean;
	doc(): Doc;
	/** Take a whole doc (after a sync merge) and store it. */
	replace(doc: Doc): boolean;
	/** Re-read storage (another tab changed it). True when something changed. */
	reload(): boolean;
	/** False when this browser can't store the pages (blocked, full, or holding data of another version). */
	readonly persistent: boolean;
}

function defaultStorage(): StorageLike | null {
	try {
		return globalThis.localStorage ?? null;
	} catch {
		return null;
	}
}

export function createDefogStore(opts: { storage?: StorageLike | null; now?: () => Date } = {}): DefogStore {
	const now = opts.now ?? (() => new Date());
	let storage = opts.storage === undefined ? defaultStorage() : opts.storage;

	const read = (): string | null => {
		try {
			return storage ? storage.getItem(STORAGE_KEY) : null;
		} catch {
			return null;
		}
	};
	const first = parseDoc(read());
	// Data this version can't read stays untouched: pages then live only in memory, and the notice shows.
	const foreign = first === 'foreign';
	let doc: Doc = first && first !== 'foreign' ? first : { version: 1, pages: {} };
	let persistent = !!storage && !foreign;

	const write = (): boolean => {
		if (!storage || foreign) return (persistent = false);
		try {
			storage.setItem(STORAGE_KEY, JSON.stringify(doc));
			return (persistent = true);
		} catch {
			return (persistent = false);
		}
	};
	// Probe once, so a blocked storage shows the notice before the first word is typed.
	if (persistent) {
		try {
			storage!.setItem(`${STORAGE_KEY}.probe`, '1');
		} catch {
			persistent = false;
			storage = null;
		}
	}

	return {
		text: (day) => doc.pages[day]?.text ?? '',
		days: () => Object.keys(doc.pages).sort(),
		page: (day) => doc.pages[day],
		set(day, text) {
			const had = doc.pages[day];
			const at = now().toISOString();
			if (isBlank(text)) {
				if (!had) return persistent || write();
				const { [day]: _, ...rest } = doc.pages;
				doc = { ...doc, pages: rest, deleted: { ...doc.deleted, [day]: at } };
			} else {
				if (had?.text === text) return persistent || write();
				const { [day]: _, ...deleted } = doc.deleted ?? {};
				doc = { version: 1, pages: { ...doc.pages, [day]: { text, updatedAt: at } }, ...(Object.keys(deleted).length ? { deleted } : {}) };
			}
			return write();
		},
		doc: () => doc,
		replace(next) {
			doc = next;
			return write();
		},
		reload() {
			if (foreign) return false;
			const next = parseDoc(read());
			if (!next || next === 'foreign' || JSON.stringify(next) === JSON.stringify(doc)) return false;
			doc = next;
			return true;
		},
		get persistent() {
			return persistent;
		},
	};
}

// ---------- download (built in the browser; nothing is sent anywhere) ----------

/** One Markdown file, oldest day first, each page's text exactly as written. */
export function toMarkdown(pages: ReadonlyArray<[day: string, text: string]>, exportedOn: string): string {
	const sorted = [...pages].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
	const head = `# Defog — The Mindtrail\nExported ${exportedOn} · ${sorted.length} ${sorted.length === 1 ? 'page' : 'pages'}\n`;
	return head + sorted.map(([day, text]) => `\n## ${longDate(day, true)}\n<!-- ${day} -->\n\n${text}\n`).join('');
}

/** defog-all-2026-12-08.md, or defog-2026-12.md for one month. */
export const fileName = (exportedOn: string, month?: string) => (month ? `defog-${month}.md` : `defog-all-${exportedOn}.md`);

// ---------- owner sync (used by me.ts; visitors never sync) ----------

/** A page as the server sends and takes it: `deleted` marks a removal (empty text). */
export interface WirePage {
	day: string;
	text: string;
	updatedAt: string;
	deleted?: true;
}

/** This browser's version of a day for the server: the page, or its deletion marker. null = nothing to say. */
export function localEntry(doc: Doc, day: string): WirePage | null {
	const page = doc.pages[day];
	if (page) return { day, text: page.text, updatedAt: page.updatedAt };
	const gone = doc.deleted?.[day];
	return gone ? { day, text: '', updatedAt: gone, deleted: true } : null;
}

/**
 * Merge this browser's copy with the server's, per day: the newer updatedAt wins (a tie keeps both as they are).
 * Returns the merged copy for this browser, and what the server should be sent (days this browser has newer).
 */
export function mergeWithServer(local: Doc, server: readonly WirePage[]): { doc: Doc; push: WirePage[] } {
	const pages = { ...local.pages };
	const deleted = { ...local.deleted };
	const theirs = new Map<string, WirePage>();
	for (const s of server) if (isDay(s.day) && isIso(s.updatedAt)) theirs.set(s.day, s);
	const push: WirePage[] = [];
	for (const day of new Set([...Object.keys(pages), ...Object.keys(deleted)])) {
		const mine = localEntry(local, day)!;
		const s = theirs.get(day);
		if (!s || mine.updatedAt > s.updatedAt) push.push(mine);
	}
	for (const s of theirs.values()) {
		const mine = localEntry(local, s.day);
		if (mine && mine.updatedAt >= s.updatedAt) continue;
		if (s.deleted || isBlank(s.text)) {
			delete pages[s.day];
			deleted[s.day] = s.updatedAt;
		} else {
			pages[s.day] = { text: s.text, updatedAt: s.updatedAt };
			delete deleted[s.day];
		}
	}
	return { doc: { version: 1, pages, ...(Object.keys(deleted).length ? { deleted } : {}) }, push: push.sort((a, b) => (a.day < b.day ? -1 : 1)) };
}
