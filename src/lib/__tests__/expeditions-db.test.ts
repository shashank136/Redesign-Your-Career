import { beforeEach, describe, expect, it } from 'vitest';
import {
	activity, createExpedition, getExpedition, getLog, listExpeditions, listLogs, parseLogInput, parseNewExpedition, publicCards, publicStory,
	runningCount, saveLog, sessionBlocks, setPublished, setReview, setWeekHidden, type LogInput, type NewExpedition,
} from '../expeditions';
import { applySync, type Db } from '../planner-api';
import { sqliteDb } from './sqlite-d1';

let db: Db & { raw: ReturnType<typeof sqliteDb>['raw'] };
beforeEach(() => {
	db = sqliteDb('migrations/0003_planner_days.sql', 'migrations/0004_expeditions.sql');
});

const input = (over: Partial<NewExpedition> = {}): NewExpedition => ({
	title: 'Chess', track: 'brain', goal: 'Reach 1400', why: 'sharper mind', startDate: '2026-02-09', months: 1,
	routine: [{ when: 'evenings', what: 'Play a game', minutes: 45 }], metric: { name: 'Rating', unit: '', start: 1200, target: 1400 }, ...over,
});
const log = (over: Partial<LogInput> = {}): LogInput => ({
	did: 'did it', slipped: 'slipped', worked: 'worked', lesson: 'castle early', nextFocus: ['focus one'], metricValue: 1268, hidden: false, status: 'saved', ...over,
});
const TODAY = '2026-02-20'; // mid-expedition for the default one (ends 2026-03-08)
const AFTER = '2026-03-09';
const make = async (title = 'Chess', over: Partial<NewExpedition> = {}, user = 'u1', today = TODAY) => {
	const r = await createExpedition(db, user, input({ title, ...over }), today);
	if ('error' in r) throw new Error(r.error);
	return r.expedition;
};
/** A done (or not) time block tagged with an expedition, saved the way the planner saves it. */
const session = (user: string, day: string, expeditionId: string, id: string, done = true, deleted = false) =>
	applySync(db, user, day, { tasks: [], blocks: [{ id, text: 'practice', startMin: 540, durMin: 60, updatedAt: 5000, expeditionId, done, deleted } as never] });

describe('starting expeditions', () => {
	it('works out the end date and a slug, and lists running ones', async () => {
		const e = await make();
		expect(e).toMatchObject({ slug: 'chess', endDate: '2026-03-08', status: 'running', published: false });
		expect((await listExpeditions(db, 'u1', TODAY)).map((x) => x.slug)).toEqual(['chess']);
	});
	it('allows at most three running and says so kindly; an ended one does not count', async () => {
		await make('One'); await make('Two'); await make('Three');
		const fourth = await createExpedition(db, 'u1', input({ title: 'Four' }), TODAY);
		expect(fourth).toMatchObject({ error: 'max-running' });
		expect('message' in fourth && fourth.message).toMatch(/3 expeditions running/);
		expect('expedition' in (await createExpedition(db, 'u1', input({ title: 'Four' }), AFTER))).toBe(true); // all three have ended by then
		expect('expedition' in (await createExpedition(db, 'u2', input({ title: 'Mine' }), TODAY))).toBe(true); // the limit is per user
	});
	it('gives repeated titles their own slug', async () => {
		await make('Chess'); await make('Chess', { startDate: '2026-02-01' });
		expect((await listExpeditions(db, 'u1', TODAY)).map((x) => x.slug).sort()).toEqual(['chess', 'chess-2']);
	});
	it('the status follows today and nothing is stored', async () => {
		await make();
		expect((await getExpedition(db, 'u1', 'chess', '2026-03-08'))?.status).toBe('running');
		expect((await getExpedition(db, 'u1', 'chess', AFTER))?.status).toBe('ended');
	});
	it('one user cannot read another user\'s expedition', async () => {
		await make();
		expect(await getExpedition(db, 'u2', 'chess', TODAY)).toBeNull();
		expect(await listExpeditions(db, 'u2', TODAY)).toEqual([]);
	});
});

describe('input checks', () => {
	it('rejects bad expedition input with a message', () => {
		const bad = (o: object) => parseNewExpedition({ ...input(), ...o });
		expect(bad({ title: '' })).toHaveProperty('error');
		expect(bad({ track: 'sleep' })).toHaveProperty('error');
		expect(bad({ months: 0 })).toHaveProperty('error');
		expect(bad({ months: 13 })).toHaveProperty('error');
		expect(bad({ months: 1.5 })).toHaveProperty('error');
		expect(bad({ startDate: '2026-02-31' })).toHaveProperty('error');
		expect(bad({ routine: Array.from({ length: 8 }, () => ({ when: '', what: 'x', minutes: 30 })) })).toHaveProperty('error');
		expect(bad({ routine: [{ when: '', what: 'x', minutes: 1 }] })).toHaveProperty('error');
		expect(bad({ metric: { name: '', unit: '' } })).toHaveProperty('error');
		expect('error' in parseNewExpedition(input())).toBe(false);
	});
	it('rejects bad log input', () => {
		const bad = (o: object) => parseLogInput({ ...log(), ...o });
		expect(bad({ did: 'x'.repeat(9000) })).toHaveProperty('error');
		expect(bad({ lesson: 'x'.repeat(301) })).toHaveProperty('error');
		expect(bad({ nextFocus: ['a', 'b', 'c', 'd'] })).toHaveProperty('error');
		expect(bad({ metricValue: Infinity })).toHaveProperty('error');
		expect(bad({ status: 'published' })).toHaveProperty('error');
		expect('error' in parseLogInput(log())).toBe(false);
	});
});

describe('weekly logs', () => {
	it('saves, reads back and numbers weeks within the expedition', async () => {
		const e = await make();
		expect(await saveLog(db, e, 2, log())).toBe('ok');
		expect(await getLog(db, e.id, 2)).toMatchObject({ week: 2, weekStart: '2026-02-16', did: 'did it', nextFocus: ['focus one'], status: 'saved', hidden: false });
		expect(await saveLog(db, e, 0, log())).toBe('bad-week');
		expect(await saveLog(db, e, 5, log())).toBe('bad-week'); // a 1-month expedition has 4 weeks
		expect((await listLogs(db, e.id)).map((l) => l.week)).toEqual([2]);
	});
	it('an autosaved draft never turns a saved week back into a draft', async () => {
		const e = await make();
		await saveLog(db, e, 1, log({ status: 'draft', did: 'first' }));
		expect((await getLog(db, e.id, 1))?.status).toBe('draft');
		await saveLog(db, e, 1, log({ status: 'saved', did: 'second' }));
		await saveLog(db, e, 1, log({ status: 'draft', did: 'third' }));
		expect(await getLog(db, e.id, 1)).toMatchObject({ status: 'saved', did: 'third' });
	});
});

describe('sessions and activity', () => {
	it('counts done tagged blocks per expedition, ignoring undone and deleted ones', async () => {
		const e = await make();
		await session('u1', '2026-02-10', e.id, 'a'); await session('u1', '2026-02-11', e.id, 'b', false); await session('u1', '2026-02-12', e.id, 'c', true, true);
		const rows = (await sessionBlocks(db, 'u1')).get(e.id) ?? [];
		expect(rows).toHaveLength(3);
		expect(rows.filter((r) => r.done && !r.deleted)).toHaveLength(1);
	});
	it('combined activity counts distinct expeditions a day, running or private, and only returns date and count', async () => {
		const a = await make('Chess'), b = await make('Swim');
		await session('u1', '2026-02-10', a.id, 'a1'); await session('u1', '2026-02-10', b.id, 'b1'); await session('u1', '2026-02-11', a.id, 'a2');
		expect(await activity(db, '2026-01-01', '2026-12-31')).toEqual([{ date: '2026-02-10', count: 2 }, { date: '2026-02-11', count: 1 }]);
		expect(await activity(db, '2026-02-11', '2026-02-11')).toEqual([{ date: '2026-02-11', count: 1 }]);
	});
	it('a block tagged with an expedition that does not exist is not counted', async () => {
		await session('u1', '2026-02-10', 'no-such-expedition', 'x');
		expect(await activity(db, '2026-01-01', '2026-12-31')).toEqual([]);
	});
});

describe('publishing', () => {
	it('only after the expedition has ended; unpublishing works any time', async () => {
		await make();
		expect(await setPublished(db, 'u1', 'chess', true, TODAY)).toBe('not-ended');
		expect(await setPublished(db, 'u1', 'chess', true, AFTER)).toBe('ok');
		expect((await getExpedition(db, 'u1', 'chess', AFTER))?.published).toBe(true);
		expect(await setPublished(db, 'u1', 'chess', false, AFTER)).toBe('ok');
		expect((await getExpedition(db, 'u1', 'chess', AFTER))?.published).toBe(false);
		expect(await setPublished(db, 'u2', 'chess', true, AFTER)).toBe('not-found');
	});
	it('the review can be written only once it has ended', async () => {
		await make();
		expect(await setReview(db, 'u1', 'chess', 'review', TODAY)).toBe('not-ended');
		expect(await setReview(db, 'u1', 'chess', 'review', AFTER)).toBe('ok');
		expect(await setReview(db, 'u1', 'chess', 'x'.repeat(30_000), AFTER)).toBe('too-long');
	});
});

describe('the public side never returns private data', () => {
	it('returns nothing while nothing is published, whatever exists', async () => {
		const e = await make('Secret hobby');
		await saveLog(db, e, 1, log({ did: 'private diary' }));
		await session('u1', '2026-02-10', e.id, 's1');
		expect(await publicCards(db, AFTER)).toEqual([]);
		expect(await publicStory(db, 'secret-hobby', AFTER)).toBeNull();
		expect(await runningCount(db, TODAY)).toBe(1); // a bare number only
	});
	it('a running expedition is never public, even if the flag were set', async () => {
		await make('Early');
		db.raw.prepare("UPDATE expeditions SET published = 1 WHERE slug = 'early'").run();
		expect(await publicCards(db, TODAY)).toEqual([]);
		expect(await publicStory(db, 'early', TODAY)).toBeNull();
	});
	it('a published story shows only saved, non-hidden weeks and leaves out the "why"', async () => {
		const e = await make('Chess');
		await saveLog(db, e, 1, log({ did: 'week one', lesson: 'first lesson' }));
		await saveLog(db, e, 2, log({ did: 'hidden week', hidden: true, lesson: 'hidden lesson' }));
		await saveLog(db, e, 3, log({ did: 'draft week', status: 'draft', lesson: 'draft lesson' }));
		await saveLog(db, e, 4, log({ did: 'last week', lesson: 'final lesson' }));
		await session('u1', '2026-02-10', e.id, 's1'); await session('u1', '2026-02-12', e.id, 's2');
		await setReview(db, 'u1', 'chess', 'the final review', AFTER);
		await setPublished(db, 'u1', 'chess', true, AFTER);
		const story = await publicStory(db, 'chess', AFTER);
		expect(story?.weeks.map((w) => w.week)).toEqual([1, 4]);
		expect(story?.days).toEqual(['2026-02-10', '2026-02-12']);
		expect(story?.review).toBe('the final review');
		expect(story?.finalLesson).toBe('final lesson');
		const text = JSON.stringify(story);
		for (const secret of ['hidden week', 'hidden lesson', 'draft week', 'draft lesson', 'sharper mind']) expect(text).not.toContain(secret);
		expect(Object.keys(story ?? {})).not.toContain('why');
		const cards = await publicCards(db, AFTER);
		expect(cards).toHaveLength(1);
		expect(JSON.stringify(cards)).not.toContain('Reach 1400'); // cards carry no goal text or ids
	});
	it('hiding a week after publishing removes it at once; unpublishing removes the story', async () => {
		const e = await make('Chess');
		await saveLog(db, e, 1, log({ did: 'week one' }));
		await setPublished(db, 'u1', 'chess', true, AFTER);
		expect((await publicStory(db, 'chess', AFTER))?.weeks).toHaveLength(1);
		expect(await setWeekHidden(db, e, 1, true)).toBe(true);
		expect((await publicStory(db, 'chess', AFTER))?.weeks).toHaveLength(0);
		await setPublished(db, 'u1', 'chess', false, AFTER);
		expect(await publicStory(db, 'chess', AFTER)).toBeNull();
		expect(await setWeekHidden(db, e, 9, true)).toBe(false);
	});
});

describe('page data', () => {
	it('the week page pre-fills from time blocks and carries last week\'s focus', async () => {
		const { loadWeek, loadCards, monthOf } = await import('../expedition-view');
		const e = await make('Chess', { months: 3 });
		await session('u1', '2026-02-10', e.id, 'a'); await session('u1', '2026-02-12', e.id, 'b'); await session('u1', '2026-02-12', e.id, 'c', false);
		await saveLog(db, e, 1, log({ nextFocus: ['castle early'], metricValue: 1250 }));
		const w1 = await loadWeek(db, 'u1', 'chess', 1, TODAY);
		expect(w1?.summary).toMatchObject({ sessionsDone: 2, sessionsPlanned: 3, minutes: 120, days: [false, true, false, true, false, false, false] });
		expect(w1?.lastFocus).toEqual([]);
		expect((await loadWeek(db, 'u1', 'chess', 2, TODAY))?.lastFocus).toEqual(['castle early']);
		expect(await loadWeek(db, 'u1', 'chess', 99, TODAY)).toBeNull();
		expect(await loadWeek(db, 'u2', 'chess', 1, TODAY)).toBeNull();
		const [card] = await loadCards(db, 'u1', TODAY);
		expect(card).toMatchObject({ sessions: 2, savedLogs: 1, metricNow: 1250, stats: '2 sessions · 1 week logged', month: 1, week: 2 });
		expect(monthOf(e, '2026-04-09')).toBe(3);
		expect(monthOf(e, '2027-01-01')).toBe(3); // kept within the length
	});
});

describe('deleting an expedition', () => {
	it('removes it and its weekly logs, keeps the time blocks but unlinks them, and takes the public story down', async () => {
		const e = await make('Test run');
		await saveLog(db, e, 1, log());
		await session('u1', '2026-02-10', e.id, 'keep-me');
		await setPublished(db, 'u1', 'test-run', true, AFTER);
		expect(await publicStory(db, 'test-run', AFTER)).not.toBeNull();
		const { deleteExpedition } = await import('../expeditions');
		expect(await deleteExpedition(db, 'u1', 'test-run')).toBe(true);
		expect(await getExpedition(db, 'u1', 'test-run', TODAY)).toBeNull();
		expect(await listLogs(db, e.id)).toEqual([]);
		expect(await publicStory(db, 'test-run', AFTER)).toBeNull();
		expect(await publicCards(db, AFTER)).toEqual([]);
		const block = db.raw.prepare("SELECT expedition_id, updated_at FROM blocks WHERE id = 'keep-me'").get() as { expedition_id: string | null; updated_at: string };
		expect(block.expedition_id).toBeNull(); // the block stays, it is just no longer a session of anything
		expect(await activity(db, '2026-01-01', '2026-12-31')).toEqual([]);
		expect(await deleteExpedition(db, 'u1', 'test-run')).toBe(false); // already gone
	});
	it('only ever deletes the user\'s own expedition, and frees the slot for a new one', async () => {
		await make('One'); await make('Two'); await make('Three');
		const { deleteExpedition } = await import('../expeditions');
		expect(await deleteExpedition(db, 'u2', 'one')).toBe(false);
		expect(await getExpedition(db, 'u1', 'one', TODAY)).not.toBeNull();
		expect(await deleteExpedition(db, 'u1', 'one')).toBe(true);
		expect(await getExpedition(db, 'u1', 'two', TODAY)).not.toBeNull(); // others are untouched
		expect('expedition' in (await createExpedition(db, 'u1', input({ title: 'Four' }), TODAY))).toBe(true); // a running slot is free again
	});
});
