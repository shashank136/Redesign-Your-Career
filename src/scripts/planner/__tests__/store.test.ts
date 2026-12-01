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
		expect(validate({ ...s, blocks: [{ ...s.blocks[1], startMin: 1290, durMin: 60 }] })).toBeNull();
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
