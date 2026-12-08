import { describe, expect, it } from 'vitest';
import { STORAGE_KEY, createDefogStore, fileName, isDay, longDate, mergeWithServer, parseDoc, toMarkdown, type StorageLike } from '../pages';

class MemoryStorage implements StorageLike {
	data = new Map<string, string>();
	getItem(k: string) {
		return this.data.get(k) ?? null;
	}
	setItem(k: string, v: string) {
		this.data.set(k, v);
	}
}
class BlockedStorage implements StorageLike {
	getItem(): string | null {
		throw new Error('blocked');
	}
	setItem(): void {
		throw new Error('blocked');
	}
}

const clock = (iso = '2026-12-08T22:41:03.120Z') => {
	let t = Date.parse(iso);
	return { now: () => new Date(t), tick: (ms = 1000) => (t += ms) };
};
const stored = (s: MemoryStorage) => JSON.parse(s.data.get(STORAGE_KEY) ?? 'null');

describe('days', () => {
	it('accepts only real calendar days', () => {
		expect(isDay('2026-12-08')).toBe(true);
		for (const bad of ['2026-02-31', '2026-13-01', '2026-1-1', '', null, '2026-12-08x']) expect(isDay(bad), String(bad)).toBe(false);
	});
	it('writes dates in English', () => {
		expect(longDate('2026-12-08')).toBe('Tuesday, December 8');
		expect(longDate('2026-12-08', true)).toBe('Tuesday, December 8, 2026');
	});
});

describe('the store', () => {
	it('keeps only non-empty pages, in the documented shape', () => {
		const s = new MemoryStorage();
		const c = clock();
		const store = createDefogStore({ storage: s, now: c.now });
		store.set('2026-12-07', '   \n ');
		expect(s.data.has(STORAGE_KEY)).toBe(false); // a blank day leaves nothing behind
		store.set('2026-12-08', 'too many tabs open');
		expect(stored(s)).toEqual({ version: 1, pages: { '2026-12-08': { text: 'too many tabs open', updatedAt: '2026-12-08T22:41:03.120Z' } } });
		expect(createDefogStore({ storage: s }).text('2026-12-08')).toBe('too many tabs open');
	});

	it('emptying a page removes it and remembers the deletion', () => {
		const s = new MemoryStorage();
		const c = clock();
		const store = createDefogStore({ storage: s, now: c.now });
		store.set('2026-12-08', 'x');
		c.tick();
		store.set('2026-12-08', '');
		expect(stored(s)).toEqual({ version: 1, pages: {}, deleted: { '2026-12-08': '2026-12-08T22:41:04.120Z' } });
		expect(store.days()).toEqual([]);
		store.set('2026-12-08', 'back again');
		expect(stored(s).deleted).toBeUndefined();
	});

	it('does not touch updatedAt when the text did not change', () => {
		const s = new MemoryStorage();
		const c = clock();
		const store = createDefogStore({ storage: s, now: c.now });
		store.set('2026-12-08', 'same');
		c.tick();
		store.set('2026-12-08', 'same');
		expect(store.page('2026-12-08')?.updatedAt).toBe('2026-12-08T22:41:03.120Z');
	});

	it('keeps text exactly as written', () => {
		const store = createDefogStore({ storage: new MemoryStorage() });
		const text = '  # not a heading\n<b>tags</b> & "quotes"\n\n\ttabs  ';
		store.set('2026-12-08', text);
		expect(store.text('2026-12-08')).toBe(text);
	});

	it('works in memory when storage is blocked, and says so', () => {
		const store = createDefogStore({ storage: new BlockedStorage() });
		expect(store.persistent).toBe(false);
		expect(store.set('2026-12-08', 'still here')).toBe(false);
		expect(store.text('2026-12-08')).toBe('still here');
	});

	it('never overwrites data of an unknown version', () => {
		const s = new MemoryStorage();
		s.setItem(STORAGE_KEY, '{"version":2,"pages":{}}');
		const store = createDefogStore({ storage: s });
		expect(store.persistent).toBe(false);
		store.set('2026-12-08', 'x');
		expect(s.getItem(STORAGE_KEY)).toBe('{"version":2,"pages":{}}');
	});

	it('drops malformed and blank entries when reading', () => {
		const doc = parseDoc(
			JSON.stringify({
				version: 1,
				pages: {
					'2026-12-08': { text: 'ok', updatedAt: '2026-12-08T22:41:03.120Z' },
					'2026-12-07': { text: '  ', updatedAt: '2026-12-08T22:41:03.120Z' },
					'2026-02-31': { text: 'no such day', updatedAt: '2026-12-08T22:41:03.120Z' },
					'2026-12-06': { text: 'bad time', updatedAt: 'yesterday' },
				},
			}),
		);
		expect(doc).toEqual({ version: 1, pages: { '2026-12-08': { text: 'ok', updatedAt: '2026-12-08T22:41:03.120Z' } } });
		expect(parseDoc('not json')).toBe('foreign');
		expect(parseDoc(null)).toBeNull();
	});
});

describe('download', () => {
	it('is oldest first, with the text exactly as written', () => {
		const md = toMarkdown(
			[
				['2026-12-08', 'tonight\n\n# not a heading *really*'],
				['2026-12-02', 'earlier'],
			],
			'2026-12-08',
		);
		expect(md).toBe(
			'# Defog — The Mindtrail\nExported 2026-12-08 · 2 pages\n' +
				'\n## Wednesday, December 2, 2026\n<!-- 2026-12-02 -->\n\nearlier\n' +
				'\n## Tuesday, December 8, 2026\n<!-- 2026-12-08 -->\n\ntonight\n\n# not a heading *really*\n',
		);
		expect(toMarkdown([['2026-12-08', 'x']], '2026-12-08')).toContain('· 1 page\n');
	});
	it('names the files', () => {
		expect(fileName('2026-12-08')).toBe('defog-all-2026-12-08.md');
		expect(fileName('2026-12-08', '2026-11')).toBe('defog-2026-11.md');
	});
});

describe('owner sync merge', () => {
	const A = '2026-12-08T20:00:00.000Z';
	const B = '2026-12-08T21:00:00.000Z';
	it('newest wins per day, both ways, and says what to send', () => {
		const local = {
			version: 1 as const,
			pages: { '2026-12-01': { text: 'local newer', updatedAt: B }, '2026-12-02': { text: 'local older', updatedAt: A }, '2026-12-03': { text: 'only here', updatedAt: A } },
		};
		const { doc, push } = mergeWithServer(local, [
			{ day: '2026-12-01', text: 'server older', updatedAt: A },
			{ day: '2026-12-02', text: 'server newer', updatedAt: B },
			{ day: '2026-12-04', text: 'only there', updatedAt: A },
		]);
		expect(doc.pages).toEqual({
			'2026-12-01': { text: 'local newer', updatedAt: B },
			'2026-12-02': { text: 'server newer', updatedAt: B },
			'2026-12-03': { text: 'only here', updatedAt: A },
			'2026-12-04': { text: 'only there', updatedAt: A },
		});
		expect(push.map((p) => p.day)).toEqual(['2026-12-01', '2026-12-03']);
	});
	it("a deletion elsewhere removes the page here; a stale page here doesn't come back", () => {
		const { doc, push } = mergeWithServer({ version: 1, pages: { '2026-12-08': { text: 'old', updatedAt: A } } }, [
			{ day: '2026-12-08', text: '', updatedAt: B, deleted: true },
		]);
		expect(doc).toEqual({ version: 1, pages: {}, deleted: { '2026-12-08': B } });
		expect(push).toEqual([]);
	});
	it('a deletion here is sent, and wins over an older page there', () => {
		const { doc, push } = mergeWithServer({ version: 1, pages: {}, deleted: { '2026-12-08': B } }, [{ day: '2026-12-08', text: 'old', updatedAt: A }]);
		expect(doc.pages).toEqual({});
		expect(push).toEqual([{ day: '2026-12-08', text: '', updatedAt: B, deleted: true }]);
	});
});
