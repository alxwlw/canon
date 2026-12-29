import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test } from 'bun:test';

import { cliLaunches } from './testkit-owner.ts';

// Сторож стороны канона: имена и вход владельца знает только она (решение 5 плана фазы 4 разделения движка).
// Код функции команды и боевых портов получает окружение, cwd и argv параметрами: прочитанное из процесса
// делает тест в процессе зависимым от места запуска (в GitHub Actions GITHUB_ACTIONS=true меняет группы).
// Любое упоминание процесса: окружение, argv и выход, в том числе через Bun.env и деструктуризацию.
const PROCESS_READ = /\bprocess\b|Bun\.(?:env|argv)/;

test.each(['cli.mjs'])('%s не читает процесс: ни окружения, ни cwd, ни argv, ни выхода', (file) => {
	const text = readFileSync(join(import.meta.dir, file), 'utf8');
	expect(text.match(new RegExp(PROCESS_READ, 'g')) ?? []).toStrictEqual([]);
});

// Вход — два оператора: всё остальное, включая чтение процесса, делают start.mjs и main.ts движка.
test('cli.mjs — вход в три строки: shebang node, импорт start и вызов со своим каталогом', () => {
	const lines = readFileSync(join(import.meta.dir, 'cli.mjs'), 'utf8')
		.split('\n')
		.filter((l) => l.trim() !== '');
	expect(lines).toStrictEqual([
		'#!/usr/bin/env node',
		"import { start } from '@alxwlw/stack-engine/start';",
		"await start(new URL('..', import.meta.url));",
	]);
	expect(lines).toHaveLength(3);
});

// Строка 5 приёмки: сквозных запусков cli.mjs мало и они в двух файлах; остальное идёт в процессе. Тесты движка
// запускают процесс входом acme (его считает сторож alxwlw/stack:packages/engine/src/source-guards.test.ts),
// здесь — запуски входа владельца. Сверки в tests/ не запускают его вовсе, так что предел — общий.
test('сквозных запусков cli.mjs — не больше пятнадцати, в двух файлах', () => {
	const files = [...new Bun.Glob('*.test.ts').scanSync(import.meta.dir)].filter(
		(f) => f !== 'owner-guards.test.ts',
	);
	const { launches, aliased } = cliLaunches(import.meta.dir, files);
	expect(aliased).toStrictEqual([]);
	expect(Object.keys(launches).toSorted()).toStrictEqual([
		'owner-cli-guardrails-gitleaks.test.ts',
		'owner-cli.test.ts',
	]);
	expect(Object.values(launches).reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(15);
	const tests = join(import.meta.dir, '..', '..', '..', 'tests');
	const theirs = [...new Bun.Glob('*.ts').scanSync(tests)];
	expect(theirs).toContain('release.test.ts');
	expect(cliLaunches(tests, theirs)).toStrictEqual({ launches: {}, aliased: [] });
});

// Тесты и помощники канона, а с ними tests/ и scripts/, зовут repo-rules через inProcessRepoRules; то же для движка
// держит сторож alxwlw/stack:tests/repo-rules-port.test.ts.
// Динамический импорт читает экспорты пакета и сюда не входит.
test('тесты не импортируют main repo-rules: он зовётся через inProcessRepoRules', () => {
	const root = join(import.meta.dir, '..', '..', '..');
	const files = ['packages/canon/src', 'tests', 'scripts'].flatMap((dir) =>
		[...new Bun.Glob('**/*.ts').scanSync(join(root, dir))].map((f) => `${dir}/${f}`),
	);
	// Список не должен молча опустеть: по файлу из каждого каталога.
	for (const want of [
		'packages/canon/src/testkit-owner.ts',
		'tests/release.test.ts',
		'scripts/doc-links.test.ts',
	]) {
		expect(files).toContain(want);
	}
	const direct = files.filter((f) =>
		new Bun.Transpiler({ loader: 'ts' })
			.scanImports(readFileSync(join(root, f), 'utf8'))
			.some((i) => i.kind === 'import-statement' && i.path === '@alxwlw/repo-rules'),
	);
	expect(direct).toStrictEqual([]);
});

test('раскладка: в пакете канона — вход и тесты канона, в пакете движка — ни одного из них', () => {
	const canon = readdirSync(import.meta.dir).toSorted();
	expect(canon).toContain('cli.mjs');
	expect(
		canon.filter(
			(f) =>
				f !== 'cli.mjs' &&
				!/^owner-.+\.test\.ts$/.test(f) &&
				!/^testkit-owner(?:-acceptance)?\.ts$/.test(f),
		),
	).toStrictEqual([]);
});
