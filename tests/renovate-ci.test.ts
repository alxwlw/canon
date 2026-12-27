import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { fakeBin, repoDir } from '@alxwlw/stack-engine/internal/testkit.ts';
import { runStep } from '@alxwlw/stack-engine/internal/testkit-step.ts';
import { describe, expect, test } from 'bun:test';
import { parse as parseYaml } from 'yaml';

// Пресеты и канон-файлы против workflow продукта: шаг CI проверяет пресеты канона той версией Renovate, что задана
// в workflow Renovate продукта, канон у потребителя и этот репозиторий запускают Renovate по одному расписанию.
const ROOT = join(import.meta.dir, '..');
const RENOVATE = '.github/workflows/renovate.yml';

// Каталог alxwlw/stack на v1 называет шаг product CI и строка test в .claude/verify.json.
function productText(): string {
	const dir = process.env.STACK_PRODUCT_DIR;
	if (!dir) throw new Error('STACK_PRODUCT_DIR is not set: see scripts/product.sh');
	return readFileSync(join(dir, RENOVATE), 'utf8');
}

test('CI: шаг «Renovate configs are valid» называет каждый renovate/*.json5', () => {
	const ci = parseYaml(readFileSync(join(ROOT, '.github/workflows/ci.yml'), 'utf8'));
	const step = (ci.jobs.ci.steps as { name?: string; run?: string }[]).find(
		(s) => s.name === 'Renovate configs are valid',
	);
	expect(step?.run).toBeDefined();
	const files = readdirSync(join(ROOT, 'renovate')).filter((f) => f.endsWith('.json5'));
	expect(files).toContain('automerge.json5');
	for (const f of files) {
		expect(step?.run?.split(/\s+/)).toContain(`renovate/${f}`);
	}
});

// Мажор Renovate записан один раз — во входе action продукта; шаг CI берёт его оттуда.
describe('CI: валидатор — той версии Renovate, которую запускает renovate.yml продукта', () => {
	const runValidator = (renovateYml: string) => {
		const ci = parseYaml(readFileSync(join(ROOT, '.github/workflows/ci.yml'), 'utf8'));
		const step = (ci.jobs.ci.steps as { name?: string; run?: string }[]).find(
			(s) => s.name === 'Renovate configs are valid',
		);
		// Подставной каталог продукта; в cwd шага того же файла нет.
		return runStep(step, {
			cwd: repoDir({}),
			env: {
				...fakeBin({ npx: String.raw`printf '%s\n' "$@"` }).env,
				STACK_PRODUCT_DIR: repoDir({ [RENOVATE]: renovateYml }),
			},
		});
	};

	test('пакет renovate — с версией из renovate-version', () => {
		const text = productText();
		const jobs = parseYaml(text).jobs as Record<
			string,
			{ steps: { uses?: string; with?: Record<string, unknown> }[] }
		>;
		const action = Object.values(jobs)
			.flatMap((j) => j.steps)
			.find((s) => s.uses?.startsWith('renovatebot/github-action@'));
		const version = action?.with?.['renovate-version'];
		expect(version).toMatch(/^\d+$/);
		const r = runValidator(text);
		expect(r.status).toBe(0);
		expect(r.stdout.split('\n')).toContain(`renovate@${version}`);
	});

	// Имена файлов без --no-global валидатор читает как глобальный конфиг и пропускает опции, негодные для репозитория.
	test('файлы проверяются как конфиги репозитория', () => {
		const r = runValidator(productText());
		expect(r.status).toBe(0);
		expect(r.stdout.split('\n')).toContain('--no-global');
	});

	test.each([
		['входа нет', ''],
		['версия в двойных кавычках', '          renovate-version: "45"\n'],
		['версия без кавычек', '          renovate-version: 45\n'],
	])('%s — шаг красный, называет ожидаемую запись, валидатор не зовётся', (_name, line) => {
		const text = productText();
		const changed = text.replace(/^ *renovate-version:.*\n/m, line);
		expect(changed).not.toBe(text);
		const r = runValidator(changed);
		expect(r.status).not.toBe(0);
		expect(r.stdout).toBe('');
		expect(r.stderr).toContain(
			"no line renovate-version: '<major>' in .github/workflows/renovate.yml of alxwlw/stack",
		);
	});
});

describe('подключение', () => {
	test('renovate каждый день — у канона и у себя одно расписание', () => {
		for (const f of [
			'packages/stack/canon/files/workflow-renovate.yml',
			'.github/workflows/renovate-self.yml',
		]) {
			const wf = parseYaml(readFileSync(join(ROOT, f), 'utf8'));
			expect(wf.on.schedule).toStrictEqual([{ cron: '0 6 * * *' }]);
		}
	});
});

type Defaults = { defaults?: { run?: { shell?: string } } };

// runStep повторяет оболочку раннера по shell: самого шага.
test('workflow не задают defaults.run.shell: runStep смотрит только на shell: шага', () => {
	const dir = join(ROOT, '.github', 'workflows');
	const files = readdirSync(dir).filter((f) => /\.ya?ml$/.test(f));
	expect(files.toSorted()).toStrictEqual([
		'ci.yml',
		'publish.yml',
		'renovate-self.yml',
		'rollout.yml',
	]);
	for (const file of files) {
		const wf = parseYaml(readFileSync(join(dir, file), 'utf8')) as Defaults & {
			jobs?: Record<string, Defaults>;
		};
		const shells = [wf, ...Object.values(wf.jobs ?? {})]
			.map((d) => d.defaults?.run?.shell)
			.filter((s) => s !== undefined);
		expect({ file, shells }).toStrictEqual({ file, shells: [] });
	}
});

test('renovate-self.yml зовёт renovate.yml продукта на v1', () => {
	const wf = parseYaml(readFileSync(join(ROOT, '.github/workflows/renovate-self.yml'), 'utf8'));
	expect(wf.jobs.renovate.uses).toBe('alxwlw/stack/.github/workflows/renovate.yml@v1');
});
