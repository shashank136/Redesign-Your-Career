import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { hasAnyTask, isDay, previousUnfinished, readDay } from '../../../../lib/planner-api';

export const prerender = false;

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

// GET ?day=YYYY-MM-DD -> the day's tasks and blocks (deletion markers included), whether the account has any task yet,
// and, when this day has no tasks, the unfinished tasks of the latest earlier day (to offer "carry over").
export const GET: APIRoute = async ({ locals, url }) => {
	if (!locals.user) return json({ error: 'unauthorized' }, 401);
	const day = url.searchParams.get('day');
	if (!isDay(day)) return json({ error: 'bad day' }, 400);
	const data = await readDay(env.DB, locals.user.id, day);
	const carry = data.tasks.some((t) => !t.deleted) ? null : await previousUnfinished(env.DB, locals.user.id, day);
	return json({ day, ...data, hasAny: await hasAnyTask(env.DB, locals.user.id), carry });
};
