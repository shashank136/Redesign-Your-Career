import { describe, expect, it } from 'vitest';
import { crc32, makeZip } from '../zip';
import { readZip } from './zip-reader';

describe('crc32', () => {
	it('matches the standard check value', () => {
		expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
		expect(crc32(new Uint8Array())).toBe(0);
	});
});

describe('makeZip', () => {
	it('round-trips files, folders, unicode names, empty files and multi-line text', () => {
		const files = [
			{ path: 'README.md', data: '# Hello\n' },
			{ path: 'planner/2026-12-01.md', data: 'line one\nline two\n— ✓ ★\n' },
			{ path: 'expeditions/café-run/index.md', data: '' },
			{ path: 'data.json', data: new TextEncoder().encode('{"a":1}') },
		];
		const read = readZip(makeZip(files));
		expect([...read.keys()]).toEqual(files.map((f) => f.path));
		expect(read.get('planner/2026-12-01.md')).toBe('line one\nline two\n— ✓ ★\n');
		expect(read.get('expeditions/café-run/index.md')).toBe('');
		expect(read.get('data.json')).toBe('{"a":1}');
	});
	it('handles a big file and many files', () => {
		const big = 'x'.repeat(3_000_000);
		const many = Array.from({ length: 500 }, (_, i) => ({ path: `f/${i}.txt`, data: `file ${i}` }));
		const read = readZip(makeZip([{ path: 'big.txt', data: big }, ...many]));
		expect(read.get('big.txt')?.length).toBe(3_000_000);
		expect(read.size).toBe(501);
		expect(read.get('f/499.txt')).toBe('file 499');
	});
	it('rejects duplicate paths', () => {
		expect(() => makeZip([{ path: 'a', data: '1' }, { path: 'a', data: '2' }])).toThrow(/duplicate/);
	});
	it('works with an empty list', () => {
		expect(readZip(makeZip([])).size).toBe(0);
	});
});
