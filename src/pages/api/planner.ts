import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { verifyAccess } from '../../lib/access';

export const prerender = false;

const MAX_BYTES = 256 * 1024;
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

interface Row {
	version: number;
	doc: string;
}

const current = (owner: string) =>
	env.DB.prepare('SELECT version, doc FROM planner_docs WHERE owner = ?').bind(owner).first<Row>();

export const GET: APIRoute = async ({ request }) => {
	const owner = await verifyAccess(request, env);
	if (!owner) return json({ error: 'unauthorized' }, 401);
	const row = await current(owner);
	return json(row ? { version: row.version, doc: JSON.parse(row.doc) } : { version: 0, doc: null });
};

// Body: { baseVersion, doc }. Writes only if nobody saved since baseVersion; otherwise 409 with the current copy.
export const PUT: APIRoute = async ({ request }) => {
	const owner = await verifyAccess(request, env);
	if (!owner) return json({ error: 'unauthorized' }, 401);
	const text = await request.text();
	if (text.length > MAX_BYTES) return json({ error: 'too large' }, 413);
	let body: { baseVersion?: unknown; doc?: unknown };
	try {
		body = JSON.parse(text);
	} catch {
		return json({ error: 'bad json' }, 400);
	}
	const doc = body.doc as { tasks?: unknown; blocks?: unknown; day?: unknown } | null;
	if (
		!Number.isInteger(body.baseVersion) ||
		!doc ||
		!Array.isArray(doc.tasks) ||
		!Array.isArray(doc.blocks) ||
		typeof doc.day !== 'string'
	)
		return json({ error: 'bad doc' }, 400);

	const base = body.baseVersion as number;
	const next = base + 1;
	const now = Date.now();
	const stored = JSON.stringify(doc);
	// base 0 means "nothing saved yet": INSERT fails on the primary key if someone saved first.
	const result =
		base === 0
			? await env.DB.prepare(
					'INSERT INTO planner_docs (owner, version, doc, updated_at) VALUES (?1, 1, ?2, ?3) ON CONFLICT(owner) DO NOTHING',
				)
					.bind(owner, stored, now)
					.run()
			: await env.DB.prepare(
					'UPDATE planner_docs SET version = ?2, doc = ?3, updated_at = ?4 WHERE owner = ?1 AND version = ?5',
				)
					.bind(owner, next, stored, now, base)
					.run();
	if (result.meta.changes === 1) return json({ version: next });
	const row = await current(owner);
	return json({ error: 'conflict', version: row?.version ?? 0, doc: row ? JSON.parse(row.doc) : null }, 409);
};
