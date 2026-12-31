import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { ROOT } from '@alxwlw/stack-engine/internal/testkit.ts';
import { cyrillicLines as findings } from '@alxwlw/stack-engine/internal/testkit-language.ts';
import { expect, test } from 'bun:test';

import { ownWorkflows } from './testkit-calls.ts';

// Сторож языка репозитория: README.md, SECURITY.md, документы docs/ и свои workflow написаны по-английски. Находка —
// `файл:строка`, исключений нет. Пакеты канона смотрит packages/canon/src/owner-language.test.ts.
const read = (file: string): string => readFileSync(join(ROOT, file), 'utf8');

const files = [
	'README.md',
	'SECURITY.md',
	...new Bun.Glob('docs/**/*.md').scanSync({ cwd: ROOT }),
	...ownWorkflows().keys(),
];

// Список не должен молча опустеть: по файлу из каждого источника и все workflow.
test('сторож видит README, документы и свои workflow', () => {
	for (const want of [
		'README.md',
		'SECURITY.md',
		'docs/release.md',
		'.github/workflows/ci.yml',
		'.github/workflows/github-release.yml',
		'.github/workflows/publish.yml',
		'.github/workflows/renovate-self.yml',
		'.github/workflows/rollout.yml',
		'.github/workflows/site-docs.yml',
	]) {
		expect(files).toContain(want);
	}
});

test('сторож находит кириллицу в дописанной строке копии файла и называет её номер', () => {
	const file = 'docs/release.md';
	const text = read(file);
	expect(findings(file, text)).toStrictEqual([]);
	// Файл кончается переводом строки: дописанное встаёт последней строкой копии.
	const last = text.split('\n').length;
	expect(findings(file, `${text}строка`)).toStrictEqual([`${file}:${last}`]);
});

test('в README, SECURITY, документах и своих workflow нет кириллицы', () => {
	expect(files.flatMap((file) => findings(file, read(file)))).toStrictEqual([]);
});
