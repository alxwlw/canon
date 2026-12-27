import { describe, expect, test } from 'bun:test';

import { excess } from './testkit-calls.ts';

// Сравнение прав вызывающего и вызываемого: на нём держатся проверки прав в product-calls.test.ts.
describe('excess: уровни прав', () => {
	test('{} — none, read-all — read, write-all — write', () => {
		expect(excess({}, { contents: 'read' })).toEqual(['contents']);
		expect(excess('read-all', { contents: 'read' })).toEqual([]);
		expect(excess('read-all', { contents: 'write' })).toEqual(['contents']);
		expect(excess('write-all', { 'id-token': 'write', contents: 'read' })).toEqual([]);
		expect(excess('write-all', 'read-all')).toEqual([]);
		expect(excess({ contents: 'write' }, 'read-all')).toContain('actions');
		expect(excess({ contents: 'read' }, 'write-all')).toContain('contents');
		expect(excess({ contents: 'read' }, { contents: 'none' })).toEqual([]);
	});

	test('пустые permissions: у вызывающего нет ничего, в read-all — все четырнадцать прав', () => {
		expect(excess(null, { contents: 'read' })).toStrictEqual(['contents']);
		expect(excess({}, 'read-all')).toHaveLength(14);
		// none не просит ничего.
		expect(excess({}, { packages: 'none' })).toStrictEqual([]);
	});
});
