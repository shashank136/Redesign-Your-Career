import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from 'cloudflare:workers';
import { GET as exportRoute } from '../../pages/me/export';
import { buildExportFiles, loadExport, plannerDayMarkdown } from '../export';
import { createExpedition, saveLog, setPublished, setReview, type LogInput, type NewExpedition } from '../expeditions';
import { applySync, type Db, type WireBlock, type WireTask } from '../planner-api';
import { makeZip } from '../zip';
import { sqliteDb } from './sqlite-d1';
import { readZip } from './zip-reader';

const MIGRATIONS = ['migrations/0002_users.sql', 'migrations/0003_planner_days.sql', 'migrations/0004_expeditions.sql'];
let db: Db & { raw: ReturnType<typeof sqliteDb>['raw'] };

const NEW = (title: string, over: Partial<NewExpedition> = {}): NewExpedition => ({
	title, track: 'brain', goal: `Goal: "${title}"\nsecond line`, why: `why ${title}`, startDate: '2026-02-09', months: 1,
	routine: [{ when: 'Evenings', what: 'Play a game', minutes: 45 }], metric: { name: 'Rating', unit: '', start: 1200, target: 1400 }, ...over,
});
const LOG = (over: Partial<LogInput> = {}): LogInput => ({
	did: 'did it', slipped: 'slipped', worked: 'worked', lesson: 'castle early', nextFocus: ['one', 'two'], metricValue: 1268, hidden: false, status: 'saved', ...over,
});
const task = (id: string, over: Partial<WireTask> = {}): WireTask => ({ id, q: 'do', text: id, estMin: 30, star: false, done: false, createdAt: 1000, updatedAt: 5000, ...over });
const block = (id: string, over: Partial<WireBlock> = {}): WireBlock => ({ id, text: id, startMin: 540, durMin: 60, updatedAt: 5000, ...over });

const files = async (user = { id: 'u1', email: 'owner@example.com' }, today = '2026-03-20') =>
	buildExportFiles(await loadExport(db, user), today, new Date('2026-03-20T12:00:00Z'));
const text = (list: Array<{ path: string; data: string | Uint8Array }>, path: string) => {
	const f = list.find((x) => x.path === path);
	if (!f) throw new Error(`missing ${path}`);
	return typeof f.data === 'string' ? f.data : new TextDecoder().decode(f.data);
};

beforeEach(async () => {
	db = sqliteDb(...MIGRATIONS);
	db.raw.prepare("INSERT INTO users (id, email, created_at) VALUES ('u1', 'owner@example.com', '2026-01-01T00:00:00Z'), ('u2', 'other@example.com', '2026-01-02T00:00:00Z')").run();
	const a = await createExpedition(db, 'u1', NEW('Chess'), '2026-02-09');
	const b = await createExpedition(db, 'u2', NEW('Other persons hobby'), '2026-02-09');
	if ('error' in a || 'error' in b) throw new Error('setup');
	await saveLog(db, a.expedition, 1, LOG());
	await saveLog(db, a.expedition, 2, LOG({ status: 'draft', did: 'half written', nextFocus: [], metricValue: null }));
	await saveLog(db, b.expedition, 1, LOG({ did: 'other secret diary' }));
	await setReview(db, 'u1', 'chess', 'It went well.', '2026-03-20');
	await setPublished(db, 'u1', 'chess', true, '2026-03-20');
	await applySync(db, 'u1', '2026-02-10', {
		tasks: [task('t1', { text: 'Review: the "plan"', star: true, done: true, estMin: 90 }), task('t2', { q: 'plan', text: 'Read chapter' }), task('gone', { deleted: true, text: 'deleted task' })],
		blocks: [block('b1', { taskId: 't1', expeditionId: a.expedition.id, done: true }), block('b2', { text: 'Lunch', startMin: 750 }), block('b3', { text: 'deleted block', deleted: true, startMin: 900 })],
	});
	await applySync(db, 'u2', '2026-02-10', { tasks: [task('x1', { text: 'other secret task' })], blocks: [block('xb', { text: 'other secret block' })] });
});
afterEach(() => vi.useRealTimers());

describe('the export files', () => {
	it('has the planner day, the expedition and each log, plus data.json and a README', async () => {
		expect((await files()).map((f) => f.path)).toEqual([
			'README.md', 'planner/2026-02-10.md', 'expeditions/chess/index.md', 'expeditions/chess/week-01.md', 'expeditions/chess/week-02.md', 'data.json',
		]);
	});
	it('a planner day is Markdown a person can read: checklist by box, time blocks, expedition tag', async () => {
		const md = text(await files(), 'planner/2026-02-10.md');
		expect(md).toContain('date: 2026-02-10');
		expect(md).toContain('# Tuesday, February 10, 2026');
		expect(md).toContain('## Do now');
		expect(md).toContain('- [x] Review: the "plan" (~1h30m) ★');
		expect(md).toContain('## Plan it');
		expect(md).toContain('- [ ] Read chapter (~30m)');
		expect(md).toContain('- 09:00–10:00 Review: the "plan" ✓ #expedition/chess');
		expect(md).toContain('- 12:30–13:30 Lunch');
		expect(md).not.toContain('## Drop it'); // empty boxes are left out
	});
	it('an expedition note has front matter, goal, routine, review and links to its weeks', async () => {
		const md = text(await files(), 'expeditions/chess/index.md');
		expect(md).toMatch(/^---\ntitle: "Chess"\ntype: "expedition"\ntrack: "brain"/);
		expect(md).toContain('start: 2026-02-09');
		expect(md).toContain('end: 2026-03-08');
		expect(md).toContain('status: "ended"');
		expect(md).toContain('published: true');
		expect(md).toContain('sessions: 1');
		expect(md).toContain('weeks_logged: 1'); // the draft week is not counted
		expect(md).toContain('## Routine\n\n- Evenings: Play a game (45m)');
		expect(md).toContain('## Final review\n\nIt went well.');
		expect(md).toContain('- [[week-01]]');
		expect(md).toContain('- [[week-02]] (draft)');
	});
	it('a weekly log keeps its four boxes, focus and measure; drafts and hidden flags are kept', async () => {
		const list = await files();
		const w1 = text(list, 'expeditions/chess/week-01.md');
		expect(w1).toContain('week: 1');
		expect(w1).toContain('week_start: 2026-02-09');
		expect(w1).toContain('metric: 1268');
		for (const h of ['## What I did\n\ndid it', '## Where I slipped\n\nslipped', '## What worked\n\nworked', '## The one lesson\n\ncastle early', "## Next week's focus\n\n- one\n- two"]) expect(w1).toContain(h);
		expect(text(list, 'expeditions/chess/week-02.md')).toContain('status: "draft"');
	});
	it('front matter survives quotes, colons, line breaks and dashes in your text', async () => {
		const md = text(await files(), 'expeditions/chess/index.md');
		const line = md.split('\n').find((l) => l.startsWith('goal: '));
		expect(JSON.parse((line ?? '').slice('goal: '.length))).toBe('Goal: "Chess"\nsecond line'); // one line, valid YAML/JSON string
		const fm = md.split('---')[1] ?? '';
		for (const l of fm.trim().split('\n')) expect(l, l).toMatch(/^[a-z_]+: .+$/); // every line is key: value
	});
});

describe('data.json is the complete record', () => {
	it('has every row of yours, including deleted markers and drafts', async () => {
		const data = JSON.parse(text(await files(), 'data.json'));
		expect(data.format).toBe(1);
		expect(data.user.email).toBe('owner@example.com');
		expect(data.tasks.map((t: { id: string }) => t.id).sort()).toEqual(['gone', 't1', 't2']);
		expect(data.blocks).toHaveLength(3);
		expect(data.blocks.find((b: { id: string }) => b.id === 'b3').deleted).toBe(1);
		expect(data.expeditions).toHaveLength(1);
		expect(data.weeklyLogs.map((l: { status: string }) => l.status).sort()).toEqual(['draft', 'saved']);
		expect(data.expeditions[0].why).toBe('why Chess'); // the private "why" is yours to keep
	});
	it('deleted items are left out of the Markdown files', async () => {
		const md = text(await files(), 'planner/2026-02-10.md');
		expect(md).not.toContain('deleted task');
		expect(md).not.toContain('deleted block');
	});
	it('includes the earlier synced copy when there is one', async () => {
		db.raw.prepare("INSERT INTO planner_docs (owner, version, doc, updated_at) VALUES ('owner@example.com', 3, '{\"day\":\"2026-01-05\",\"tasks\":[]}', 1)").run();
		expect(JSON.parse(text(await files(), 'data.json')).legacyPlannerDoc).toEqual({ day: '2026-01-05', tasks: [] });
	});
});

describe('privacy', () => {
	it('never contains another user\'s data, anywhere in the zip', async () => {
		const all = (await files()).map((f) => (typeof f.data === 'string' ? f.data : '')).join('\n');
		for (const secret of ['Other persons hobby', 'other secret diary', 'other secret task', 'other secret block', 'other@example.com']) expect(all).not.toContain(secret);
		const theirs = (await files({ id: 'u2', email: 'other@example.com' })).map((f) => f.path);
		expect(theirs).toContain('expeditions/other-persons-hobby/index.md');
		expect(theirs).not.toContain('expeditions/chess/index.md');
	});
	it('an account with nothing still exports a valid zip', async () => {
		db.raw.prepare("INSERT INTO users (id, email, created_at) VALUES ('u3', 'new@example.com', '2026-01-03T00:00:00Z')").run();
		const list = await files({ id: 'u3', email: 'new@example.com' });
		expect(list.map((f) => f.path)).toEqual(['README.md', 'data.json']);
		expect(readZip(makeZip(list)).size).toBe(2);
	});
});

describe('plannerDayMarkdown', () => {
	it('copes with a block whose task is gone and with no tasks at all', () => {
		const md = plannerDayMarkdown('2026-02-10', [], [{ id: 'b', label: 'Orphan', task_id: 'missing', start_min: 420, end_min: 450, done: 0, deleted: 0 }], () => undefined);
		expect(md).toContain('- 07:00–07:30 Orphan');
		expect(md).not.toContain('## Do now');
	});
});

describe('GET /me/export', () => {
	const call = (locals: object) => (exportRoute as unknown as (c: never) => Promise<Response>)({ locals, request: new Request('https://x/me/export', { headers: { cookie: 'mt_today=2026-03-20' } }) } as never);
	it('answers 401 without a signed-in user', async () => {
		(env as { DB: unknown }).DB = db;
		expect((await call({})).status).toBe(401);
	});
	it('sends a zip download with only the signed-in user\'s files', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2026-03-20T12:00:00Z'));
		(env as { DB: unknown }).DB = db;
		const res = await call({ user: { id: 'u1', email: 'owner@example.com' } });
		expect(res.status).toBe(200);
		expect(res.headers.get('content-type')).toBe('application/zip');
		expect(res.headers.get('content-disposition')).toBe('attachment; filename="mindtrail-export-2026-03-20.zip"');
		expect(res.headers.get('cache-control')).toBe('private, no-store');
		const read = readZip(new Uint8Array(await res.arrayBuffer()));
		expect([...read.keys()]).toContain('planner/2026-02-10.md');
		expect([...read.values()].join('\n')).not.toContain('other secret');
	});
});
