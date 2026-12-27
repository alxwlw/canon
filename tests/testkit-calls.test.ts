import { repoDir } from '@alxwlw/stack-engine/internal/testkit.ts';
import { describe, expect, test } from 'bun:test';

import { excess, permissionRequests, WORKFLOWS } from './testkit-calls.ts';
import { describeProduct } from './testkit-product.ts';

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

// Прав джоба у reusable workflow продукта нет, поэтому они проверяются на своей фикстуре.
test('permissionRequests: права workflow и за ними права джобов; джоб без своих прав не входит', () => {
	const dir = repoDir({
		// check.yml — по нему testkit-product узнаёт каталог продукта.
		[`${WORKFLOWS}check.yml`]: 'on: { workflow_call: {} }\n',
		[`${WORKFLOWS}jobs.yml`]: [
			'permissions: { contents: read }',
			'jobs:',
			'  plain: {}',
			'  publish: { permissions: { contents: read, id-token: write } }',
			'',
		].join('\n'),
	});
	expect(permissionRequests('jobs.yml', { STACK_PRODUCT_DIR: dir })).toStrictEqual([
		{ contents: 'read' },
		{ contents: 'read', 'id-token': 'write' },
	]);
});

describeProduct('permissionRequests на workflow продукта', () => {
	test('canon-publish.yml: ровно верхние permissions workflow', () => {
		expect(permissionRequests('canon-publish.yml')).toStrictEqual([
			{ contents: 'read', 'id-token': 'write' },
		]);
	});
});
