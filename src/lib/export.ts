// The export: everything the signed-in user owns, as Markdown files (planner days, expeditions, weekly logs) that open
// cleanly in Obsidian, plus data.json with every row. Pure functions over rows; the route zips the result.
import { effectiveStatus } from './expedition-logic';
import type { Db } from './planner-api';
import { QUADRANTS, QUADRANT_INFO, type Quadrant } from '../scripts/planner/types';
import type { ZipEntry } from './zip';

type Row = Record<string, unknown>;

export interface ExportData {
	user: { id: string; email: string; created_at: string };
	tasks: Row[];
	blocks: Row[];
	expeditions: Row[];
	weeklyLogs: Row[];
	/** the plan saved by the first planner sync, if any */
	legacyPlannerDoc: unknown;
}

/** Every row the user owns, deleted markers included (data.json is the complete record). */
export async function loadExport(db: Db, user: { id: string; email: string }): Promise<ExportData> {
	const [me, tasks, blocks, expeditions, logs, legacy] = await Promise.all([
		db.prepare('SELECT id, email, created_at FROM users WHERE id = ?1').bind(user.id).first<ExportData['user']>(),
		db.prepare('SELECT * FROM tasks WHERE user_id = ?1 ORDER BY day, sort, id').bind(user.id).all<Row>(),
		db.prepare('SELECT * FROM blocks WHERE user_id = ?1 ORDER BY day, start_min, id').bind(user.id).all<Row>(),
		db.prepare('SELECT * FROM expeditions WHERE user_id = ?1 ORDER BY start_date, id').bind(user.id).all<Row>(),
		db.prepare('SELECT l.* FROM weekly_logs l JOIN expeditions e ON e.id = l.expedition_id WHERE e.user_id = ?1 ORDER BY e.id, l.week').bind(user.id).all<Row>(),
		db.prepare('SELECT doc FROM planner_docs WHERE owner = ?1').bind(user.email).first<{ doc: string }>(),
	]);
	let legacyPlannerDoc: unknown = null;
	try {
		legacyPlannerDoc = legacy ? JSON.parse(legacy.doc) : null;
	} catch {
		legacyPlannerDoc = legacy?.doc ?? null;
	}
	return {
		user: me ?? { id: user.id, email: user.email, created_at: '' },
		tasks: tasks.results, blocks: blocks.results, expeditions: expeditions.results, weeklyLogs: logs.results, legacyPlannerDoc,
	};
}

// ---------- small formatters ----------

/** JSON is valid YAML, so quoted strings, arrays and objects can go straight into front matter. */
const yaml = (v: unknown): string => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : JSON.stringify(v ?? null));
const frontMatter = (fields: Record<string, unknown>): string =>
	['---', ...Object.entries(fields).map(([k, v]) => `${k}: ${yaml(v)}`), '---', ''].join('\n');

const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const estimate = (min: number) => (min >= 60 ? `${Math.floor(min / 60)}h${min % 60 ? `${min % 60}m` : ''}` : `${min}m`);
const longDay = (day: string) =>
	new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const flat = (s: unknown) => String(s ?? '').replace(/\s*\n\s*/g, ' ').trim();
const num = (v: unknown) => Number(v ?? 0);
const live = (r: Row) => !r.deleted;
const section = (title: string, text: unknown) => (String(text ?? '').trim() ? `## ${title}\n\n${String(text).trim()}\n\n` : '');

// ---------- planner days ----------

export function plannerDayMarkdown(day: string, tasks: Row[], blocks: Row[], tagOf: (expeditionId: string) => string | undefined): string {
	const live_t = tasks.filter(live);
	const live_b = blocks.filter(live);
	let md = frontMatter({ date: day, type: 'planner-day', tasks: live_t.length, blocks: live_b.length }) + `\n# ${longDay(day)}\n\n`;
	for (const q of QUADRANTS) {
		const items = live_t.filter((t) => t.quadrant === (q as Quadrant));
		if (!items.length) continue;
		md += `## ${QUADRANT_INFO[q].label}\n\n`;
		for (const t of items) md += `- [${t.done ? 'x' : ' '}] ${flat(t.text)}${num(t.est_min) ? ` (~${estimate(num(t.est_min))})` : ''}${t.starred ? ' ★' : ''}\n`;
		md += '\n';
	}
	if (live_b.length) {
		md += '## Time blocks\n\n';
		const byId = new Map(live_t.map((t) => [String(t.id), t]));
		for (const b of live_b) {
			const label = flat(b.task_id ? (byId.get(String(b.task_id))?.text ?? b.label) : b.label);
			const tag = b.expedition_id ? tagOf(String(b.expedition_id)) : undefined;
			md += `- ${hhmm(num(b.start_min))}–${hhmm(num(b.end_min))} ${label}${b.done ? ' ✓' : ''}${tag ? ` #expedition/${tag}` : ''}\n`;
		}
		md += '\n';
	}
	return md.trimEnd() + '\n';
}

// ---------- expeditions ----------

const TRACKS = { body: 'Body', brain: 'Brain', build: 'Build' } as const;
const weekFile = (n: number) => `week-${String(n).padStart(2, '0')}`;

function expeditionFiles(e: Row, logs: Row[], sessions: number, today: string): ZipEntry[] {
	const slug = String(e.slug);
	const dir = `expeditions/${slug}`;
	const title = String(e.title);
	const routine = JSON.parse(String(e.routine_json || '[]')) as Array<{ when: string; what: string; minutes: number }>;
	const metric = e.metric_name ? { name: e.metric_name, unit: e.metric_unit, start: e.metric_start, target: e.metric_target } : null;
	const saved = logs.filter((l) => l.status === 'saved');
	const track = TRACKS[String(e.track) as keyof typeof TRACKS] ?? String(e.track);

	let index =
		frontMatter({
			title, type: 'expedition', track: e.track, tags: ['expedition', String(e.track)], start: e.start_date, end: e.end_date, months: e.months,
			status: effectiveStatus(String(e.end_date), today), published: !!e.published, published_at: e.published_at ?? null,
			goal: e.goal, routine, metric, sessions, weeks_logged: saved.length,
		}) + `\n# ${title}\n\n${track} · ${e.start_date} to ${e.end_date} · ${e.months} ${num(e.months) === 1 ? 'month' : 'months'}\n\n`;
	index += section('Goal', e.goal) + section('Why', e.why);
	if (routine.length) index += `## Routine\n\n${routine.map((r) => `- ${r.when ? `${r.when}: ` : ''}${r.what} (${estimate(r.minutes)})`).join('\n')}\n\n`;
	index += section('Final review', e.review_md);
	if (logs.length) index += `## Weeks\n\n${logs.map((l) => `- [[${weekFile(num(l.week))}]]${l.status === 'draft' ? ' (draft)' : ''}`).join('\n')}\n`;

	const weeks = logs.map<ZipEntry>((l) => {
		const focus = JSON.parse(String(l.next_focus_json || '[]')) as string[];
		const md =
			frontMatter({ expedition: title, type: 'expedition-week', week: l.week, week_start: l.week_start, status: l.status, hidden: !!l.hidden, metric: l.metric_value ?? null }) +
			`\n# ${title} · Week ${l.week}\n\n` +
			section('What I did', l.did_md) + section('Where I slipped', l.slipped_md) + section('What worked', l.worked_md) + section('The one lesson', l.lesson) +
			(focus.length ? `## Next week's focus\n\n${focus.map((f) => `- ${flat(f)}`).join('\n')}\n` : '');
		return { path: `${dir}/${weekFile(num(l.week))}.md`, data: md.trimEnd() + '\n' };
	});
	return [{ path: `${dir}/index.md`, data: index.trimEnd() + '\n' }, ...weeks];
}

const README = `# The Mindtrail export

Everything from your private area, as plain files.

- \`planner/YYYY-MM-DD.md\`: one file per day that has tasks or time blocks.
- \`expeditions/<name>/index.md\`: an expedition (goal, routine, final review) with links to its weeks.
- \`expeditions/<name>/week-NN.md\`: one weekly log.
- \`data.json\`: every row from the database, including deleted markers and draft logs. This is the complete record.

The Markdown files open cleanly in Obsidian. Deleted items appear only in \`data.json\`.
`;

/** All files of the export, in a stable order. `today` is the owner's local date (it decides running/ended). */
export function buildExportFiles(data: ExportData, today: string, exportedAt: Date = new Date()): ZipEntry[] {
	const files: ZipEntry[] = [{ path: 'README.md', data: README }];
	const slugOf = new Map(data.expeditions.map((e) => [String(e.id), String(e.slug)]));

	const days = [...new Set([...data.tasks.filter(live), ...data.blocks.filter(live)].map((r) => String(r.day)))].sort();
	for (const day of days)
		files.push({
			path: `planner/${day}.md`,
			data: plannerDayMarkdown(day, data.tasks.filter((t) => t.day === day), data.blocks.filter((b) => b.day === day), (id) => slugOf.get(id)),
		});

	for (const e of data.expeditions) {
		const sessions = data.blocks.filter((b) => b.expedition_id === e.id && b.done && !b.deleted).length;
		files.push(...expeditionFiles(e, data.weeklyLogs.filter((l) => l.expedition_id === e.id), sessions, today));
	}

	files.push({
		path: 'data.json',
		data: JSON.stringify({ format: 1, exportedAt: exportedAt.toISOString(), user: data.user, tasks: data.tasks, blocks: data.blocks, expeditions: data.expeditions, weeklyLogs: data.weeklyLogs, legacyPlannerDoc: data.legacyPlannerDoc }, null, 2) + '\n',
	});
	return files;
}
