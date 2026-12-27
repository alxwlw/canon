import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

import { expect, test } from 'bun:test';

const ROOT = join(import.meta.dir, '..');
const SELF = relative(ROOT, import.meta.path);

// В тестах пакетов `docs/*.md` — данные фикстур модельного репозитория потребителя
// (их спеки и планы), а не ссылки на документы этого репозитория.
const FIXTURE_TESTS = /^packages\/.+\.test\.ts$/;

function trackedFiles(): string[] {
	const out = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' });
	return out
		.split('\n')
		.filter((f) => f.length > 0)
		.filter((f) => f !== SELF) // примеры шаблонов в именах тестов этого файла — не ссылки
		.filter((f) => !FIXTURE_TESTS.test(f));
}

// Документы, оставшиеся в репозитории движка: ссылка с этим адресом ведёт туда, и файла здесь нет.
const PRODUCT_DOCS = 'https://github.com/alxwlw/stack/blob/main/';

// Ссылки на docs/*.md, которые должны вести в файл этого репозитория, а файла нет.
function missingDocs(text: string): string[] {
	return [...text.matchAll(/\bdocs\/[\w./-]+\.md\b/g)]
		.filter((m) => !text.slice(0, m.index).endsWith(PRODUCT_DOCS))
		.map((m) => m[0])
		.filter((path) => !existsSync(join(ROOT, path)));
}

function textOf(file: string): string | undefined {
	try {
		return readFileSync(join(ROOT, file), 'utf8');
	} catch {
		return undefined; // нечитаемый (бинарный) файл — не ссылка
	}
}

test('каждая ссылка на docs/*.md ведёт в существующий файл', () => {
	const broken: string[] = [];
	for (const file of trackedFiles()) {
		const text = textOf(file);
		if (text === undefined) continue;
		for (const path of missingDocs(text)) broken.push(`${file}: ${path}`);
	}
	expect(broken).toEqual([]);
});

test('ссылка на репозиторий движка не требует файла здесь, относительная на отсутствующий — находка', () => {
	const remote = 'https://github.com/alxwlw/stack/blob/main/docs/x.md';
	expect(missingDocs(`[a](${remote}) [b](docs/release.md)`)).toStrictEqual([]);
	expect(missingDocs(`[a](docs/x.md) [b](${remote})`)).toStrictEqual(['docs/x.md']);
	expect(missingDocs('https://github.com/acme/app/blob/main/docs/x.md')).toStrictEqual([
		'docs/x.md',
	]);
});

// Цели относительных markdown-ссылок файла, которых нет в репозитории. Адреса со схемой и якоря внутри файла — не они.
function missingTargets(file: string, text: string): string[] {
	return [...text.matchAll(/\]\((?![a-z][a-z+.-]*:|#)([^)\s#]+)(?:#[^)\s]*)?\)/g)]
		.map((m) => m[1] as string)
		.filter((target) => !existsSync(join(ROOT, dirname(file), target)));
}

test('каждая относительная ссылка markdown-файла ведёт в существующий файл', () => {
	const broken: string[] = [];
	for (const file of trackedFiles().filter((f) => f.endsWith('.md'))) {
		for (const target of missingTargets(file, textOf(file) ?? '')) {
			broken.push(`${file}: ${target}`);
		}
	}
	expect(broken).toEqual([]);
});

test('относительная ссылка считается от каталога файла, адрес и якорь — не ссылки на файл', () => {
	expect(
		missingTargets('docs/release.md', '[a](../README.md#x) [b](#y) [c](https://example.com/z)'),
	).toStrictEqual([]);
	expect(missingTargets('docs/release.md', '[a](README.md) [b](NOPE.md#x)')).toStrictEqual([
		'README.md',
		'NOPE.md',
	]);
});

test('каждая ссылка «docs/release.md, «раздел»» называет существующий заголовок', () => {
	const release = readFileSync(join(ROOT, 'docs', 'release.md'), 'utf8');
	const headings = new Set([...release.matchAll(/^#{2,3} (.+)$/gm)].map((m) => m[1]));
	const broken: string[] = [];
	let checked = 0;
	for (const file of trackedFiles()) {
		const text = textOf(file);
		if (text === undefined) continue;
		for (const m of text.matchAll(/docs\/release\.md, «([^»]+)»/g)) {
			checked += 1;
			if (!headings.has(m[1])) broken.push(`${file}: «${m[1]}»`);
		}
	}
	expect(broken).toEqual([]);
	// Контроль: без ссылок тест прошёл бы вхолостую.
	expect(checked).toBeGreaterThan(0);
});
