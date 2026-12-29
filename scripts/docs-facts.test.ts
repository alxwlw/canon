// Утверждения руководства и порядка выпуска, которые переезд из alxwlw/stack мог сделать неправдой: каждое
// сверяется с файлом репозитория, из которого оно следует.
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { releasePackages } from '@alxwlw/stack-engine/internal/release.ts';
import { runStep } from '@alxwlw/stack-engine/internal/testkit-step.ts';
import { expect, test } from 'bun:test';
import JSON5 from 'json5';
import { parse as parseYaml } from 'yaml';

import { anchorsOf } from '../tests/testkit-stack-links.ts';

const ROOT = join(import.meta.dir, '..');
const read = (...path: string[]): string => readFileSync(join(ROOT, ...path), 'utf8');
const README = read('README.md');
const RELEASE = read('docs', 'release.md');

// Текст раздела: от его заголовка до следующего заголовка того же или старшего уровня.
function section(text: string, heading: string): string {
	const level = heading.indexOf(' ');
	const body = text.split(`\n${heading}\n`)[1];
	if (body === undefined) throw new Error(`нет раздела «${heading}»`);
	return body.split(new RegExp(`\\n#{1,${level}} `))[0] ?? '';
}

const paragraphs = (text: string): string[] => text.split(/\n\s*\n/);

// Сайт берёт заголовок страницы продукта из H1: `# stack` назвал бы её так же, как страницу движка.
test('README начинается с имени продукта сайта canon', () => {
	expect(README.split('\n')[0]).toBe('# canon');
});

// Первый экран обоих репозиториев один: эти строки дословно стоят и в README alxwlw/stack.
test('сразу под заголовком README таблица двух репозиториев, дословно', () => {
	const [, blank, ...rest] = README.split('\n');
	expect(blank).toBe('');
	expect(
		rest.slice(0, rest.indexOf('')).map((line) =>
			line
				.split('|')
				.slice(1, -1)
				.map((cell) => cell.trim().replace(/^-+$/, '---')),
		),
	).toStrictEqual([
		['Repository', 'What it is', 'Go there to'],
		['---', '---', '---'],
		[
			'`alxwlw/stack`',
			'the tool: the engine, shared workflows and actions',
			'fix or learn how sync, check and CI work, make your own canon',
		],
		[
			'`alxwlw/canon`',
			"the content: versions, rules and files of the author's repositories",
			'bump a version, change a rule or a shared file',
		],
	]);
});

// Механизмы описаны в alxwlw/stack рядом с кодом: второе их описание здесь разошлось бы с первым.
test('в README нет разделов о механизмах движка и его workflow', () => {
	const titles = [...README.matchAll(/^#{2,3} (.+)$/gm)].map((match) => match[1]);
	expect(titles).toContain('Profiles and groups');
	const moved = ['Gates', 'Service containers', 'Another canon', 'Exceptions', 'Guardrails'];
	expect(titles.filter((title) => moved.includes(title ?? ''))).toStrictEqual([]);
});

// Эти адреса стоят в файлах, уже скопированных потребителям: переименованный раздел оборвал бы их.
test('якоря, на которые ссылаются файлы канона, есть в README', () => {
	const addressed = ['deploy-env.sh', 'healthcheck.mjs'].map((name) => {
		const dir = name === 'deploy-env.sh' ? ['scripts', 'ci'] : ['scripts'];
		const text = read('packages', 'canon', 'canon', 'files', ...dir, name);
		return /https:\/\/github\.com\/alxwlw\/canon#([\w-]+)/.exec(text)?.[1];
	});
	expect(addressed).toStrictEqual(['environment-branch', 'readiness-key']);
	const anchors = anchorsOf(README);
	expect(addressed.filter((anchor) => !anchors.has(anchor ?? ''))).toStrictEqual([]);
	// Второй заголовок с тем же именем получил бы якорь `-1`, а адрес из файлов увёл бы к тому, что выше.
	expect(addressed.filter((anchor) => anchors.has(`${anchor}-1`))).toStrictEqual([]);
});

// Без этих секретов прогоны workflow, записанных первым sync, падают: шаги Quick start обязаны их называть.
test('раздел Quick start называет секреты workflow синхронизации и Renovate', () => {
	const quickStart = section(README, '## Quick start');
	for (const file of ['workflow-stack-sync.yml', 'workflow-renovate.yml']) {
		const workflow = read('packages', 'canon', 'canon', 'files', file);
		const secrets = [...workflow.matchAll(/\$\{\{ *secrets\.(\w+)/g)].map((match) => match[1]);
		expect(secrets.length).toBeGreaterThan(0);
		expect(secrets.filter((name) => !quickStart.includes(`\`${name}\``))).toStrictEqual([]);
	}
});

// Термины только о каноне владельца: из глоссария alxwlw/stack они убраны.
test('раздел Terms определяет пять терминов канона, у каждого строка Avoid', () => {
	const terms = paragraphs(section(README, '## Terms')).filter((p) => p.startsWith('**'));
	expect(terms.map((term) => /^\*\*([^*]+)\*\*:/.exec(term)?.[1])).toStrictEqual([
		'Environment branch',
		'Readiness key',
		'Bundle',
		'Fixture',
		'Dogfood test',
	]);
	expect(terms.filter((term) => !term.includes('\n_Avoid_: '))).toStrictEqual([]);
});

test('пакетов репозитория три, и документы не называют пять', () => {
	expect(releasePackages(ROOT)).toHaveLength(3);
	for (const text of [README, RELEASE]) {
		expect(text.match(/all five|five today|for all five|five packages/gi)).toBeNull();
	}
	expect(section(README, '## Releases')).toContain('three packages');
});

test('порядок выпуска зовёт установленный stack-engine, а не файл движка', () => {
	expect(RELEASE).not.toContain('author-bin.mjs');
	expect(RELEASE).toContain('pnpm exec stack-engine rollout --list');
});

test('порядок выпуска называет canon-*.yml тем ref, которым их зовут свои workflow', () => {
	const uses = ['publish', 'rollout'].flatMap((name) => {
		const wf = parseYaml(read('.github', 'workflows', `${name}.yml`)) as {
			jobs: Record<string, { uses?: string }>;
		};
		return Object.values(wf.jobs).flatMap((job) => job.uses ?? []);
	});
	expect(uses).toHaveLength(2);
	for (const ref of uses) expect(RELEASE).toContain(ref.slice(ref.lastIndexOf('/') + 1));
	expect(RELEASE).not.toContain('by local path');
});

test('раздел о пинах называет PyPI, только если бот канона его читает', () => {
	const config = read('renovate.json5');
	expect(section(README, '### Keeping the canon current').includes('PyPI')).toBe(
		config.includes("datasourceTemplate: 'pypi'"),
	);
});

test('прежние адреса пресетов — только в абзаце о них, и названы все три', () => {
	const settings = JSON.parse(read('packages', 'canon', 'canon', 'settings.json')) as {
		rules: { 'renovate-preset': { moved: Record<string, string> } };
	};
	const former = Object.keys(settings.rules['renovate-preset'].moved);
	expect(former).toHaveLength(3);
	const naming = paragraphs(README).filter((p) => p.includes('github>alxwlw/stack//'));
	expect(naming).toHaveLength(1);
	for (const address of former) expect(naming[0]).toContain(address);
});

test('абзац о выключенном пресетом называет все имена его первого правила', () => {
	const preset = JSON5.parse(read('renovate', 'canon.json5')) as {
		packageRules: { matchPackageNames: string[] }[];
	};
	const names = preset.packageRules[0]?.matchPackageNames ?? [];
	expect(names).toHaveLength(3);
	// Только перечень выключенного: ниже в том же абзаце alxwlw/canon названа ещё и по другому поводу.
	const list =
		/^The preset turns Renovate off [\s\S]*?(?=Without it the bot)/m.exec(README)?.[0] ?? '';
	for (const name of names) expect(list).toContain(name.replace(/\*+$/, ''));
});

// Без тега мажора sync-PR потребителя называл бы пресет, которого нет: рассылку выключают до push тега выпуска.
test('порядок выпуска выключает рассылку раньше push тега, пока тега мажора нет', () => {
	const publish = section(RELEASE, '## Tag and publish');
	const guard = publish.indexOf('gh workflow disable rollout.yml');
	const push = publish.indexOf('git push origin vX.Y.Z');
	expect(push).toBeGreaterThan(-1);
	expect(guard).toBeGreaterThan(-1);
	expect(guard).toBeLessThan(push);
});

test('новый мажор: то же выключение рассылки и прежние адреса #v1 в moved', () => {
	const major = section(RELEASE, '## A new major');
	expect(major).toContain('gh workflow disable rollout.yml');
	expect(major).toContain('`rules.renovate-preset.moved`');
});

type SiteDocs = {
	on: unknown;
	env?: unknown;
	permissions?: unknown;
	concurrency?: unknown;
	jobs: Record<
		string,
		{
			if?: string;
			permissions?: unknown;
			env?: unknown;
			uses?: string;
			with?: unknown;
			concurrency?: unknown;
			steps?: { run?: string; env?: Record<string, string> }[];
		}
	>;
};
const siteDocs = (): SiteDocs =>
	parseYaml(read('.github', 'workflows', 'site-docs.yml')) as SiteDocs;

// Список путей — карта продукта canon на сайте: файл карты вне списка не пересобрал бы сайт.
test('site-docs.yml: пути — пять файлов, все есть в репозитории', () => {
	const paths = [
		'README.md',
		'docs/release.md',
		'packages/oxlint-config/README.md',
		'packages/tsconfig/README.md',
		'.github/workflows/site-docs.yml',
	];
	expect(siteDocs().on).toStrictEqual({ pull_request: null, push: { branches: ['main'], paths } });
	for (const path of paths) expect(existsSync(join(ROOT, path))).toBeTrue();
});

// Job целиком: ни secrets, ни лишнего входа; чужой код из PR получает только чтение репозитория.
test('site-docs.yml: check — только на pull_request, сайт собирается с документами canon без секретов', () => {
	const { env, permissions, jobs } = siteDocs();
	expect(env).toBeUndefined();
	expect(permissions).toStrictEqual({ contents: 'read' });
	expect(jobs['check']).toStrictEqual({
		if: "github.event_name == 'pull_request'",
		uses: 'alxwlw/alxwlw-com/.github/workflows/docs-check.yml@main',
		with: { product: 'canon' },
	});
});

test('site-docs.yml: PR отменяет свой прежний прогон, push в main не отменяется', () => {
	const { concurrency, jobs } = siteDocs();
	// Своя concurrency у job отменяла бы прогоны в обход правила всего workflow.
	expect(Object.keys(jobs).filter((name) => 'concurrency' in (jobs[name] ?? {}))).toStrictEqual([]);
	expect(concurrency).toStrictEqual({
		group:
			"${{ github.workflow }}-${{ github.event_name == 'pull_request' && github.ref || github.run_id }}",
		'cancel-in-progress': "${{ github.event_name == 'pull_request' }}",
	});
});

test('site-docs.yml: rebuild — только на push в alxwlw/canon и без прав; хук зовётся, без секрета шаг падает', () => {
	const { env, jobs } = siteDocs();
	expect(Object.keys(jobs)).toStrictEqual(['check', 'rebuild']);
	expect(jobs['rebuild']?.if).toBe(
		"github.event_name == 'push' && github.repository == 'alxwlw/canon'",
	);
	expect(jobs['rebuild']?.permissions).toStrictEqual({});
	// Секрет виден только одному шагу: ни второго шага, ни env у job и у всего workflow.
	expect(env).toBeUndefined();
	expect(jobs['rebuild']?.env).toBeUndefined();
	expect(jobs['rebuild']?.steps).toHaveLength(1);
	const step = jobs['rebuild']?.steps?.[0];
	expect(step?.env).toStrictEqual({ SITE_DEPLOY_HOOK_URL: '${{ secrets.SITE_DEPLOY_HOOK_URL }}' });

	const bin = mkdtempSync(join(tmpdir(), 'site-docs-'));
	try {
		const log = join(bin, 'curl.log');
		writeFileSync(join(bin, 'curl'), '#!/bin/sh\nprintf \'%s\\n\' "$@" >> "$CURL_LOG"\n');
		chmodSync(join(bin, 'curl'), 0o755);
		const run = (url: string) =>
			runStep(step, {
				env: { PATH: `${bin}:${process.env['PATH']}`, CURL_LOG: log, SITE_DEPLOY_HOOK_URL: url },
			});

		const unset = run('');
		expect(unset.status).toBe(1);
		expect(unset.stdout).toContain('SITE_DEPLOY_HOOK_URL is not set');
		expect(existsSync(log)).toBeFalse();

		const url = 'https://hook.invalid/deploy';
		const set = run(url);
		expect(set.status).toBe(0);
		// Вывод целиком: адрес хука можно напечатать и по частям или в другой кодировке.
		expect(set.stdout).toBe('the site rebuild is queued\n');
		expect(set.stderr).toBe('');
		const args = readFileSync(log, 'utf8').trim().split('\n');
		// Список целиком: любой лишний флаг (-v, --trace-ascii) мог бы напечатать адрес хука.
		expect(args).toStrictEqual([
			'--fail',
			'--silent',
			'--show-error',
			'--output',
			'/dev/null',
			'--retry',
			'3',
			'--max-time',
			'30',
			'--request',
			'POST',
			url,
		]);
	} finally {
		rmSync(bin, { recursive: true, force: true });
	}
});

// Секрет с токеном реестра без переменной с его хостом ничего не делает: называть их порознь нельзя.
test('Quick start называет токен реестра вместе с переменной', () => {
	const naming = paragraphs(section(README, '## Quick start')).filter((p) =>
		p.includes('STACK_REGISTRY_TOKEN'),
	);
	expect(naming.length).toBeGreaterThan(0);
	expect(naming.filter((p) => !p.includes('`STACK_REGISTRY`'))).toStrictEqual([]);
});

// Страницу npm читают вместо корневого README: без --save-catalog-name первый check потребителя красный.
test('установка в README пакета та же, что в корневом', () => {
	const install = (text: string): string[] =>
		[...text.matchAll(/^pnpm add -D [^#\n]*/gm)].map((match) => match[0].trim());
	const own = install(read('packages', 'canon', 'README.md'));
	expect(own).toStrictEqual(['pnpm add -D --save-catalog-name=dev @alxwlw/canon']);
	expect(own).toStrictEqual(install(README));
});
