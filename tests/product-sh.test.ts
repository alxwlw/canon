// scripts/product.sh на локальном bare-репозитории вместо GitHub: url.<bare>.insteadOf в своём global config.
import {
	chmodSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

import { repoDir } from '@alxwlw/stack-engine/internal/testkit.ts';
import { describe, expect, test } from 'bun:test';

const SCRIPT = join(import.meta.dir, '..', 'scripts', 'product.sh');
const URL = 'https://github.com/alxwlw/stack';
const GIT = Bun.which('git') ?? 'git';

// Продукт: bare-репозиторий с одним коммитом, git-обёртка с журналом вызовов и окружение без настроек машины.
function setup() {
	const root = repoDir({});
	const bare = join(root, 'stack.git');
	const work = join(root, 'work');
	const config = join(root, 'gitconfig');
	const log = join(root, 'git.log');
	const bin = join(root, 'bin');
	writeFileSync(
		config,
		`[url "file://${bare}"]\n\tinsteadOf = ${URL}\n[user]\n\tname = ci\n\temail = ci@example.invalid\n`,
	);
	mkdirSync(bin);
	writeFileSync(join(bin, 'git'), `#!/bin/sh\necho "$*" >> '${log}'\nexec '${GIT}' "$@"\n`);
	chmodSync(join(bin, 'git'), 0o755);
	const base = {
		PATH: `${bin}:${process.env.PATH ?? ''}`,
		HOME: join(root, 'home'),
		GIT_CONFIG_GLOBAL: config,
		GIT_CONFIG_SYSTEM: '/dev/null',
	};
	const git = (...args: string[]): string => {
		const r = Bun.spawnSync([GIT, ...args], { cwd: root, env: base });
		if (r.exitCode !== 0) throw new Error(r.stderr.toString());
		return r.stdout.toString().trim();
	};
	git('init', '-q', '--bare', '-b', 'main', bare);
	git('init', '-q', '-b', 'main', work);
	const commit = (text: string): string => {
		writeFileSync(join(work, 'file'), text);
		git('-C', work, 'add', 'file');
		git('-C', work, 'commit', '-q', '-m', text);
		return git('-C', work, 'rev-parse', 'HEAD');
	};
	const push = (...refs: string[]) => git('-C', work, 'push', '-q', '-f', bare, ...refs);
	const run = (env: Record<string, string> = { RUNNER_TEMP: join(root, 'tmp') }) => {
		const r = Bun.spawnSync([SCRIPT], { cwd: root, env: { ...base, ...env } });
		return { status: r.exitCode, stdout: r.stdout.toString(), stderr: r.stderr.toString() };
	};
	// Подкоманды, которые позвал скрипт: clone идёт после `-c …`.
	const calls = (): string[] =>
		(existsSync(log) ? readFileSync(log, 'utf8') : '')
			.split('\n')
			.flatMap((line) => /(?:^| )(ls-remote|clone|rev-parse)(?: |$)/.exec(line)?.[1] ?? []);
	return { root, work, git, commit, push, run, calls };
}

// Аннотированный тег v1 на первом коммите — как у продукта.
function released() {
	const s = setup();
	const sha = s.commit('one');
	s.git('-C', s.work, 'tag', '-a', 'v1', '-m', 'v1');
	s.push('main', 'v1');
	return { ...s, sha, cache: join(s.root, 'tmp', 'alxwlw-stack-product') };
}

test('аннотированный тег: каталог назван коммитом, не объектом тега, и держит его файлы', () => {
	const s = released();
	const r = s.run();
	expect({ status: r.status, stdout: r.stdout }).toStrictEqual({
		status: 0,
		stdout: `${join(s.cache, s.sha)}\n`,
	});
	expect(readFileSync(join(s.cache, s.sha, 'file'), 'utf8')).toBe('one');
	// Временных каталогов клона не осталось.
	expect(readdirSync(s.cache)).toStrictEqual([s.sha]);
});

test('второй вызов не клонирует и печатает тот же каталог', () => {
	const s = released();
	const first = s.run();
	const second = s.run();
	expect(second.stdout).toBe(first.stdout);
	expect(second.status).toBe(0);
	expect(s.calls()).toStrictEqual(['ls-remote', 'clone', 'rev-parse', 'ls-remote']);
});

test('тег передвинут: новый коммит — новый каталог, прежний на месте', () => {
	const s = released();
	s.run();
	const next = s.commit('two');
	s.git('-C', s.work, 'tag', '-f', '-a', 'v1', '-m', 'v1');
	s.push('main', 'v1');
	expect(s.run().stdout).toBe(`${join(s.cache, next)}\n`);
	expect(readFileSync(join(s.cache, next, 'file'), 'utf8')).toBe('two');
	expect(readdirSync(s.cache).toSorted()).toStrictEqual([s.sha, next].toSorted());
});

test('STACK_PRODUCT_REF называет другой тег, лёгкий тег годится', () => {
	const s = released();
	const next = s.commit('two');
	s.git('-C', s.work, 'tag', 'v2');
	s.push('main', 'v2');
	const r = s.run({ RUNNER_TEMP: join(s.root, 'tmp'), STACK_PRODUCT_REF: 'v2' });
	expect(r.stdout).toBe(`${join(s.cache, next)}\n`);
});

describe('каталог без RUNNER_TEMP', () => {
	test('XDG_CACHE_HOME', () => {
		const s = released();
		const xdg = join(s.root, 'xdg');
		expect(s.run({ XDG_CACHE_HOME: xdg }).stdout).toBe(
			`${join(xdg, 'alxwlw-stack-product', s.sha)}\n`,
		);
	});

	test('~/.cache', () => {
		const s = released();
		expect(s.run({}).stdout).toBe(
			`${join(s.root, 'home', '.cache', 'alxwlw-stack-product', s.sha)}\n`,
		);
	});
});

test('нет тега: код не 0, stdout пуст, каталога нет', () => {
	const s = released();
	const r = s.run({ RUNNER_TEMP: join(s.root, 'tmp'), STACK_PRODUCT_REF: 'v9' });
	expect({ status: r.status, stdout: r.stdout }).toStrictEqual({ status: 1, stdout: '' });
	expect(r.stderr).toContain('no tag v9');
	expect(existsSync(s.cache)).toBe(false);
});

test('репозиторий недоступен: код не 0, stdout пуст', () => {
	const s = setup();
	const r = Bun.spawnSync(['mv', join(s.root, 'stack.git'), join(s.root, 'gone.git')]);
	expect(r.exitCode).toBe(0);
	const out = s.run();
	expect({ status: out.status, stdout: out.stdout }).toStrictEqual({ status: 1, stdout: '' });
	expect(out.stderr).toContain('cannot read the tags of');
	expect(out.stderr).not.toContain('no tag');
});

test('тег передвинут между ls-remote и clone: код не 0, каталога с чужим коммитом нет', () => {
	const s = released();
	s.commit('two');
	s.git('-C', s.work, 'tag', '-f', 'moved');
	// Обёртка отвечает на ls-remote прежним коммитом, а клонирует уже другой тег.
	writeFileSync(
		join(s.root, 'bin', 'git'),
		`#!/bin/sh\nif [ "$1" = ls-remote ]; then printf '%s\\trefs/tags/moved\\n' ${s.sha}; exit 0; fi\nexec '${GIT}' "$@"\n`,
	);
	s.push('main', 'moved');
	const r = s.run({ RUNNER_TEMP: join(s.root, 'tmp'), STACK_PRODUCT_REF: 'moved' });
	expect({ status: r.status, stdout: r.stdout }).toStrictEqual({ status: 1, stdout: '' });
	expect(r.stderr).toContain('the tag moved moved from');
	expect(readdirSync(s.cache)).toStrictEqual([]);
});

test('параллельный прогон создал каталог во время клона: внутри него копии не остаётся', () => {
	const s = released();
	const dir = join(s.cache, s.sha);
	writeFileSync(
		join(s.root, 'bin', 'git'),
		`#!/bin/sh\ncase "$*" in *' clone '*) mkdir -p '${dir}'; echo other > '${dir}/file' ;; esac\nexec '${GIT}' "$@"\n`,
	);
	const r = s.run();
	expect({ status: r.status, stdout: r.stdout }).toStrictEqual({ status: 0, stdout: `${dir}\n` });
	expect(readdirSync(dir)).toStrictEqual(['file']);
	expect(readdirSync(s.cache)).toStrictEqual([s.sha]);
});
