import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { knownGroups, selectEntries } from '@alxwlw/stack-engine/internal/canon.ts';
import { checkRepo, syncRepo } from '@alxwlw/stack-engine/internal/check.ts';
import { readStackConfig, type StackConfig } from '@alxwlw/stack-engine/internal/config.ts';
import { markdownlintTool } from '@alxwlw/stack-engine/internal/guardrails-markdownlint.ts';
import { BARE, git, gitRepo, isolateGitConfig } from '@alxwlw/stack-engine/internal/testkit.ts';
import { parts, walkReal } from '@alxwlw/stack-engine/internal/testkit-walk.ts';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { parse as parseJsonc } from 'jsonc-parser';

import { loadCanon, OWNER_CANON, OWNER_SOURCE } from './testkit-owner.ts';

// Блок канона о стеке и стиле в файле агентов репозитория: запись манифеста, что утверждает его текст, и что он
// не красит проверки репозитория, в котором появился.

const REPO = join(import.meta.dir, '..', '..', '..');
const OXFMT_BIN = join(REPO, 'node_modules', '.bin', 'oxfmt');

const configOf = (profile: StackConfig['profile'], groups: string[] = []): StackConfig => ({
	profile,
	with: groups,
	exceptions: [],
});

const blocks = (cfg: StackConfig) =>
	selectEntries(OWNER_SOURCE, cfg).filter((e) => e.strategy === 'block');

const text = (): string => readFileSync(join(OWNER_CANON.dir, 'files', 'agents.md'), 'utf8');

test('блок получают node и contracts без групп, infra — нет; dest — CLAUDE.md', () => {
	for (const profile of ['node', 'contracts'] as const) {
		expect(
			blocks(configOf(profile)).map(({ src, dest, satisfiedBy, group }) => ({
				src,
				dest,
				satisfiedBy,
				group,
			})),
		).toStrictEqual([
			{ src: 'files/agents.md', dest: 'CLAUDE.md', satisfiedBy: ['AGENTS.md'], group: undefined },
		]);
	}
	expect(blocks(configOf('infra'))).toStrictEqual([]);
});

describe('текст блока', () => {
	// Всё, что в тексте стоит в обратных кавычках и похоже на имя файла.
	const fileNames = (): string[] =>
		[
			...new Set(
				[...text().matchAll(/`([^`]+)`/g)]
					.map((m) => m[1] ?? '')
					.filter((t) => /^\.[\w.-]+$|\.(?:ya?ml|jsonc?)$|\*$/.test(t)),
			),
		].toSorted();

	test('не длиннее 30 строк', () => {
		expect(text().trimEnd().split('\n').length).toBeLessThanOrEqual(30);
	});

	test('названные файлы — файлы канона обоих профилей или файлы репозитория', () => {
		expect(fileNames()).toStrictEqual([
			'.editorconfig',
			'.oxfmtrc.jsonc',
			'.prototools',
			'.stack.jsonc',
			'pnpm-workspace.yaml',
			'stack-*',
		]);
		// Файлы репозитория: настройки канона и workspace pnpm.
		expect(OWNER_SOURCE.settings.configFile).toBe('.stack.jsonc');
		for (const profile of ['node', 'contracts'] as const) {
			const owned = selectEntries(OWNER_SOURCE, configOf(profile))
				.filter((e) => e.strategy === undefined || e.strategy === 'verbatim')
				.map((e) => e.dest);
			for (const name of ['.editorconfig', '.oxfmtrc.jsonc', '.prototools']) {
				expect(owned).toContain(name);
			}
			// «the `stack-*` workflows» — это все workflow канона с таким именем, и sync пишет их целиком.
			const stack = owned.filter((d) => new Bun.Glob('.github/workflows/stack-*').match(d));
			expect(stack.toSorted()).toStrictEqual([
				'.github/workflows/stack-check.yml',
				'.github/workflows/stack-sync.yml',
			]);
		}
	});

	test('названные каталоги есть в canon/catalogs.json, libs — группа для with', () => {
		const catalogs = JSON.parse(
			readFileSync(join(OWNER_CANON.dir, 'catalogs.json'), 'utf8'),
		) as Record<string, unknown>;
		expect(Object.keys(catalogs).toSorted()).toStrictEqual(['dev', 'libs']);
		expect(text()).toContain('`dev` catalog');
		expect(text()).toContain('`libs` when `with`');
		expect(knownGroups(OWNER_SOURCE)).toContain('libs');
	});

	test('за «не пиши any» и «жди промис» стоят правила пресета oxlint', () => {
		const preset = parseJsonc(
			readFileSync(join(REPO, 'packages', 'oxlint-config', 'base.jsonc'), 'utf8'),
		) as { rules: Record<string, unknown> };
		expect(preset.rules['typescript/no-explicit-any']).toBe('error');
		expect(preset.rules['typescript/no-floating-promises']).toStrictEqual([
			'error',
			{ ignoreVoid: true },
		]);
	});
});

describe('репозиторий после sync', () => {
	const TIMEOUT = 30_000;
	const dirs: string[] = [];
	let restoreGit = (): void => {};
	beforeAll(() => {
		restoreGit = isolateGitConfig();
	});
	afterAll(() => {
		restoreGit();
		for (const d of dirs) rmSync(d, { recursive: true, force: true });
	});

	// Репозиторий без файлов агентов: CLAUDE.md в нём пишет sync.
	function synced(groups: string[] = ['guardrails']): string {
		const { dir, remote } = gitRepo({
			...BARE,
			'.stack.jsonc': `${JSON.stringify({ profile: 'node', with: groups })}\n`,
		});
		dirs.push(dir, remote);
		const cfg = readStackConfig(dir, OWNER_SOURCE.settings);
		syncRepo(dir, loadCanon(cfg), cfg.exceptions);
		expect(readFileSync(join(dir, 'CLAUDE.md'), 'utf8')).toContain('## Shared toolchain');
		return dir;
	}

	test(
		'отказ после sync: рядом со свежим блоком исключение лишнее, без блока — действует',
		() => {
			// Без guardrails: checkRepo здесь идёт без портов инструментов.
			const dir = synced([]);
			const cfg = readStackConfig(dir, OWNER_SOURCE.settings);
			const exceptions = [{ file: 'CLAUDE.md', reason: 'свои инструкции' }];
			const open = () =>
				checkRepo(dir, loadCanon(cfg), exceptions)
					.findings.filter((f) => !f.suppressedBy)
					.map((f) => f.code);
			expect(open()).toStrictEqual(['stale-exception']);
			writeFileSync(join(dir, 'CLAUDE.md'), '# Own\n');
			expect(open()).toStrictEqual([]);
		},
		TIMEOUT,
	);

	test(
		'markdownlint с конфигом канона не находит в CLAUDE.md ничего',
		() => {
			const dir = synced();
			// Контроль: соседний файл с ошибкой раннер видит.
			writeFileSync(join(dir, 'control.md'), '# T\n\n```\nx\n```\n');
			git(dir, 'add', '-A');
			git(dir, 'commit', '-m', 'sync');
			const [tool] = parts(walkReal([markdownlintTool], dir).out).tools;
			const part = tool?.part;
			if (part === undefined || !('version' in part)) throw new Error(JSON.stringify(part));
			expect(part.files).toBe(2);
			expect(part.violations.map((v) => `${v.rule} ${v.path}:${v.line}`)).toStrictEqual([
				'MD040 control.md:3',
			]);
		},
		TIMEOUT,
	);

	test(
		'oxfmt с конфигом канона не переписывает CLAUDE.md',
		() => {
			const dir = synced();
			const check = (file: string) =>
				spawnSync(OXFMT_BIN, ['--check', file], { cwd: dir, encoding: 'utf8' }).status;
			// Контроль: неотформатированный markdown oxfmt отклоняет.
			writeFileSync(join(dir, 'control.md'), '# T\n*  a\n');
			expect(check('control.md')).toBe(1);
			expect(check('CLAUDE.md')).toBe(0);
		},
		TIMEOUT,
	);
});
