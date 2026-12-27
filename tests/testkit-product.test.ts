import { join } from 'node:path';

import { repoDir } from '@alxwlw/stack-engine/internal/testkit.ts';
import { describe, expect, test } from 'bun:test';

import { productDir, readProduct } from './testkit-product.ts';

const CHECK = '.github/workflows/check.yml';
const product = () => repoDir({ [CHECK]: 'name: check\n' });

describe('productDir', () => {
	test('переменной нет и это не Actions — null', () => {
		expect(productDir({})).toBeNull();
	});

	test.each<[string, Record<string, string>]>([
		['переменной нет в Actions', { GITHUB_ACTIONS: 'true' }],
		// Так выглядит упавший scripts/product.sh в строке test из .claude/verify.json.
		['переменная пуста вне Actions', { STACK_PRODUCT_DIR: '' }],
		['переменная пуста в Actions', { STACK_PRODUCT_DIR: '', GITHUB_ACTIONS: 'true' }],
	])('%s — исключение, называет scripts/product.sh', (_name, env) => {
		expect(() => productDir(env)).toThrow('STACK_PRODUCT_DIR is not set: see scripts/product.sh');
	});

	test('каталог без check.yml — исключение с путём', () => {
		const dir = repoDir({});
		expect(() => productDir({ STACK_PRODUCT_DIR: dir })).toThrow(join(dir, CHECK));
	});

	test('годный каталог — он сам', () => {
		const dir = product();
		expect(productDir({ STACK_PRODUCT_DIR: dir, GITHUB_ACTIONS: 'true' })).toBe(dir);
	});
});

describe('readProduct', () => {
	test('текст файла из каталога продукта', () => {
		expect(readProduct(CHECK, { STACK_PRODUCT_DIR: product() })).toBe('name: check\n');
	});

	test.each<[string, Record<string, string>, string]>([
		['ref по умолчанию', {}, 'v1'],
		['ref из STACK_PRODUCT_REF', { STACK_PRODUCT_REF: 'v2' }, 'v2'],
	])('нет файла — исключение с путём и %s', (_name, env, ref) => {
		expect(() =>
			readProduct('.github/workflows/gone.yml', { ...env, STACK_PRODUCT_DIR: product() }),
		).toThrow(`alxwlw/stack@${ref}: не читается .github/workflows/gone.yml`);
	});

	test('переменной нет вне Actions — исключение с путём файла, а не пустой текст', () => {
		expect(() => readProduct(CHECK, {})).toThrow(`${CHECK}: STACK_PRODUCT_DIR is not set`);
	});
});
