// Entry of the signed-in Defog page (/me/defog/): the same page and browser copy as /defog/, synced with the account.
import { startDefog } from './app';
import { initDownload } from './download';
import { initFocus } from './focus';
import { initJump } from './jump';
import { initMonth } from './month';
import { createDefogStore } from './pages';
import { startSync, type SyncStatus } from './sync';
import { $ } from '../planner/ui';

const store = createDefogStore();
// The signed-in planner opens any day (?day=), so "Plan tomorrow" goes straight to tomorrow's page.
const page = startDefog(store, { planHref: (tomorrow) => `/me/planner/?day=${tomorrow}` });
initDownload(store, page, initJump(store, page));
initMonth(store, page);
initFocus(page);

const status = $('#df-status');
const TEXT: Record<Exclude<SyncStatus, 'signin'>, string> = {
	syncing: 'Saved · syncing…',
	synced: 'Saved · synced to your account',
	offline: 'Saved on this device · will sync when back online',
	error: "Saved on this device · some pages couldn't sync",
};
startSync(store, page, (s) => {
	if (s !== 'signin') return void (status.textContent = TEXT[s]);
	const a = document.createElement('a');
	a.href = location.pathname;
	a.textContent = 'Sign in again to sync';
	status.replaceChildren('Saved on this device · ', a);
});
