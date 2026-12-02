import { env } from 'cloudflare:workers';
import { defineMiddleware } from 'astro:middleware';
import { guardMe } from './lib/auth';

// Every request the Worker handles passes through here: /me and /api/me are sign-in checked, all get the frame-ancestors header.
export const onRequest = defineMiddleware(async (context, next) => {
	const result = await guardMe(context.request, env, import.meta.env.DEV);
	if (result && 'response' in result) return result.response;
	if (result) context.locals.user = result.user;
	const rendered = await next();
	const response = new Response(rendered.body, rendered); // a copy, so its headers can be changed
	// Not allowed in the page's <meta> policy, so sent as headers (static files get the same from public/_headers).
	response.headers.set('content-security-policy', `${response.headers.get('content-security-policy') ?? ''};frame-ancestors 'none'`.replace(/^;/, ''));
	response.headers.set('x-content-type-options', 'nosniff');
	return response;
});
