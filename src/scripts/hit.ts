// The site's own page-view counter (see src/lib/hits.ts). Counts a view once the page has been visible for 3 seconds,
// then reports how long it stayed visible each time it is hidden. Skips the owner's area, automated browsers and pages
// marked data-count="off" (the 404). Sends no cookies of its own and stores nothing on the device.
const MIN_MS = 3000;

if (!/^\/me(\/|$)/.test(location.pathname) && !navigator.webdriver && document.body.dataset.count !== 'off') {
	const id = crypto.randomUUID();
	const send = (body: object) => navigator.sendBeacon('/api/hit', JSON.stringify(body));
	const ref = (() => {
		try {
			const host = new URL(document.referrer).hostname;
			return host === location.hostname ? '' : host;
		} catch {
			return '';
		}
	})();
	let shownMs = 0;
	let since: number | null = null;
	let counted = false;
	let timer = 0;
	const visibleMs = () => shownMs + (since === null ? 0 : performance.now() - since);
	const countLater = () => {
		if (counted) return;
		clearTimeout(timer);
		timer = window.setTimeout(() => {
			if (counted || visibleMs() < MIN_MS) return;
			counted = true;
			send({ t: 'v', id, path: location.pathname, ref });
		}, MIN_MS - visibleMs());
	};
	const shown = () => {
		if (since === null) since = performance.now();
		countLater();
	};
	const hidden = () => {
		clearTimeout(timer);
		if (since !== null) shownMs += performance.now() - since;
		since = null;
		if (counted) send({ t: 'l', id, s: Math.round(shownMs / 1000) });
	};
	document.addEventListener('visibilitychange', () => (document.visibilityState === 'visible' ? shown() : hidden()));
	addEventListener('pagehide', hidden);
	addEventListener('pageshow', (e) => e.persisted && shown());
	if (document.visibilityState === 'visible') shown();
}
