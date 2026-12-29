import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { git } from '@alxwlw/stack-engine/internal/testkit.ts';
import { describe, expect, test } from 'bun:test';

import { OWNER_PACKAGE } from './testkit-owner.ts';

// Пакет канона называется @alxwlw/canon. Прежнее имя в файле канона не красит `check` у потребителя, а каждую
// следующую рассылку роняет на `bunx` пакета, выпуски которого под этим именем кончились.
const ROOT = join(OWNER_PACKAGE, '..', '..');
const SELF = 'packages/canon/src/owner-former-name.test.ts';
// Имя собрано из частей: сторож не должен быть собственной находкой.
const FORMER = ['@alxwlw', 'stack'].join('/');

// CHANGELOG — история, changeset называет прежнее имя и уходит в CHANGELOG, lock пишет pnpm.
const SKIPPED = /(?:^|\/)(?:CHANGELOG\.md|pnpm-lock\.yaml)$|^\.changeset\/[^/]+\.md$/;
const FILES = git(ROOT, 'ls-files')
	.split('\n')
	.filter((f) => f !== '' && f !== SELF && !SKIPPED.test(f));

// Движок (имя с суффиксом) и адрес репозитория (без `@` перед ним) — не находки.
function findings(file: string, text: string): string[] {
	return text
		.split('\n')
		.flatMap((line, i) =>
			/(?<![\w@-])@alxwlw\/stack(?![\w-])/.test(line) ? [`${file}:${i + 1}`] : [],
		);
}

describe('прежнее имя пакета', () => {
	test('обход видит файлы канона, настройки и документы', () => {
		expect(FILES).toContain('packages/canon/canon/files/workflow-stack-sync.yml');
		expect(FILES).toContain('packages/canon/canon/settings.json');
		expect(FILES).toContain('README.md');
		expect(FILES).toContain('docs/release.md');
	});

	test('ловит прежнее имя и не ловит движок', () => {
		expect(
			findings(
				'x',
				[
					`package: '${FORMER}'`,
					`bunx ${FORMER}@1.2.3`,
					`node_modules/${FORMER}/schema.json`,
					`npmjs.com/package/${FORMER}`,
					`${FORMER}-engine`,
					`node_modules/${FORMER}-engine/src/x.ts`,
					'alxwlw/stack/.github/workflows/sync.yml@v1',
					'@alxwlw/canon',
				].join('\n'),
			),
		).toStrictEqual(['x:1', 'x:2', 'x:3', 'x:4']);
	});

	test('прежнего имени пакета в репозитории нет', () => {
		expect(FILES.flatMap((f) => findings(f, readFileSync(join(ROOT, f), 'utf8')))).toStrictEqual(
			[],
		);
	});
});
