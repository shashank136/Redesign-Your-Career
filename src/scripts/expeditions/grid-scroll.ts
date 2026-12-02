// On a phone the year grid scrolls sideways inside its box: start at the current week.
document.querySelectorAll<HTMLElement>('.xg[data-scroll]').forEach((g) => {
	const scroller = g.querySelector<HTMLElement>('.xg-scroll');
	const col = Number(g.dataset.scroll ?? 0);
	if (!scroller || !col) return;
	const step = parseFloat(getComputedStyle(g).getPropertyValue('--step')) || 17;
	scroller.scrollLeft = Math.max(0, col * step - scroller.clientWidth / 2);
});

export {};
