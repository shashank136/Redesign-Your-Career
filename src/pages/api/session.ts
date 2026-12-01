import type { APIRoute } from 'astro';

export const prerender = false;

// Cloudflare Access asks for the login before this runs; once signed in, go back to the planner.
export const GET: APIRoute = ({ redirect }) => redirect('/planner/');
