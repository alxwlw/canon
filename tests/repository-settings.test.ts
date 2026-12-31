// Что сказано о защите репозитория: правила и настройки в docs/release.md, SECURITY.md и ссылка на него в README.
// Обязательная проверка, которую не сообщает ни один прогон, оставляет все PR ждать, поэтому список следует за
// workflow. SECURITY.md называет то, чему верит потребитель: это сверяется с файлами канона.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test } from 'bun:test';
import { parse as parseYaml } from 'yaml';

import { OWNER_SOURCE } from '../packages/canon/src/testkit-owner.ts';
import { type Workflow, WORKFLOWS } from './testkit-calls.ts';
import { describeProduct, readProduct } from './testkit-product.ts';
import { anchorsOf } from './testkit-stack-links.ts';

const ROOT = join(import.meta.dir, '..');
const read = (file: string): string => readFileSync(join(ROOT, file), 'utf8');

type Job = { if?: string; uses?: string; name?: string; strategy?: unknown };
const jobsOf = (file: string): Record<string, Job> =>
	(parseYaml(read(`.github/workflows/${file}`)) as { jobs: Record<string, Job> }).jobs;

type Ruleset = {
	rules: { type: string; parameters?: { required_status_checks?: { context: string }[] } }[];
	conditions: { ref_name: { include: string[] } };
};

const settings = (): string => {
	const section = read('docs/release.md').split('\n## Repository settings\n')[1]?.split('\n## ')[0];
	if (section === undefined) throw new Error('docs/release.md: нет раздела «Repository settings»');
	return section;
};

function rulesets(): [Ruleset | undefined, Ruleset | undefined] {
	const [branch, tags, ...rest] = [...settings().matchAll(/^```json\n([\s\S]*?)^```$/gm)].map(
		(match) => JSON.parse(match[1] ?? '') as Ruleset,
	);
	expect(rest).toStrictEqual([]);
	return [branch, tags];
}

test('правило main: PR без одобрений, проверки каждого PR, обхода нет', () => {
	const ci = parseYaml(read('.github/workflows/ci.yml')) as { on: Record<string, unknown> };
	// Без фильтров: проверка есть у каждого PR.
	expect(ci.on['pull_request']).toBeNull();
	// Условие, матрица или своё имя меняют или убирают context, который сообщает job.
	const jobs = jobsOf('ci.yml');
	for (const job of Object.values(jobs)) {
		expect(Object.keys(job).filter((k) => ['if', 'name', 'strategy'].includes(k))).toStrictEqual(
			[],
		);
	}
	// `check / build`: job `check` вызывающего и job `build` workflow сайта.
	const site = jobsOf('site-docs.yml')['check'];
	expect(site?.uses).toContain('/.github/workflows/docs-check.yml@');
	expect(site?.if).toBe("github.event_name == 'pull_request'");

	const [branch] = rulesets();
	const checks = branch?.rules.find((rule) => rule.type === 'required_status_checks');
	const contexts = checks?.parameters?.required_status_checks ?? [];
	expect(contexts.map((c) => c.context).toSorted()).toStrictEqual(
		[...Object.keys(jobs), 'check / build'].toSorted(),
	);
	expect(branch).toStrictEqual({
		name: 'main',
		target: 'branch',
		enforcement: 'active',
		conditions: { ref_name: { include: ['~DEFAULT_BRANCH'], exclude: [] } },
		rules: [
			{ type: 'deletion' },
			{ type: 'non_fast_forward' },
			{
				type: 'pull_request',
				parameters: {
					required_approving_review_count: 0,
					dismiss_stale_reviews_on_push: false,
					require_code_owner_review: false,
					require_last_push_approval: false,
					required_review_thread_resolution: false,
				},
			},
			{
				type: 'required_status_checks',
				parameters: {
					strict_required_status_checks_policy: false,
					required_status_checks: contexts,
				},
			},
		],
	} as Ruleset);
});

test('правило тегов версий: ни переноса, ни удаления, v1 остаётся подвижным', () => {
	const [, tags] = rulesets();
	expect(tags).toStrictEqual({
		name: 'version tags',
		target: 'tag',
		enforcement: 'active',
		conditions: { ref_name: { include: ['refs/tags/v*.*.*'], exclude: [] } },
		rules: [{ type: 'update' }, { type: 'deletion' }],
	} as Ruleset);
	const covered = (tag: string): boolean =>
		(tags?.conditions.ref_name.include ?? []).some((pattern) =>
			new Bun.Glob(pattern).match(`refs/tags/${tag}`),
		);
	expect([covered('v1.30.0'), covered('v1'), covered('v2')]).toStrictEqual([true, false, false]);
});

test('команды настроек: оба правила, закрытые сообщения, одобрение всех внешних, wiki выключена', () => {
	const commands = [...settings().matchAll(/^```bash\n([\s\S]*?)^```$/gm)]
		.flatMap((match) => (match[1] ?? '').replaceAll('\\\n  ', '').split('\n'))
		.filter((line) => line !== '');
	expect(commands).toStrictEqual([
		'gh api -X POST repos/alxwlw/canon/rulesets --input <file of the ruleset main>',
		'gh api -X POST repos/alxwlw/canon/rulesets --input <file of the ruleset version tags>',
		'gh api -X PUT repos/alxwlw/canon/actions/permissions/fork-pr-contributor-approval -f approval_policy=all_external_contributors',
		'gh api -X PUT repos/alxwlw/canon/private-vulnerability-reporting',
		'gh api -X PATCH repos/alxwlw/canon -F has_wiki=false',
		'gh api -X PUT repos/alxwlw/canon/rulesets/<id> -f enforcement=disabled',
		'gh api -X PUT repos/alxwlw/canon/rulesets/<id> -f enforcement=active',
		'gh api repos/alxwlw/canon/rulesets/<id>',
	]);
});

const canonWorkflows = OWNER_SOURCE.entries.filter((e) => e.dest.startsWith(WORKFLOWS));

test('SECURITY.md: закрытый адрес, срок ответа и ссылки о фиксации коммита', () => {
	const security = read('SECURITY.md');
	expect(security).toContain('<https://github.com/alxwlw/canon/security/advisories/new>');
	expect(security).toContain('within 7 days');
	expect(security).toContain(
		'](https://github.com/alxwlw/stack/blob/main/docs/canon-author.md#pinning-a-commit-instead-of-v1)',
	);
	expect(security).toContain('](README.md#holding-a-difference)');
	expect(anchorsOf(read('README.md')).has('holding-a-difference')).toBeTrue();
});

// Секреты репозитория, которые файл передаёт вызываемому: имя из `${{ secrets.X }}`; `inherit` остаётся как есть.
function secretsOf(content: string): string[] {
	const wf = parseYaml(content) as { jobs: Record<string, { secrets?: unknown }> };
	return Object.values(wf.jobs).flatMap(({ secrets }) => {
		if (secrets === undefined) return [];
		if (typeof secrets === 'string') return [secrets];
		return Object.values(secrets as Record<string, string>).map(
			(value) => /secrets\.(\w+)/.exec(value)?.[1] ?? value,
		);
	});
}

const INFRA = 'files/workflow-stack-check-infra.yml';

// Строка таблицы — та, что ссылается на исходник файла: в ней вызываемый workflow и секреты этого файла, не больше и
// не меньше. Два файла stack-check делят строку: секреты в ней — файла профилей с package.json, про infra сказано
// отдельно.
test('SECURITY.md: у каждого workflow канона строка с тем, что он зовёт и какие секреты передаёт', () => {
	const rows = read('SECURITY.md').split('\n');
	expect(canonWorkflows.map((e) => e.src)).toContain(INFRA);
	for (const entry of canonWorkflows) {
		const found = rows.filter((line) => line.includes(`](packages/canon/canon/${entry.src})`));
		expect({ src: entry.src, rows: found.length }).toStrictEqual({ src: entry.src, rows: 1 });
		const [, , calls = '', passes = ''] = (found[0] ?? '').split('|');
		const called = [
			...entry.content.matchAll(/uses: alxwlw\/stack\/(\.github\/workflows\/[\w.-]+)@v1/g),
		].map((match) => `(https://github.com/alxwlw/stack/blob/main/${match[1]})`);
		expect(called).toHaveLength(1);
		expect(calls).toContain(called[0] ?? '');
		if (entry.src === INFRA) {
			expect(secretsOf(entry.content)).toStrictEqual([]);
			expect(passes).toContain('none in the `infra` profile');
		} else {
			const named = [...passes.matchAll(/`([A-Z_]+)`/g)].map((match) => match[1] ?? '');
			expect({ src: entry.src, secrets: named.toSorted() }).toStrictEqual({
				src: entry.src,
				secrets: secretsOf(entry.content).toSorted(),
			});
		}
	}
});

const prose = (): string => read('SECURITY.md').replaceAll('\n', ' ');

test('SECURITY.md: репозиторий без package.json берёт при каждом check свежий пакет', () => {
	expect(prose()).toContain(
		'A repository without `package.json` (the `infra` profile) runs the newest published `@alxwlw/canon` in each check.',
	);
});

// Фиксация коммита вызываемого workflow не держит setup action, который он сам зовёт на v1.
describeProduct(
	'SECURITY.md называет каждый вызываемый workflow, который зовёт setup на @v1',
	() => {
		test('таких три из вызываемых каноном, и все названы в одной фразе', () => {
			const called = canonWorkflows.flatMap((e) =>
				[...e.content.matchAll(/uses: alxwlw\/stack\/\.github\/workflows\/([\w.-]+)@v1/g)].map(
					(match) => match[1] ?? '',
				),
			);
			const moving = [...new Set(called)].filter((name) =>
				readProduct(`${WORKFLOWS}${name}`).includes('uses: alxwlw/stack/.github/actions/setup@v1'),
			);
			expect(moving.toSorted()).toStrictEqual(['check.yml', 'renovate-post-sync.yml', 'sync.yml']);
			const sentence = /A pin does not reach the setup action:.*?themselves/.exec(prose())?.[0];
			const unnamed = moving.filter(
				(name) => !sentence?.includes(`\`${name.replace('.yml', '')}\``),
			);
			expect(unnamed).toStrictEqual([]);
		});
	},
);

test('SECURITY.md называет каждый пресет, который читает renovate.json5 канона', () => {
	const seed = OWNER_SOURCE.entries.find((e) => e.dest === 'renovate.json5')?.content ?? '';
	const presets = [...seed.matchAll(/'github>alxwlw\/canon\/\/renovate\/([\w.-]+)#v1'/g)];
	expect(presets).toHaveLength(2);
	const security = read('SECURITY.md');
	expect(presets.filter(([, name]) => !security.includes(`\`${name}\``))).toStrictEqual([]);
});

// SECURITY.md говорит, что репозиторий без package.json берёт свежий пакет при каждом check.
describeProduct('репозиторий без package.json берёт свежий пакет канона', () => {
	test('файл канона не передаёт version, а check.yml продукта берёт latest', () => {
		const infra = canonWorkflows.find((e) => e.src === 'files/workflow-stack-check-infra.yml');
		const call = (parseYaml(infra?.content ?? '') as Workflow).jobs?.['check']?.with;
		expect(call?.['install']).toBeFalse();
		expect(call).not.toHaveProperty('version');
		const product = parseYaml(readProduct(`${WORKFLOWS}check.yml`)) as {
			on: { workflow_call: { inputs: Record<string, { default?: unknown }> } };
		};
		expect(product.on.workflow_call.inputs['version']?.default).toBe('latest');
	});
});

test('README: это канон автора, свой делается через alxwlw/stack; есть ссылка на SECURITY.md', () => {
	const readme = read('README.md').replaceAll('\n', ' ');
	expect(readme).toContain(
		'This is the canon of its author; to make a canon of your own with alxwlw/stack, read [Your own canon](https://github.com/alxwlw/stack/blob/main/docs/canon-author.md).',
	);
	expect(readme.match(/\]\(SECURITY\.md\)/g)).toHaveLength(1);
});
