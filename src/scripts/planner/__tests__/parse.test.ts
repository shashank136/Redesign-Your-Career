import { describe, expect, it } from 'vitest';
import { parseTask } from '../parse';

describe('parseTask', () => {
	it('reads minute, hour and decimal-hour estimates', () => {
		expect(parseTask('Fix test ~45m')).toEqual({ text: 'Fix test', estMin: 45 });
		expect(parseTask('Read ~1h')).toEqual({ text: 'Read', estMin: 60 });
		expect(parseTask('Deep work ~1.5h')).toEqual({ text: 'Deep work', estMin: 90 });
		expect(parseTask('Email ~20')).toEqual({ text: 'Email', estMin: 20 });
		expect(parseTask('Plan ~2HRS')).toEqual({ text: 'Plan', estMin: 120 });
		expect(parseTask('Chat ~10 min')).toEqual({ text: 'Chat', estMin: 10 });
	});
	it('has no estimate when none is given', () => {
		expect(parseTask('Call mom')).toEqual({ text: 'Call mom', estMin: 0 });
		expect(parseTask('Compare A ~ B')).toEqual({ text: 'Compare A ~ B', estMin: 0 });
	});
	it('rejects empty text', () => {
		expect(parseTask('   ')).toBeNull();
		expect(parseTask('~30m')).toBeNull();
	});
	it('truncates long text to 140 characters', () => {
		expect(parseTask('x'.repeat(300))?.text).toHaveLength(140);
	});
	it('caps absurd estimates at 24 hours', () => {
		expect(parseTask('Forever ~999h')?.estMin).toBe(1440);
	});
});
