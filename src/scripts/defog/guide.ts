// First visit to /defog/: one short note above the page, in the planner guide's colours, until it is dismissed.
// The dismissal is remembered under mindtrail.defog.guide.v1 (like the planner's mindtrail.planner.guide.v1).
import { $ } from '../planner/ui';

export const GUIDE_KEY = 'mindtrail.defog.guide.v1';

export function initGuide(): void {
	const note = $('#df-guide');
	try {
		if (localStorage.getItem(GUIDE_KEY) === 'done') return;
	} catch {
		/* storage blocked: show it, and it can still be closed for this visit */
	}
	note.hidden = false;
	$('#df-guide-ok', note).addEventListener('click', () => {
		note.hidden = true;
		try {
			localStorage.setItem(GUIDE_KEY, 'done');
		} catch {
			/* nothing more to do */
		}
		$('#df-text').focus();
	});
}
