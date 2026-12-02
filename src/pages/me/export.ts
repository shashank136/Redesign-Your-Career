import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { buildExportFiles, loadExport } from '../../lib/export';
import { todayFor } from '../../lib/today';
import { makeZip } from '../../lib/zip';

export const prerender = false;

// GET /me/export -> a zip of everything the signed-in user owns: Markdown files plus data.json. Nothing is stored.
export const GET: APIRoute = async ({ locals, request }) => {
	if (!locals.user) return new Response('Sign-in required.', { status: 401, headers: { 'cache-control': 'no-store' } });
	const today = todayFor(request);
	const zip = makeZip(buildExportFiles(await loadExport(env.DB, locals.user), today));
	return new Response(zip, {
		headers: {
			'content-type': 'application/zip',
			'content-disposition': `attachment; filename="mindtrail-export-${today}.zip"`,
			'cache-control': 'private, no-store',
		},
	});
};
