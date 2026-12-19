import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { handleReview, reviewConfig } from '../../lib/review-api';

export const prerender = false;

// GET: whether the AI polish is on, and the public Turnstile site key. POST: the AI review (src/lib/review-api.ts).
export const GET: APIRoute = () => Response.json(reviewConfig(env), { headers: { 'cache-control': 'no-store' } });
export const POST: APIRoute = ({ request }) => handleReview(request, env);
