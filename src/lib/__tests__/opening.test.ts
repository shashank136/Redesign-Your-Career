import { describe, expect, it } from 'vitest';
import { openingParagraphs } from '../opening';

describe('openingParagraphs', () => {
	const body = `> Goal: be senior early.

  

## 0. Core idea

  

You don't become **senior** by *accumulating* years. See [the plan](/planner/).

  

Senior engineers are good at three things:

1. **Knowing**

Second real paragraph.`;

	it('skips quotes, headings, spacer lines and paragraphs that introduce a list', () => {
		expect(openingParagraphs(body, 1)).toEqual(["You don't become senior by accumulating years. See the plan."]);
	});

	it('returns more when asked and never more than exist', () => {
		expect(openingParagraphs(body, 5)).toEqual(["You don't become senior by accumulating years. See the plan.", 'Second real paragraph.']);
		expect(openingParagraphs('', 2)).toEqual([]);
	});
});
