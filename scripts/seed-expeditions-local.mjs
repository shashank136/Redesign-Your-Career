// Local-only demo Expeditions (three running, two finished, one of them published) for development and screenshots.
// The hobbies and numbers are made up. Refuses any address that is not localhost.
// Usage: `astro dev` running, then `node scripts/seed-expeditions-local.mjs`.
const base = process.argv[2] ?? 'http://localhost:4321';
if (!/^http:\/\/localhost(:\d+)?$/.test(base)) {
	console.error('Refusing to seed anything but http://localhost');
	process.exit(1);
}

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const ago = (days) => ymd(new Date(Date.now() - days * 86_400_000));
const today = ymd(new Date());
const headers = { 'content-type': 'application/json', cookie: `mt_today=${today}` };
const send = async (path, method, body) => {
	const res = await fetch(base + path, { method, headers, body: JSON.stringify(body) });
	if (!res.ok) console.log(method, path, res.status, await res.text());
	return res;
};
// calendar-day arithmetic in UTC, so a daylight-saving change can never repeat or skip a day
const addDays = (day, n) => new Date(new Date(`${day}T00:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);
const monday = (day) => addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));

let s = 11;
const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;

const SPECS = [
	{ title: 'Running 5K', track: 'body', goal: 'Run 5 km without stopping.', start: ago(150), months: 2, p: 0.6, publish: true,
		routine: [{ when: 'Mon, Wed, Fri', what: 'Easy run', minutes: 30 }], metric: { name: 'Longest run', unit: 'km', start: 1, target: 5 }, from: 1, to: 5,
		review: 'I finished. The thing that mattered was running slowly enough to talk.' },
	{ title: 'Guitar basics', track: 'brain', goal: 'Play three songs.', start: ago(140), months: 1, p: 0.3, publish: false },
	{ title: 'Chess', track: 'brain', goal: 'Reach 1400 in 15+5 rapid by fixing one weakness a week.', why: 'Sharper thinking.', start: ago(48), months: 3, p: 0.75,
		routine: [{ when: 'Evenings', what: 'Play one game and review it', minutes: 45 }, { when: 'Weekends', what: 'Puzzles', minutes: 30 }],
		metric: { name: 'Rapid rating', unit: '', start: 1200, target: 1400 }, from: 1212, to: 1268 },
	{ title: 'Swimming', track: 'body', goal: 'Swim 1 km without stopping, three mornings a week.', start: ago(20), months: 2, p: 0.5,
		routine: [{ when: 'Mon, Wed, Fri mornings', what: 'Swim', minutes: 45 }] },
	{ title: 'Freelance site work', track: 'build', goal: 'Land two paying clients for small website builds.', start: ago(55), months: 6, p: 0.6,
		routine: [{ when: 'Weekdays', what: 'Outreach and proposals', minutes: 60 }] },
];
const TEXT = [
	['Practised most days and kept notes.', 'Skipped two sessions when work ran late.', 'Doing it first thing, before anything else.', 'Start small, and start.'],
	['Followed the routine and reviewed what happened.', 'Got distracted on the weekend.', 'A fixed time of day.', 'A short session beats a skipped one.'],
];

for (const [i, spec] of SPECS.entries()) {
	const res = await send('/api/me/expeditions', 'POST', {
		title: spec.title, track: spec.track, goal: spec.goal, why: spec.why ?? '', startDate: spec.start, months: spec.months,
		routine: spec.routine ?? [], metric: spec.metric ?? null,
	});
	const { id, slug } = await res.json();

	// sessions: a done block tagged with the expedition on some days between the start and today
	for (let d = spec.start; d <= today; d = addDays(d, 1)) {
		if (rnd() >= spec.p) continue;
		await send('/api/me/planner/sync', 'POST', {
			day: d, tasks: [],
			blocks: [{ id: `seed-${slug}-${d}`, text: spec.routine?.[0]?.what ?? spec.title, startMin: 540, durMin: 60, updatedAt: Date.now() - 1e6, expeditionId: id, done: true }],
		});
	}

	// a log for every week that is over
	const weeks = [];
	for (let m = monday(spec.start); addDays(m, 6) < today; m = addDays(m, 7)) weeks.push(m);
	const endDay = (() => { const d = new Date(`${spec.start}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + spec.months); return addDays(d.toISOString().slice(0, 10), -1); })();
	const total = Math.round((new Date(`${monday(endDay)}T00:00:00Z`) - new Date(`${monday(spec.start)}T00:00:00Z`)) / 604_800_000) + 1;
	for (const [k, m] of weeks.entries()) {
		if (k + 1 > total || (spec.title === 'Guitar basics' && k > 2) || rnd() < 0.15) continue;
		const t = TEXT[k % 2];
		const metricValue = spec.metric ? Math.round((spec.from + ((spec.to - spec.from) * k) / Math.max(1, weeks.length - 1)) * 10) / 10 : null;
		await send(`/api/me/expeditions/${slug}/week/${k + 1}`, 'PUT', {
			did: t[0], slipped: t[1], worked: t[2], lesson: t[3], nextFocus: ['Keep the same time every day'], metricValue, hidden: k === 1, status: 'saved',
		});
	}
	if (spec.review) await send(`/api/me/expeditions/${slug}/review`, 'PUT', { review: spec.review });
	if (spec.publish) await send(`/api/me/expeditions/${slug}/publish`, 'POST', { publish: true });
	console.log(spec.title, '→', slug);
}
