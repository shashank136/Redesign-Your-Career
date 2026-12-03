import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	STORAGE_KEY,
	createStore,
	migrate,
	parseStored,
	seedState,
	validate,
	type StorageLike,
} from '../store';
import { INKS, readInk } from '../types';

class MemoryStorage implements StorageLike {
	data = new Map<string, string>();
	getItem(k: string) {
		return this.data.get(k) ?? null;
	}
	setItem(k: string, v: string) {
		this.data.set(k, v);
	}
}

const opts = (storage: StorageLike | null) => ({ storage, now: () => 1000, today: () => '2026-11-30' });

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('seed and validate', () => {
	it('the seed is valid', () => {
		expect(validate(seedState('2026-11-30', 1))).not.toBeNull();
	});
	it('rejects bad shapes', () => {
		const s = seedState('2026-11-30', 1);
		expect(validate(null)).toBeNull();
		expect(validate({ ...s, version: 2 })).toBeNull();
		expect(validate({ ...s, day: 'today' })).toBeNull();
		expect(validate({ ...s, tasks: [{ ...s.tasks[0], q: 'nope' }] })).toBeNull();
		expect(validate({ ...s, blocks: [{ ...s.blocks[1], startMin: 400 }] })).toBeNull();
		expect(validate({ ...s, blocks: [{ ...s.blocks[1], startMin: 1410, durMin: 60 }] })).toBeNull();
		// the day runs 6:00-24:00: the first and last half hours are valid, 5:30 and 24:00 are not
		expect(validate({ ...s, blocks: [{ ...s.blocks[1], startMin: 360, durMin: 30 }] })).not.toBeNull();
		expect(validate({ ...s, blocks: [{ ...s.blocks[1], startMin: 1410, durMin: 30 }] })).not.toBeNull();
		expect(validate({ ...s, blocks: [{ ...s.blocks[1], startMin: 330, durMin: 30 }] })).toBeNull();
		expect(validate({ ...s, blocks: [{ ...s.blocks[1], startMin: 1440, durMin: 30 }] })).toBeNull();
		expect(validate({ ...s, blocks: [{ ...s.blocks[1], durMin: 45 }] })).toBeNull();
		expect(validate({ ...s, prefs: { ...s.prefs, font: 'Comic Sans' } })).toBeNull();
		const fourStars = s.tasks.map((t) => ({ ...t, star: true }));
		expect(validate({ ...s, tasks: fourStars })).toBeNull();
	});
	it('parseStored handles bad JSON and migrate keeps v1 as is', () => {
		expect(parseStored('{nope')).toBeNull();
		expect(parseStored(null)).toBeNull();
		const s = seedState('2026-11-30', 1);
		expect(migrate(s)).toBe(s);
		expect(parseStored(JSON.stringify(s))).toEqual(s);
	});
});

describe('createStore', () => {
	it('seeds on first visit and saves the seed', () => {
		const mem = new MemoryStorage();
		const store = createStore(opts(mem));
		expect(store.get().showSeedNote).toBe(true);
		expect(store.get().tasks.length).toBeGreaterThan(0);
		expect(mem.getItem(STORAGE_KEY)).not.toBeNull();
		expect(store.persistent).toBe(true);
	});
	it('debounces saves and flush saves immediately', () => {
		const mem = new MemoryStorage();
		const store = createStore(opts(mem));
		store.update((d) => {
			d.tasks = [];
		});
		expect(JSON.parse(mem.getItem(STORAGE_KEY) as string).tasks.length).toBeGreaterThan(0);
		vi.advanceTimersByTime(150);
		expect(JSON.parse(mem.getItem(STORAGE_KEY) as string).tasks).toEqual([]);
		store.update((d) => {
			d.day = '2026-12-01';
		});
		store.flush();
		expect(JSON.parse(mem.getItem(STORAGE_KEY) as string).day).toBe('2026-12-01');
	});
	it('loads saved data on the next visit', () => {
		const mem = new MemoryStorage();
		const a = createStore(opts(mem));
		a.update((d) => {
			d.prefs.font = 'Kalam';
		});
		a.flush();
		expect(createStore(opts(mem)).get().prefs.font).toBe('Kalam');
	});
	it('falls back to the seed and keeps a backup when saved data is corrupt', () => {
		const mem = new MemoryStorage();
		mem.setItem(STORAGE_KEY, '{"version":1,"tasks":"oops"}');
		const store = createStore(opts(mem));
		expect(store.get().tasks.length).toBeGreaterThan(0);
		expect(mem.getItem(`${STORAGE_KEY}.backup`)).toBe('{"version":1,"tasks":"oops"}');
	});
	it('notifies subscribers on update and on reload from another tab', () => {
		const mem = new MemoryStorage();
		const a = createStore(opts(mem));
		const seen: number[] = [];
		a.subscribe((s) => seen.push(s.tasks.length));
		a.update((d) => {
			d.tasks.pop();
		});
		const other = createStore(opts(mem));
		other.update((d) => {
			d.tasks = [];
		});
		other.flush();
		a.reload();
		expect(seen).toEqual([5, 0]);
	});
	it('keeps working in memory when storage is unavailable', () => {
		const store = createStore(opts(null));
		expect(store.persistent).toBe(false);
		store.update((d) => {
			d.tasks = [];
		});
		expect(store.get().tasks).toEqual([]);
	});
	it('keeps working in memory when storage throws', () => {
		const blocked: StorageLike = {
			getItem() {
				throw new Error('blocked');
			},
			setItem() {
				throw new Error('blocked');
			},
		};
		const store = createStore(opts(blocked));
		expect(store.persistent).toBe(false);
		expect(store.get().tasks.length).toBeGreaterThan(0);
	});
});

describe('the "Amber" ink was renamed "Red"', () => {
	const saved = (ink: string) => JSON.stringify({ ...seedState('2026-11-30', 1), prefs: { font: 'Caveat', ink, buffer: true } });

	it('loads a plan saved with the old ink name as red, keeping its tasks', () => {
		const mem = new MemoryStorage();
		mem.setItem(STORAGE_KEY, saved('amber'));
		const store = createStore(opts(mem));
		expect(store.get().prefs.ink).toBe('red');
		expect(store.get().tasks.length).toBeGreaterThan(0);
		expect(mem.getItem(`${STORAGE_KEY}.backup`)).toBeNull(); // not treated as unreadable data
		store.flush();
		expect(JSON.parse(mem.getItem(STORAGE_KEY) ?? '{}').prefs.ink).toBe('red');
	});

	it('also upgrades an imported file and leaves current names alone', () => {
		expect(parseStored(saved('amber'))?.prefs.ink).toBe('red');
		expect(parseStored(saved('red'))?.prefs.ink).toBe('red');
		expect(parseStored(saved('blue'))?.prefs.ink).toBe('blue');
		expect(parseStored(saved('purple'))).toBeNull();
	});

	it('maps the name in synced preferences too, and falls back to graphite for anything unknown', () => {
		expect(readInk('amber')).toBe('red');
		expect(readInk('red')).toBe('red');
		expect(readInk('blue')).toBe('blue');
		expect(readInk('purple')).toBe('graphite');
		expect(readInk(undefined)).toBe('graphite');
	});

	it('every pen colour reads on white (contrast at least 4.5:1)', () => {
		const lum = (hex: string) => {
			const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
			return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
		};
		for (const ink of Object.values(INKS)) expect(1.05 / (lum(ink.color) + 0.05)).toBeGreaterThanOrEqual(4.5);
	});
});
