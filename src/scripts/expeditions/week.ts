// The weekly log: drafts save themselves a couple of seconds after you stop typing; "Save week" marks it saved.
const root = document.querySelector<HTMLElement>('.xp[data-week]');
const form = document.querySelector<HTMLFormElement>('#wk-form');
if (root && form) {
	const url = `/api/me/expeditions/${root.dataset.slug}/week/${root.dataset.week}`;
	const status = document.querySelector<HTMLElement>('#wk-status')!;
	const msg = document.querySelector<HTMLElement>('#wk-msg')!;
	const metric = document.querySelector<HTMLInputElement>('#wk-metric');
	let saved = root.dataset.status === 'saved';
	let timer: ReturnType<typeof setTimeout> | undefined;
	let busy = false;

	const value = (name: string) => (form.elements.namedItem(name) as HTMLTextAreaElement | HTMLInputElement).value;
	const body = (state: 'draft' | 'saved') => ({
		did: value('did'),
		slipped: value('slipped'),
		worked: value('worked'),
		lesson: value('lesson'),
		nextFocus: [...form.querySelectorAll<HTMLInputElement>('input[name="focus"]')].map((i) => i.value.trim()).filter(Boolean),
		metricValue: metric && metric.value !== '' ? Number(metric.value) : null,
		hidden: (form.elements.namedItem('hidden') as HTMLInputElement).checked,
		status: state,
	});

	async function save(state: 'draft' | 'saved') {
		if (busy) return;
		busy = true;
		clearTimeout(timer);
		msg.textContent = '';
		status.textContent = 'Saving…';
		try {
			const res = await fetch(url, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body(state)), credentials: 'same-origin' });
			const data = (await res.json().catch(() => ({}))) as { error?: string };
			if (!res.ok) throw new Error(data.error ?? 'Could not save.');
			if (state === 'saved') saved = true;
			status.textContent = saved ? 'Saved' : 'Draft saved';
		} catch (e) {
			status.textContent = 'Not saved';
			msg.textContent = e instanceof Error && e.message !== 'Failed to fetch' ? e.message : "Couldn't reach the server. Your text is still here; try again.";
		} finally {
			busy = false;
		}
	}

	// autosave keeps a saved week saved; a new week stays a draft until "Save week"
	const queue = () => {
		status.textContent = 'Editing…';
		clearTimeout(timer);
		timer = setTimeout(() => void save(saved ? 'saved' : 'draft'), 2000);
	};
	form.addEventListener('input', queue);
	metric?.addEventListener('input', queue);
	document.querySelector('#wk-draft')!.addEventListener('click', () => void save(saved ? 'saved' : 'draft'));
	document.querySelector('#wk-save')!.addEventListener('click', () => void save('saved'));
	addEventListener('beforeunload', (e) => {
		if (timer) e.preventDefault();
	});
}

export {};
