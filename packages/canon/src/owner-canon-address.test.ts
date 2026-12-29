import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, test } from 'bun:test';

import { OWNER_PACKAGE, OWNER_SOURCE } from './testkit-owner.ts';

// Канон живёт в alxwlw/canon. Прежний адрес в файлах, которые читает потребитель, остаётся только там, где он
// означает продукт (его workflow и actions) или служит тем, что переписывают и что бот не трогает.
const ROOT = join(OWNER_PACKAGE, '..', '..');
const SETTINGS = 'packages/canon/canon/settings.json';
const CANON_PRESET = 'renovate/canon.json5';
const PRESETS = [...new Bun.Glob('renovate/*.json5').scanSync({ cwd: ROOT })].toSorted();
const FILES = [
	...new Bun.Glob('**/*').scanSync({
		cwd: join(OWNER_PACKAGE, 'canon', 'files'),
		dot: true,
	}),
]
	.map((f) => relative(ROOT, join(OWNER_PACKAGE, 'canon', 'files', f)))
	.concat(SETTINGS, PRESETS)
	.toSorted();

const ALLOWED: { in: (file: string) => boolean; form: RegExp }[] = [
	{ in: () => true, form: /uses: alxwlw\/stack\/\.github\// },
	{
		in: (f) => f === SETTINGS,
		form: /^\s*"github>alxwlw\/stack\/\/renovate\/[\w-]+\.json5#v1":/,
	},
	{
		in: (f) => f === CANON_PRESET,
		form: /^\s*matchPackageNames: \[[^\]]*'alxwlw\/stack'[^\]]*\],/,
	},
	{
		in: (f) => f === CANON_PRESET,
		form: /^\s*description: 'Пакеты канона и ссылки на workflow\/action стека \(alxwlw\/stack\/\.\.\.@v1\)/,
	},
];

// `@` перед `alxwlw/stack` — имя пакета движка или прежнее имя пакета канона, а не адрес репозитория.
function findings(file: string, text: string): string[] {
	return text.split('\n').flatMap((line, i) => {
		const rest = ALLOWED.filter((a) => a.in(file)).reduce((s, a) => s.replace(a.form, ''), line);
		return /(?<!@)alxwlw\/stack/.test(rest) ? [`${file}:${i + 1}`] : [];
	});
}

describe('прежний адрес канона', () => {
	test('обход берёт файлы канона, настройки и пресеты', () => {
		expect(PRESETS).toStrictEqual([
			'renovate/automerge.json5',
			'renovate/canon.json5',
			'renovate/night.json5',
		]);
		expect(FILES).toContain(SETTINGS);
		expect(FILES).toContain('packages/canon/canon/files/workflow-stack-check.yml');
		expect(FILES).toContain('packages/canon/canon/files/scripts/ci/deploy-env.sh');
		expect(FILES).toContain('packages/canon/canon/files/moon-tasks/oxfmt.yml');
	});

	test('находка называет файл и строку; имя пакета и разрешённые виды — не находки', () => {
		expect(
			findings(
				'x.yml',
				`package: '${['@alxwlw', 'stack'].join('/')}'\n# edits happen in alxwlw/stack\n    uses: alxwlw/stack/.github/workflows/a.yml@v1\n    uses: alxwlw/stack/.github/a@v1 # alxwlw/stack`,
			),
		).toStrictEqual(['x.yml:2', 'x.yml:4']);
		// Вид, разрешённый одному файлу, в другом — находка.
		expect(findings('x.yml', "matchPackageNames: ['alxwlw/stack'],")).toStrictEqual(['x.yml:1']);
	});

	test('в файлах канона его нет вне разрешённых видов', () => {
		expect(FILES.flatMap((f) => findings(f, readFileSync(join(ROOT, f), 'utf8')))).toStrictEqual(
			[],
		);
	});
});

test('настройки: пресет из alxwlw/canon, и переезжает каждый пресет репозитория — ровно эти пары', () => {
	const address = (repo: string, file: string) => `github>alxwlw/${repo}//${file}#v1`;
	expect(OWNER_SOURCE.settings.rules['renovate-preset']).toStrictEqual({
		preset: address('canon', CANON_PRESET),
		moved: Object.fromEntries(PRESETS.map((f) => [address('stack', f), address('canon', f)])),
	});
});
