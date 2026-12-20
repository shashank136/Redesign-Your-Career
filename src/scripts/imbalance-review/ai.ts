// The optional AI polish. Talks only to /api/review (never to an AI host). Turnstile loads only when the server
// says the AI is on. Any failure leaves the rule-based review in place; "Copy prompt" always stays.
import type { GameFacts } from '../../lib/review/facts';
import type { Review } from '../../lib/review/templates';
import { fillReview } from './render';

const TURNSTILE = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

export const STATUS: Record<string, string> = {
	off: 'Rule-based review',
	working: 'Rule-based review · asking a free AI to polish it…',
	ask: "Tick the box below to confirm you're human, and a free AI will polish the review",
	done: 'Polished by a free AI · every move checked by code',
	quota: 'Free AI is out for today · showing rule-based review',
	bot_check: "Couldn't confirm you're not a bot · showing rule-based review",
	ai_error: 'The free AI is busy or down · showing rule-based review',
	ai_busy: 'The free AI is busy right now · showing rule-based review',
	failed_checks: "The AI's answer failed our move checks · showing rule-based review",
	other: 'Showing rule-based review',
};

interface Turnstile {
	render(el: HTMLElement, opts: Record<string, unknown>): string;
	remove(id: string): void;
}
declare global {
	interface Window {
		turnstile?: Turnstile;
	}
}

function loadTurnstile(): Promise<Turnstile> {
	if (window.turnstile) return Promise.resolve(window.turnstile);
	return new Promise((resolve, reject) => {
		const s = document.createElement('script');
		s.src = TURNSTILE;
		s.async = true;
		s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('no turnstile')));
		s.onerror = () => reject(new Error('turnstile failed to load'));
		document.head.append(s);
	});
}

/** How long the bot check may take on its own, and how long a reader gets when Turnstile asks them to click. */
export const SILENT_WAIT = 10_000;
export const CLICK_WAIT = 30_000;

/**
 * A Turnstile token. Fails after SILENT_WAIT (the script loading included) unless Turnstile asks the reader to
 * click its box, which calls `ask` and allows CLICK_WAIT from then. A stuck check never holds the review up long.
 */
export function token(el: HTMLElement, sitekey: string, ask: () => void = () => {}): Promise<string> {
	return new Promise((resolve, reject) => {
		let id: string | undefined;
		let ts: Turnstile | undefined;
		let timer = 0;
		let settled = false;
		const finish = (err: Error | null, t = '') => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			if (id !== undefined) ts?.remove(id);
			if (err) reject(err);
			else resolve(t);
		};
		const wait = (ms: number) => {
			clearTimeout(timer);
			timer = window.setTimeout(() => finish(new Error('bot check timed out')), ms);
		};
		wait(SILENT_WAIT);
		loadTurnstile().then((t) => {
			if (settled) return;
			ts = t;
			id = t.render(el, {
				sitekey,
				appearance: 'interaction-only',
				callback: (tok: string) => finish(null, tok),
				'error-callback': () => finish(new Error('bot check failed')),
				'before-interactive-callback': () => {
					ask();
					wait(CLICK_WAIT);
				},
			});
		}, finish);
	});
}

/** "Owner · 47 of 50 AI reviews left today", on the owner's page. */
const ownerLine = (d: { left?: number; cap?: number } | null) => (typeof d?.left === 'number' && d.cap ? `Owner · ${d.left} of ${d.cap} AI reviews left today` : '');

/** Asks /api/review (or, on the owner's page, /api/me/review) to rewrite the cards. `say` sets the status line. */
export async function polish(root: HTMLElement, facts: GameFacts, say: (text: string) => void): Promise<void> {
	if (root.closest('[data-owner]')) return polishOwner(root, facts, say);
	const cards = [...root.querySelectorAll<HTMLElement>('.ir-card')];
	const current = () => cards.every((c) => c.isConnected); // a newer analysis replaced these cards
	const config = (await fetch('/api/review')
		.then((r) => (r.ok ? r.json() : null))
		.catch(() => null)) as { enabled?: boolean; siteKey?: string } | null;
	// slow slides stay rule-based: the server checks single moves only
	const sent = facts.positions.filter((p) => !p.slide);
	if (!config?.enabled || !config.siteKey || !sent.length) return say(STATUS.off);
	say(STATUS.working);
	let t: string;
	try {
		t = await token(root.querySelector<HTMLElement>('[data-role="turnstile"]')!, config.siteKey, () => current() && say(STATUS.ask));
	} catch {
		return void (current() && say(STATUS.bot_check));
	}
	const res = await fetch('/api/review', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ side: facts.side, token: t, positions: positionsOf(sent) }) }).catch(() => null);
	await show(res, cards, current, say);
}

type Answer = { provider?: string; reviews?: ({ id: number } & Review)[]; fallback?: string; left?: number; cap?: number } | null;

const positionsOf = (sent: GameFacts['positions']) =>
	sent.map(({ id, fen, played, line, reply, evalBefore, evalAfter, idea, planLines }) => ({ id, fen, played, line, reply, evalBefore, evalAfter, idea, planLines }));

/** The owner's page: signed in by Cloudflare Access, so no Turnstile; the footer adds today's owner reviews left. */
async function polishOwner(root: HTMLElement, facts: GameFacts, say: (text: string) => void): Promise<void> {
	const cards = [...root.querySelectorAll<HTMLElement>('.ir-card')];
	const current = () => cards.every((c) => c.isConnected);
	const config = (await fetch('/api/me/review')
		.then((r) => (r.ok ? r.json() : null))
		.catch(() => null)) as { enabled?: boolean; left?: number; cap?: number } | null;
	const sent = facts.positions.filter((p) => !p.slide);
	const owner = ownerLine(config);
	if (!config?.enabled || !sent.length) return say(STATUS.off);
	if (!config.left) return say(`${STATUS.quota} · ${owner}`);
	say(`${STATUS.working} · ${owner}`);
	const res = await fetch('/api/me/review', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ side: facts.side, positions: positionsOf(sent) }) }).catch(() => null);
	await show(res, cards, current, (text, data) => say([text, ownerLine(data)].filter(Boolean).join(' · ')));
}

/** Puts the checked AI text into its cards; a card that failed the checks keeps its rule-based text. */
async function show(res: Response | null, cards: HTMLElement[], current: () => boolean, say: (text: string, data: Answer) => void) {
	const data = (await res?.json().catch(() => null)) as Answer;
	if (!current()) return;
	if (!data?.reviews) return say(res?.status === 429 ? STATUS.quota : (STATUS[data?.fallback ?? ''] ?? STATUS.other), data);
	let filled = 0;
	for (const r of data.reviews) {
		const card = cards.find((c) => c.dataset.id === String(r.id));
		if (card) (fillReview(card, r), filled++);
	}
	// a card that failed the checks (or a slow slide, never sent) keeps its rule-based text
	say(`AI text on ${filled} of ${cards.length} cards${data.provider ? ` (${data.provider})` : ''} · every move checked by code`, data);
}
