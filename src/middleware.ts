import { env } from 'cloudflare:workers';
import { defineMiddleware } from 'astro:middleware';
import { guardMe } from './lib/auth';

// Every /me and /api/me request passes through here; other paths are untouched.
export const onRequest = defineMiddleware(async (context, next) => {
	const result = await guardMe(context.request, env, import.meta.env.DEV);
	if (!result) return next();
	if ('response' in result) return result.response;
	context.locals.user = result.user;
	return next();
});
