// Релиз этого репозитория: настоящие packages/, publish.yml, rollout.yml, ci.yml и docs/release.md. Команда релиза —
// установленный stack-engine; его функции и workflow, которые он зовёт, проверяются в репозитории движка.
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { DEP_FIELDS, releasePackages, WAIT_BUDGET } from '@alxwlw/stack-engine/internal/release.ts';
import { repoDir } from '@alxwlw/stack-engine/internal/testkit.ts';
import { runStep } from '@alxwlw/stack-engine/internal/testkit-step.ts';
import { describe, expect, test } from 'bun:test';
import { parse as parseYaml, parseAllDocuments } from 'yaml';

import { OWNER_SOURCE } from '../packages/canon/src/testkit-owner.ts';

const ROOT = join(import.meta.dir, '..');
const BIN = join(ROOT, 'node_modules', '@alxwlw', 'stack-engine', 'src', 'author-bin.mjs');
const NAMES = ['@alxwlw/canon', '@alxwlw/oxlint-config', '@alxwlw/tsconfig'];
// Пакеты продукта: сюда они приходят из реестра.
const PRODUCT = ['@alxwlw/repo-rules', '@alxwlw/stack-engine'];

type Deps = Record<string, string>;
type Manifest = { name: string; version: string } & Partial<
	Record<(typeof DEP_FIELDS)[number], Deps>
>;
type Catalogs = Record<string, Deps>;

const readJson = <T>(...path: string[]): T => JSON.parse(readFileSync(join(...path), 'utf8')) as T;
const manifest = (root: string, dir: string): Manifest =>
	readJson<Manifest>(root, dir, 'package.json');
const catalogsOf = (root: string): Catalogs =>
	readJson<Catalogs>(root, 'packages', 'canon', 'canon', 'catalogs.json');
const PACKAGE_DIRS = releasePackages(ROOT).map((p) => `packages/${p.dir}`);
const DIRS = ['.', ...PACKAGE_DIRS];

// Копируем только то, что команда версии читает и пишет — не весь packages/ (там живут pnpm-симлинки на
// node_modules).
function fixtureRoot(): string {
	const root = mkdtempSync(join(tmpdir(), 'stack-ver-'));
	for (const file of [
		...PACKAGE_DIRS.map((dir) => `${dir}/package.json`),
		'packages/canon/canon/catalogs.json',
		'packages/canon/canon/settings.json',
	]) {
		mkdirSync(join(root, file, '..'), { recursive: true });
		cpSync(join(ROOT, file), join(root, file));
	}
	return root;
}

test('бюджет ожидания реестра совпадает с docs/release.md', () => {
	const docs = readFileSync(join(ROOT, 'docs/release.md'), 'utf8');
	const m = /the job waits \((\d+) attempts, (\d+) s apart\)/.exec(docs);
	expect(m).not.toBeNull();
	expect(WAIT_BUDGET).toEqual({ attempts: Number(m?.[1]), intervalMs: Number(m?.[2]) * 1000 });
});

describe('связность релиза', () => {
	test('пакеты репозитория — три пакета канона на одной версии', () => {
		const pkgs = releasePackages(ROOT);
		expect(pkgs.map((p) => p.name)).toStrictEqual(NAMES);
		expect(new Set(pkgs.map((p) => p.version)).size).toBe(1);
	});

	test('каталог dev называет каждый пакет канона его версией', () => {
		const dev = catalogsOf(ROOT).dev ?? {};
		for (const p of releasePackages(ROOT)) {
			expect({ name: p.name, spec: dev[p.name] }).toStrictEqual({
				name: p.name,
				spec: p.version,
			});
		}
	});

	// Связь между пакетами репозитория без точной версии и ссылки workspace выпустила бы пакет с чужой версией.
	test('зависимостей между пакетами репозитория нет', () => {
		const found = PACKAGE_DIRS.flatMap((dir) => {
			const data = manifest(ROOT, dir);
			return DEP_FIELDS.flatMap((field) =>
				Object.keys(data[field] ?? {})
					.filter((name) => NAMES.includes(name))
					.map((name) => `${data.name} ${field} ${name}`),
			);
		});
		expect(found).toStrictEqual([]);
	});

	test('пакет канона публикуется после всех пакетов репозитория, от которых зависит', () => {
		const order = releasePackages(ROOT).map((p) => p.name);
		const deps = Object.keys(manifest(ROOT, 'packages/canon').dependencies ?? {});
		for (const name of deps.filter((n) => order.includes(n))) {
			expect(order.indexOf(name)).toBeLessThan(order.indexOf('@alxwlw/canon'));
		}
		// Сейчас все зависимости канона — пакеты продукта, уже лежащие в реестре.
		expect(deps.toSorted()).toStrictEqual(PRODUCT);
	});

	test('движок и repo-rules — одной точной версией везде, где названы', () => {
		for (const name of PRODUCT) {
			const specs = DIRS.flatMap((dir) => {
				const data = manifest(ROOT, dir);
				return DEP_FIELDS.flatMap((field) => data[field]?.[name] ?? []);
			});
			const own = manifest(ROOT, 'packages/canon').dependencies?.[name];
			expect(own).toMatch(/^\d+\.\d+\.\d+$/);
			expect(specs.length).toBeGreaterThan(0);
			expect(specs).toStrictEqual(specs.map(() => own as string));
		}
	});
});

type Lock = {
	importers: Record<
		string,
		Partial<Record<'dependencies' | 'devDependencies', Record<string, Record<string, string>>>>
	>;
};

// pnpm 12 пишет lockfile из двух документов: окружение (packageManager) и проект; нужен второй.
function readLock(): Lock | undefined {
	return parseAllDocuments(readFileSync(join(ROOT, 'pnpm-lock.yaml'), 'utf8'))
		.map((d) => d.toJS() as Lock)
		.find((d) => d.importers['packages/canon'] !== undefined);
}

test('pnpm-lock: движок и repo-rules взяты из реестра версией манифеста', () => {
	const lock = readLock();
	let checked = 0;
	for (const dir of DIRS) {
		const data = manifest(ROOT, dir);
		for (const field of ['dependencies', 'devDependencies'] as const) {
			for (const name of PRODUCT) {
				const spec = data[field]?.[name];
				if (spec === undefined) continue;
				checked++;
				const entry = lock?.importers[dir]?.[field]?.[name];
				expect({ dir, name, specifier: entry?.specifier }).toStrictEqual({
					dir,
					name,
					specifier: spec,
				});
				// После версии pnpm дописывает набор peer-зависимостей в скобках.
				expect(entry?.version?.split('(')[0]).toBe(spec);
			}
		}
	}
	expect(checked).toBeGreaterThan(0);
});

test('stack-engine version ставит версию пакетам канона и их записям каталога, чужие записи и движок не трогает', () => {
	const root = fixtureRoot();
	const before = catalogsOf(root);
	const manifests = PACKAGE_DIRS.map((dir) => manifest(root, dir));
	const r = Bun.spawnSync(['bun', BIN, 'version', '9.9.9'], { cwd: root });
	expect(r.stderr.toString()).toBe('');
	expect(r.exitCode).toBe(0);
	expect(PACKAGE_DIRS.map((dir) => manifest(root, dir))).toStrictEqual(
		manifests.map((m) => ({ ...m, version: '9.9.9' })),
	);
	expect(catalogsOf(root)).toStrictEqual({
		...before,
		dev: { ...before.dev, ...Object.fromEntries(NAMES.map((n) => [n, '9.9.9'])) },
	});
	expect(manifest(root, 'packages/canon').dependencies?.['@alxwlw/stack-engine']).toBe(
		manifest(ROOT, 'packages/canon').dependencies?.['@alxwlw/stack-engine'],
	);
});

test('имена профилей владельца прочитаны из канона', () => {
	expect(OWNER_SOURCE.settings.profiles.length).toBeGreaterThan(0);
	expect(OWNER_SOURCE.settings.profiles).toContain('node');
});

type Job = {
	if?: string;
	needs?: string;
	uses?: string;
	with?: Record<string, string>;
	secrets?: Record<string, string>;
	permissions?: Record<string, string>;
	steps?: { name?: string; uses?: string; run?: string }[];
};
type Workflow = {
	name: string;
	on: Record<string, unknown>;
	permissions?: Record<string, string>;
	concurrency?: unknown;
	jobs: Record<string, Job>;
};

const workflow = (name: string): Workflow =>
	parseYaml(readFileSync(join(ROOT, '.github/workflows', name), 'utf8')) as Workflow;

test.each(['ci.yml', 'github-release.yml', 'publish.yml', 'rollout.yml', 'renovate-self.yml'])(
	'%s: права верхнего уровня — только contents: read',
	(file) => {
		expect(workflow(file).permissions).toStrictEqual({ contents: 'read' });
	},
);

describe('выпуск через workflow продукта на v1', () => {
	const publish = workflow('publish.yml');
	const rollout = workflow('rollout.yml');

	// Отдельный workflow, а не джоб publish.yml: рассылка ждёт успеха publish, и упавший релиз остановил бы её.
	test('github-release.yml: после publish по тегу и руками, contents: write только джобу, без секретов', () => {
		// Условие то же, что у рассылки: релиз — только publish по push тега.
		const released = rollout.jobs.dispatch?.if;
		expect(released).toContain("github.event.workflow_run.event == 'push'");
		const tag = '${{ inputs.tag || github.event.workflow_run.head_branch }}';
		expect(workflow('github-release.yml')).toStrictEqual({
			name: 'github-release',
			on: {
				workflow_run: { workflows: [publish.name], types: ['completed'] },
				workflow_dispatch: {
					inputs: { tag: { description: expect.any(String), type: 'string', required: true } },
				},
			},
			permissions: { contents: 'read' },
			concurrency: { group: `\${{ github.workflow }}-${tag}`, 'cancel-in-progress': false },
			jobs: {
				release: {
					if: released as string,
					permissions: { contents: 'write' },
					uses: 'alxwlw/stack/.github/workflows/canon-github-release.yml@v1',
					with: { tag },
				},
			},
		});
	});

	test('publish.yml: только версионные теги, публикацию делает canon-publish.yml@v1 после selftest', () => {
		// По имени publish его ждёт rollout.yml.
		expect(publish.name).toBe('publish');
		expect(publish.on).toStrictEqual({ push: { tags: ['v[0-9]*.[0-9]*.[0-9]*'] } });
		expect(publish.concurrency).toStrictEqual({
			group: '${{ github.workflow }}-${{ github.ref }}',
			'cancel-in-progress': false,
		});
		expect(Object.keys(publish.jobs)).toStrictEqual(['selftest', 'publish']);
		// selftest исполняет код node_modules: права на токен npm у него нет.
		expect(publish.jobs.selftest?.permissions).toBeUndefined();
		expect(publish.jobs.publish).toStrictEqual({
			needs: 'selftest',
			permissions: { contents: 'read', 'id-token': 'write' },
			uses: 'alxwlw/stack/.github/workflows/canon-publish.yml@v1',
		});
		const text = readFileSync(join(ROOT, '.github/workflows/publish.yml'), 'utf8');
		expect(text).not.toContain('for p in');
		expect(text).not.toContain('npm view');
	});

	test('rollout.yml: после publish по тегу и руками, версия из входа или из имени тега', () => {
		expect(rollout.name).toBe('rollout');
		expect(rollout.on).toStrictEqual({
			workflow_run: { workflows: ['publish'], types: ['completed'] },
			workflow_dispatch: {
				inputs: {
					version: {
						description: expect.any(String),
						type: 'string',
						required: true,
					},
				},
			},
		});
		const version = '${{ inputs.version || github.event.workflow_run.head_branch }}';
		expect(rollout.concurrency).toStrictEqual({
			group: `\${{ github.workflow }}-${version}`,
			'cancel-in-progress': false,
		});
		expect(Object.keys(rollout.jobs)).toStrictEqual(['dispatch']);
		// Релиз — только publish по push тега.
		expect(rollout.jobs.dispatch).toStrictEqual({
			if: "github.event_name == 'workflow_dispatch' || (github.event.workflow_run.conclusion == 'success' && github.event.workflow_run.event == 'push')",
			uses: 'alxwlw/stack/.github/workflows/canon-rollout.yml@v1',
			with: {
				version,
				'wave-size': '${{ vars.ROLLOUT_WAVE_SIZE }}',
				'wave-pause-minutes': '${{ vars.ROLLOUT_WAVE_PAUSE_MINUTES }}',
			},
			secrets: {
				'app-id': '${{ secrets.STACK_BOT_APP_ID }}',
				'app-private-key': '${{ secrets.STACK_BOT_PRIVATE_KEY }}',
			},
		});
	});
});

describe.each([
	['ci.yml', 'ci'],
	['publish.yml', 'selftest'],
])('%s, джоб %s: исходники продукта', (file, job) => {
	const steps = workflow(file).jobs[job]?.steps ?? [];
	const product = steps.find((s) => s.name === 'product');
	const run = (script: string) => {
		const cwd = repoDir({ 'scripts/product.sh': `#!/bin/sh\n${script}\n`, env: '' });
		chmodSync(join(cwd, 'scripts/product.sh'), 0o755);
		const r = runStep(product, {
			cwd,
			env: { PATH: process.env.PATH ?? '', GITHUB_ENV: join(cwd, 'env') },
		});
		return { status: r.status, env: readFileSync(join(cwd, 'env'), 'utf8') };
	};

	test('шаг product стоит после setup action и раньше bun test', () => {
		const at = (match: (s: { uses?: string; run?: string; name?: string }) => boolean) =>
			steps.findIndex(match);
		const setup = at((s) => s.uses === 'alxwlw/stack/.github/actions/setup@v1');
		expect(setup).toBeGreaterThanOrEqual(0);
		expect(at((s) => s.name === 'product')).toBeGreaterThan(setup);
		expect(at((s) => s.run === 'bun test')).toBeGreaterThan(at((s) => s.name === 'product'));
	});

	test('каталог из scripts/product.sh попадает в STACK_PRODUCT_DIR', () => {
		expect(run('echo /tmp/product')).toStrictEqual({
			status: 0,
			env: 'STACK_PRODUCT_DIR=/tmp/product\n',
		});
	});

	test('scripts/product.sh упал — шаг красный, переменной нет', () => {
		expect(run('exit 3')).toStrictEqual({ status: 3, env: '' });
	});
});
