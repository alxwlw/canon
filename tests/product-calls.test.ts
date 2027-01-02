import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { syncWorkflow } from '@alxwlw/stack-engine/internal/names.ts';
import { dispatchRequest } from '@alxwlw/stack-engine/internal/rollout.ts';
import { repoDir, ROOT } from '@alxwlw/stack-engine/internal/testkit.ts';
import { describe, expect, test } from 'bun:test';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';

import { canonFile, OWNER_SOURCE } from '../packages/canon/src/testkit-owner.ts';
import {
	type Call,
	callProblems,
	callsOf,
	type Contract,
	contractOf,
	excess,
	ownCalls,
	ownWorkflows,
	permissionRequests,
	type Perms,
	productWorkflow,
	type Workflow,
	WORKFLOWS,
} from './testkit-calls.ts';
import { describeProduct, readProduct } from './testkit-product.ts';

// Канон владельца и свои workflow репозитория против workflow продукта на v1. Вызов reusable workflow из канон-файла должен укладываться в
// on.workflow_call цели: иначе у потребителя workflow падает при запуске. Правило гигиены видит один файл, а
// согласованность вызывающего и вызываемого не видит ни оно, ни actionlint: право, которого вызывающий не даёт,
// делает workflow недействительным целиком («Error calling workflow … is requesting …»), а равные группы
// concurrency — тупик или отмену вызывающего (probe-4, §1, §2). Пары
// вызовов внутри самого продукта проверяет alxwlw/stack.

const rootCalls = ownCalls();
const canonEntries = OWNER_SOURCE.entries.filter((e) => e.dest.startsWith(WORKFLOWS));
const canonCalls = canonEntries.flatMap((e) => callsOf(`canon:${e.src}`, e.content));
const calls = [...rootCalls, ...canonCalls];

type CeilingCall = {
	from: string;
	job: string;
	callee: string;
	ceiling: Perms;
	callerGroups: string[];
};

const CALL = /^(?:alxwlw\/stack\/|\.\/)\.github\/workflows\/([\w.-]+\.yml)(?:@.+)?$/;

function groupOf(c: unknown): string[] {
	if (typeof c === 'string') return [c];
	if (typeof c === 'object' && c !== null && 'group' in c && typeof c.group === 'string')
		return [c.group];
	return [];
}

function ceilingCallsOf(from: string, text: string): CeilingCall[] {
	const wf = parseYaml(text) as Workflow;
	return Object.entries(wf.jobs ?? {}).flatMap(([job, j]) => {
		const m = j.uses === undefined ? null : CALL.exec(j.uses);
		if (m?.[1] === undefined) return [];
		return [
			{
				from,
				job,
				callee: m[1],
				// Потолок вызываемого — permissions джоба с `uses:`, иначе верхние вызывающего.
				ceiling: j.permissions ?? wf.permissions,
				callerGroups: [...groupOf(wf.concurrency), ...groupOf(j.concurrency)],
			},
		];
	});
}

const own = ownWorkflows();
const ceilingCalls = [
	...[...own].flatMap(([p, t]) => ceilingCallsOf(p, t)),
	...canonEntries.flatMap((e) => ceilingCallsOf(`canon:${e.src}`, e.content)),
];

function calleeGroups(callee: string): string[] {
	const wf = productWorkflow(callee);
	return [
		...groupOf(wf.concurrency),
		...Object.values(wf.jobs ?? {}).flatMap((j) => groupOf(j.concurrency)),
	];
}

test('обход находит вызовы reusable workflow и своего action', () => {
	const canon = (file: string, target: string) => [
		`canon:files/workflow-${file}.yml`,
		`${WORKFLOWS}${target}.yml`,
	];
	const self = (file: string, target: string) => [
		`${WORKFLOWS}${file}.yml`,
		`${WORKFLOWS}${target}.yml`,
	];
	const setup = (file: string) => [`${WORKFLOWS}${file}.yml`, '.github/actions/setup/action.yml'];
	expect(calls.map((c) => [c.from, c.target].join(' → ')).toSorted()).toStrictEqual(
		[
			canon('renovate', 'renovate'),
			canon('renovate-post-sync', 'renovate-post-sync'),
			canon('stack-check', 'check'),
			canon('stack-check-infra', 'check'),
			canon('stack-sync', 'sync'),
			self('github-release', 'canon-github-release'),
			self('publish', 'canon-publish'),
			self('renovate-self', 'renovate'),
			self('rollout', 'canon-rollout'),
			setup('ci'),
			setup('publish'),
		]
			.map((pair) => pair.join(' → '))
			.toSorted(),
	);
});

describeProduct('вызовы в рамках контракта цели', () => {
	test.each(
		calls.map(
			(c) =>
				[`${c.from}#${c.job}${c.step === null ? '' : `[${c.step}]`} → ${c.target}`, c] as const,
		),
	)('%s', (_name, call) => {
		expect(callProblems(call, contractOf(call.target))).toEqual([]);
	});

	// Так выглядит расхождение: v1 продукта перестал принимать вход, который передаёт файл канона.
	test('в sync.yml продукта убран вход package — проблема называет вход и файл', () => {
		const sync = `${WORKFLOWS}sync.yml`;
		const found = canonCalls.find((c) => c.from === 'canon:files/workflow-stack-sync.yml');
		if (found === undefined) throw new Error('канон не зовёт sync.yml');
		expect(found.with).toContain('package');
		expect(callProblems(found, contractOf(sync))).toStrictEqual([]);
		const wf = parseYaml(readProduct(sync)) as {
			on: { workflow_call: { inputs: Record<string, unknown> } };
		};
		delete wf.on.workflow_call.inputs.package;
		const dir = repoDir({
			[`${WORKFLOWS}check.yml`]: readProduct(`${WORKFLOWS}check.yml`),
			[sync]: stringifyYaml(wf),
		});
		expect(callProblems(found, contractOf(sync, { STACK_PRODUCT_DIR: dir }))).toStrictEqual([
			`with.package: у ${sync} нет такого input`,
		]);
	});
});

test('канон-файлы и свои workflow зовут продукт на @v1', () => {
	expect(canonCalls.length).toBeGreaterThan(0);
	for (const c of calls) expect({ from: c.from, ref: c.ref }).toEqual({ from: c.from, ref: 'v1' });
});

test('проводка канон-файлов: токен Renovate и базовая ветка sync', () => {
	const job = (src: string, name: string) =>
		(parseYaml(canonEntries.find((e) => e.src === src)?.content ?? '') as Workflow).jobs?.[name];
	// Без token: Renovate идёт только под GitHub App, PAT владельца в вызов не передаётся.
	expect(job('files/workflow-renovate.yml', 'renovate')?.secrets).toEqual({
		'app-id': '${{ secrets.RENOVATE_APP_ID }}',
		'app-private-key': '${{ secrets.RENOVATE_APP_PRIVATE_KEY }}',
		'registry-token': '${{ secrets.STACK_REGISTRY_TOKEN }}',
	});
	const self = (
		parseYaml(readFileSync(join(ROOT, WORKFLOWS, 'renovate-self.yml'), 'utf8')) as Workflow
	).jobs?.renovate;
	expect(self?.secrets).toEqual({
		'app-id': '${{ secrets.RENOVATE_APP_ID }}',
		'app-private-key': '${{ secrets.RENOVATE_APP_PRIVATE_KEY }}',
	});
	for (const [src, name] of [
		['files/workflow-stack-check.yml', 'check'],
		['files/workflow-stack-sync.yml', 'sync'],
		['files/workflow-renovate.yml', 'renovate'],
	] as const) {
		expect(job(src, name)?.with?.registry).toBe("${{ vars.STACK_REGISTRY || '' }}");
	}
	for (const [src, name] of [
		['files/workflow-stack-check.yml', 'check'],
		['files/workflow-stack-sync.yml', 'sync'],
	] as const) {
		expect(job(src, name)?.secrets).toMatchObject({
			'registry-token': '${{ secrets.STACK_REGISTRY_TOKEN }}',
		});
	}
	expect(job('files/workflow-stack-sync.yml', 'sync')?.with?.base).toBe(
		"${{ vars.STACK_SYNC_BASE || '' }}",
	);
});

// Пакет, команду и конфиг канон называет явно: умолчания workflow продукта принадлежат продукту.
test('канон-файлы передают в workflow продукта ровно эти входы', () => {
	const withOf = (src: string, name: string) =>
		(parseYaml(canonEntries.find((e) => e.src === src)?.content ?? '') as Workflow).jobs?.[name]
			?.with;
	const registry = "${{ vars.STACK_REGISTRY || '' }}";
	const named = { package: '@alxwlw/canon', command: 'stack', config: '.stack.jsonc' };
	expect(withOf('files/workflow-stack-check.yml', 'check')).toStrictEqual({ ...named, registry });
	expect(withOf('files/workflow-stack-check-infra.yml', 'check')).toStrictEqual({
		...named,
		install: false,
	});
	expect(withOf('files/workflow-stack-sync.yml', 'sync')).toStrictEqual({
		package: '@alxwlw/canon',
		version: '${{ inputs.version }}',
		base: "${{ vars.STACK_SYNC_BASE || '' }}",
		registry,
	});
	expect(withOf('files/workflow-renovate-post-sync.yml', 'post-sync')).toStrictEqual({
		command: 'stack',
		registry,
	});
});

// rollout шлёт workflow_dispatch каждому потребителю, какой бы у него ни был Profile: канон-файл с этим именем
// есть в каждом Profile, и тело dispatch укладывается в его on.workflow_dispatch.inputs — иначе GitHub отвечает 422.
describe('dispatch из alxwlw/stack:packages/engine/src/rollout.ts в рамках workflow_dispatch канон-файла', () => {
	test.each([...OWNER_SOURCE.settings.profiles])('%s', (profile) => {
		const dest = `${WORKFLOWS}${syncWorkflow(OWNER_SOURCE.settings.command)}`;
		const text = canonFile(dest, profile);
		const wd = (
			parseYaml(text) as {
				on?: { workflow_dispatch?: { inputs?: Contract['inputs'] } | null };
			}
		).on?.workflow_dispatch;
		if (wd == null) throw new Error(`${dest} (${profile}): нет on.workflow_dispatch`);
		const contract: Contract = { inputs: wd.inputs ?? {}, secrets: {} };
		const call: Call = {
			from: 'alxwlw/stack:packages/engine/src/rollout.ts',
			job: 'dispatch',
			step: null,
			target: dest,
			ref: null,
			with: Object.keys(dispatchRequest('1.2.3', 'main').inputs),
			secrets: [],
			env: {},
		};
		expect(callProblems(call, contract)).toStrictEqual([]);
	});
});

describe('права вызываемого reusable не шире прав вызывающего', () => {
	test('вызовов девять: пять канонных, github-release.yml, publish.yml, rollout.yml и renovate-self.yml', () => {
		expect(
			ceilingCalls.map((c) => `${c.from} → ${c.callee}`).filter((s) => !s.startsWith('canon:')),
		).toEqual([
			'.github/workflows/github-release.yml → canon-github-release.yml',
			'.github/workflows/publish.yml → canon-publish.yml',
			'.github/workflows/renovate-self.yml → renovate.yml',
			'.github/workflows/rollout.yml → canon-rollout.yml',
		]);
		expect(ceilingCalls).toHaveLength(9);
	});
});

describeProduct('права и группы вызываемых reusable продукта', () => {
	test.each(ceilingCalls.map((c) => [`${c.from}#${c.job} → ${c.callee}`, c] as const))(
		'%s',
		(_name, call) => {
			// Без потолка (нет ни прав джоба, ни верхних) тест не проверяет ничего.
			expect(call.ceiling).not.toBeUndefined();
			const requests = permissionRequests(call.callee);
			// Пустой список сравнивать не с чем: проверка прошла бы вхолостую.
			expect(requests.length).toBeGreaterThan(0);
			for (const request of requests) expect(excess(call.ceiling, request)).toEqual([]);
		},
	);

	test.each(ceilingCalls.map((c) => [`${c.from}#${c.job} → ${c.callee}`, c] as const))(
		'группа concurrency вызывающего не совпадает с группами вызываемого: %s',
		(_name, call) => {
			const callee = calleeGroups(call.callee).map((g) => g.toLowerCase());
			expect(call.callerGroups.length).toBeGreaterThan(0);
			for (const g of call.callerGroups) expect(callee).not.toContain(g.toLowerCase());
		},
	);
});

describe('у джоба с uses: нет timeout-minutes', () => {
	const files = [...own, ...canonEntries.map((e) => [`canon:${e.src}`, e.content] as const)];
	test('есть что проверять', () => {
		const usesJobs = files.flatMap(([, text]) =>
			Object.values((parseYaml(text) as Workflow).jobs ?? {}).filter((j) => j.uses !== undefined),
		);
		expect(usesJobs.length).toBeGreaterThanOrEqual(8);
	});
	test.each(files.map(([p, t]) => [p, t] as const))('%s', (_p, text) => {
		for (const j of Object.values((parseYaml(text) as Workflow).jobs ?? {})) {
			if (j.uses !== undefined) expect(j['timeout-minutes']).toBeUndefined();
		}
	});
});
