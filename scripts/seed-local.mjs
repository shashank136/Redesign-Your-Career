// Local-only demo data for the signed-in planner, for development and screenshots. Never run against the live site:
// it refuses any address that is not localhost. Usage: `astro dev` running, then `node scripts/seed-local.mjs`.
const base = process.argv[2] ?? 'http://localhost:4321';
if (!/^http:\/\/localhost(:\d+)?$/.test(base)) {
	console.error('Refusing to seed anything but http://localhost');
	process.exit(1);
}

const dayOffset = (n) => {
	const d = new Date();
	d.setDate(d.getDate() + n);
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const now = Date.now();
const task = (i, q, text, estMin, over = {}) => ({ id: `seed-${i}`, q, text, estMin, star: false, done: false, createdAt: now - 1e6 + i, updatedAt: now - 1e6 + i, ...over });
const block = (i, text, startMin, durMin, over = {}) => ({ id: `seed-b${i}`, text, startMin, durMin, updatedAt: now - 1e6 + i, ...over });

const days = {
	[dayOffset(-2)]: {
		tasks: [task(1, 'do', 'Review the pull request', 30, { done: true }), task(2, 'plan', 'Outline the next note', 60, { done: true })],
		blocks: [block(1, 'Review the pull request', 540, 60, { taskId: 'seed-1' })],
	},
	[dayOffset(-1)]: {
		tasks: [
			task(3, 'do', 'Fix the flaky test', 45, { star: true, starAt: now - 9e5 }),
			task(4, 'plan', 'Read the caching chapter', 45, { done: true }),
			task(5, 'hand', 'Book the meeting room', 10),
		],
		blocks: [block(3, 'Fix the flaky test', 600, 90, { taskId: 'seed-3' }), block(4, 'Lunch', 750, 60)],
	},
	[dayOffset(0)]: {
		tasks: [
			task(6, 'do', 'Write the weekly summary', 45, { star: true, starAt: now - 8e5 }),
			task(7, 'do', 'Reply to the design review', 30, { star: true, starAt: now - 7e5 }),
			task(8, 'plan', 'Draft the system design note', 90),
			task(9, 'hand', 'Order the new badge', 10),
			task(10, 'drop', 'Reorganize bookmarks', 0),
		],
		blocks: [block(6, 'Write the weekly summary', 540, 90, { taskId: 'seed-6' }), block(7, 'Lunch', 750, 60), block(8, 'Draft the system design note', 840, 120, { taskId: 'seed-8' })],
	},
};

for (const [day, data] of Object.entries(days)) {
	const res = await fetch(`${base}/api/me/planner/sync`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ day, ...data }) });
	console.log(day, res.status);
}
