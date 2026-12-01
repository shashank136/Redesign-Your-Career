export type View = 'prioritize' | 'timeblock';

/** "#timeblock" -> "timeblock"; anything unknown or empty -> "prioritize". */
export function parseHash(hash: string): View {
	return hash.replace(/^#/, '') === 'timeblock' ? 'timeblock' : 'prioritize';
}

export function initRouter(onView: (v: View) => void): void {
	const apply = () => {
		const view = parseHash(location.hash);
		for (const v of ['prioritize', 'timeblock'] as const) {
			const section = document.getElementById(`v-${v}`);
			if (section) section.hidden = v !== view;
		}
		document.querySelectorAll<HTMLAnchorElement>('.pl-tabs a').forEach((a) => {
			if (a.getAttribute('href') === `#${view}`) a.setAttribute('aria-current', 'page');
			else a.removeAttribute('aria-current');
		});
		onView(view);
	};
	window.addEventListener('hashchange', apply);
	apply();
}
