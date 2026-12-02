// Place any global data in this file.
// You can import this data from anywhere in your site by using the `import` keyword.

export const SITE_TITLE = 'The Mindtrail';
export const SITE_DESCRIPTION = "An engineer's notes on learning, building, and growing.";


/** Issue line shown in the header and on the cover: "No. 04 · Dec 2026". The month follows the build date, so it never goes stale. */
export const ISSUE_NUMBER = '04';
export const issueDate = (now = new Date()): string =>
	now.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
