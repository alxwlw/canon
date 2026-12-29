// Страница пакета на npm собирается из самого пакета: README.md рядом с package.json, `description`, `keywords`
// и `repository`. Корневой README туда не попадает — без этой проверки `@alxwlw/canon` и движок вышли с пустыми
// страницами.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { releasePackages } from '@alxwlw/stack-engine/internal/release.ts';
import { describe, expect, test } from 'bun:test';

const ROOT = join(import.meta.dir, '..');
const PUBLISHED = releasePackages(ROOT).filter((p) => p.published);

interface Manifest {
	description?: unknown;
	keywords?: unknown;
	repository?: unknown;
}

test('есть что проверять', () => {
	expect(PUBLISHED.length).toBeGreaterThan(0);
});

test('страница @alxwlw/canon ведёт в руководство этого репозитория', () => {
	expect(readFileSync(join(ROOT, 'packages', 'canon', 'README.md'), 'utf8')).toContain(
		'[Full guide](https://github.com/alxwlw/canon#readme)',
	);
});

test('страница @alxwlw/canon ведёт на страницы canon сайта', () => {
	expect(readFileSync(join(ROOT, 'packages', 'canon', 'README.md'), 'utf8')).toContain(
		'[Site](https://alxwlw.com/docs/canon)',
	);
});

describe.each(PUBLISHED.map((p) => [p.name, p.dir] as const))('%s', (name, dir) => {
	const path = (file: string) => join(ROOT, 'packages', dir, file);
	const manifest = JSON.parse(readFileSync(path('package.json'), 'utf8')) as Manifest;

	test('README.md начинается с имени пакета', () => {
		expect(existsSync(path('README.md'))).toBe(true);
		expect(readFileSync(path('README.md'), 'utf8').split('\n')[0]).toBe(`# ${name}`);
	});

	test('description непустой', () => {
		expect(manifest.description).toBeString();
		expect(manifest.description).not.toBe('');
	});

	test('keywords — непустые строки без повторов', () => {
		const keywords = manifest.keywords as string[];
		expect(keywords).toBeArray();
		expect(keywords.length).toBeGreaterThan(0);
		expect(keywords.filter((k) => typeof k !== 'string' || k.trim() === '')).toEqual([]);
		expect(new Set(keywords).size).toBe(keywords.length);
	});

	// npm сверяет адрес с репозиторием, из которого идёт публикация с --provenance, и иначе отказывает.
	test('repository называет репозиторий канона и каталог пакета', () => {
		expect(manifest.repository).toStrictEqual({
			type: 'git',
			url: 'git+https://github.com/alxwlw/canon.git',
			directory: `packages/${dir}`,
		});
	});
});
