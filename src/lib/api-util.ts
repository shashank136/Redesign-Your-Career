// Small helpers shared by the /api/me routes.
export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
export const unauthorized = () => json({ error: 'unauthorized' }, 401);

/** Parse a JSON request body of at most `max` characters. */
export async function readJson(request: Request, max = 64 * 1024): Promise<{ body: unknown } | { response: Response }> {
	const text = await request.text();
	if (text.length > max) return { response: json({ error: 'too large' }, 413) };
	try {
		return { body: JSON.parse(text) };
	} catch {
		return { response: json({ error: 'bad json' }, 400) };
	}
}
