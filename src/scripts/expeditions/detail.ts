// Controls on an expedition page: publish / unpublish, hide a week, save the final review.
const root = document.querySelector<HTMLElement>('.xp[data-slug]');
if (root) {
	const base = `/api/me/expeditions/${root.dataset.slug}`;
	const msg = document.querySelector<HTMLElement>('#xp-msg');
	const send = async (path: string, method: string, body: unknown) => {
		try {
			const res = await fetch(`${base}${path}`, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), credentials: 'same-origin' });
			const data = (await res.json().catch(() => ({}))) as { error?: string };
			return { ok: res.ok, error: data.error ?? 'Something went wrong.' };
		} catch {
			return { ok: false, error: "Couldn't reach the server. Try again." };
		}
	};

	document.querySelectorAll<HTMLButtonElement>('[data-publish]').forEach((b) =>
		b.addEventListener('click', async () => {
			if (msg) msg.textContent = '';
			const r = await send('/publish', 'POST', { publish: b.dataset.publish === 'true' });
			if (r.ok) location.reload();
			else if (msg) msg.textContent = r.error;
		}),
	);

	document.querySelectorAll<HTMLInputElement>('[data-hide-week]').forEach((c) =>
		c.addEventListener('change', async () => {
			const r = await send('/hidden', 'POST', { week: Number(c.dataset.hideWeek), hidden: c.checked });
			if (!r.ok) {
				c.checked = !c.checked;
				if (msg) msg.textContent = r.error;
			}
		}),
	);

	// delete: ask once more, then remove it and go back to the wall
	const ask = document.querySelector<HTMLElement>('#xp-del-ask');
	const confirmBox = document.querySelector<HTMLElement>('#xp-del-confirm');
	document.querySelector('#xp-del-start')?.addEventListener('click', () => {
		if (ask) ask.hidden = true;
		if (confirmBox) confirmBox.hidden = false;
	});
	document.querySelector('#xp-del-no')?.addEventListener('click', () => {
		if (ask) ask.hidden = false;
		if (confirmBox) confirmBox.hidden = true;
	});
	document.querySelector<HTMLButtonElement>('#xp-del-yes')?.addEventListener('click', async (e) => {
		const button = e.currentTarget as HTMLButtonElement;
		button.disabled = true;
		const r = await send('', 'DELETE', undefined);
		if (r.ok) return void (location.href = '/me/expeditions/');
		button.disabled = false;
		const out = document.querySelector<HTMLElement>('#xp-del-msg');
		if (out) out.textContent = r.error;
	});

	const save = document.querySelector<HTMLButtonElement>('#xp-review-save');
	const status = document.querySelector<HTMLElement>('#xp-review-status');
	save?.addEventListener('click', async () => {
		const text = document.querySelector<HTMLTextAreaElement>('#xp-review')!.value;
		const r = await send('/review', 'PUT', { review: text });
		if (status) status.textContent = r.ok ? 'Saved' : r.error;
	});
}

export {};
