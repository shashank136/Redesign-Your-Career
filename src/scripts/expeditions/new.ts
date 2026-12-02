// The "start an expedition" form: routine rows, today's date as the default start, and the request to the server.
const form = document.querySelector<HTMLFormElement>('#xp-new');
if (form) {
	const rows = form.querySelector<HTMLElement>('#xp-routine')!;
	const msg = form.querySelector<HTMLElement>('#xp-msg')!;
	const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement;

	const d = new Date();
	field('startDate').value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

	const addRow = (when = '', what = '', minutes = '') => {
		if (rows.children.length >= 7) return;
		const row = document.createElement('div');
		row.className = 'xp-row';
		row.innerHTML = `<input type="text" aria-label="When" placeholder="When (Mon, Wed, Fri)" maxlength="40"><input type="text" aria-label="What" placeholder="What you do" maxlength="80"><input type="number" aria-label="Minutes" placeholder="min" min="5" max="480"><button type="button" class="xp-btn" aria-label="Remove this row">×</button>`;
		const [a, b, c] = [...row.querySelectorAll('input')] as HTMLInputElement[];
		a!.value = when;
		b!.value = what;
		c!.value = minutes;
		row.querySelector('button')!.addEventListener('click', () => row.remove());
		rows.append(row);
	};
	addRow();
	form.querySelector('#xp-add-row')!.addEventListener('click', () => addRow());

	form.addEventListener('submit', async (e) => {
		e.preventDefault();
		msg.textContent = '';
		const routine = [...rows.children]
			.map((r) => [...r.querySelectorAll('input')].map((i) => (i as HTMLInputElement).value.trim()))
			.filter(([, what]) => what)
			.map(([when, what, minutes]) => ({ when, what, minutes: Number(minutes) }));
		const metricName = field('metricName').value.trim();
		const num = (n: string) => (field(n).value === '' ? null : Number(field(n).value));
		const body = {
			track: form.querySelector<HTMLInputElement>('input[name="track"]:checked')?.value,
			title: field('title').value,
			goal: field('goal').value,
			why: field('why').value,
			startDate: field('startDate').value,
			months: Number(field('months').value),
			routine,
			metric: metricName ? { name: metricName, unit: field('metricUnit').value, start: num('metricStart'), target: num('metricTarget') } : null,
		};
		const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
		button.disabled = true;
		try {
			const res = await fetch('/api/me/expeditions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), credentials: 'same-origin' });
			const data = (await res.json().catch(() => ({}))) as { slug?: string; message?: string; error?: string };
			if (res.status === 201) return void (location.href = '/me/expeditions/');
			msg.textContent = data.message ?? data.error ?? 'Something went wrong. Try again.';
		} catch {
			msg.textContent = "Couldn't reach the server. Check your connection and try again.";
		}
		button.disabled = false;
	});
}

export {};
