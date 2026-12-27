// Утверждения руководства и порядка выпуска, которые переезд из alxwlw/stack мог сделать неправдой: каждое
// сверяется с файлом репозитория, из которого оно следует.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { releasePackages } from '@alxwlw/stack-engine/internal/release.ts';
import { expect, test } from 'bun:test';
import JSON5 from 'json5';
import { parse as parseYaml } from 'yaml';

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
	const settings = JSON.parse(read('packages', 'stack', 'canon', 'settings.json')) as {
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
