import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { handleOwnerReview, ownerReviewStatus } from '../../../lib/review-api';

export const prerender = false;

const refused = () => Response.json({ error: 'unauthorized' }, { status: 401, headers: { 'cache-control': 'no-store' } });

// The owner's AI review (src/lib/review-api.ts). The middleware has already checked the sign-in; this also refuses if it somehow did not run.
export const GET: APIRoute = async ({ locals }) => (locals.user ? Response.json(await ownerReviewStatus(env), { headers: { 'cache-control': 'no-store' } }) : refused());
export const POST: APIRoute = ({ request, locals }) => (locals.user ? handleOwnerReview(request, env) : refused());
