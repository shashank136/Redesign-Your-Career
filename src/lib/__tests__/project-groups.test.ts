import { describe, expect, it } from 'vitest';
import { audienceOf, groupProjects } from '../project-groups';

const p = (status: 'idea' | 'building' | 'live' | 'paused', audience?: 'use' | 'follow') => ({ data: { status, audience } });

describe('groupProjects', () => {
	it('puts live projects under "use" and the rest under "follow" by default', () => {
		expect(audienceOf(p('live'))).toBe('use');
		expect(audienceOf(p('building'))).toBe('follow');
		expect(audienceOf(p('idea'))).toBe('follow');
	});
	it('lets the audience field override the status', () => {
		expect(audienceOf(p('live', 'follow'))).toBe('follow');
		expect(audienceOf(p('building', 'use'))).toBe('use');
	});
	it('numbers only the groups that have projects', () => {
		const only = groupProjects([p('building')]);
		expect(only.map((g) => [g.num, g.key])).toEqual([['01', 'follow']]);
		const both = groupProjects([p('live'), p('building'), p('paused')]);
		expect(both.map((g) => [g.num, g.key, g.items.length])).toEqual([['01', 'use', 1], ['02', 'follow', 2]]);
	});
});
