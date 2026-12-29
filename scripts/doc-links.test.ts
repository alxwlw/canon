import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';

import { expect, test } from 'bun:test';

import { productDir, readProduct } from '../tests/testkit-product.ts';
import { anchorsOf, markdownFiles, stackLinks } from '../tests/testkit-stack-links.ts';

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

test('каждый якорь внутри markdown-файла называет его заголовок', () => {
	const broken: string[] = [];
	let checked = 0;
	for (const [file, text] of markdownFiles(ROOT)) {
		const anchors = anchorsOf(text);
		for (const [, anchor = ''] of text.matchAll(/\]\(#([^)\s]*)\)/g)) {
			checked += 1;
			if (!anchors.has(anchor)) broken.push(`${file}: #${anchor}`);
		}
	}
	expect(broken).toStrictEqual([]);
	// Контроль: без ссылок тест прошёл бы вхолостую.
	expect(checked).toBeGreaterThan(0);
});

test('якоря заголовков: как на GitHub, повтор получает номер, блок кода — не заголовки', () => {
	const text = [
		'# A `b` c.d, e_f-g',
		'## [Link](https://example.com) text',
		'## Twice',
		'### Twice',
		'```bash',
		'# comment',
		'```',
	].join('\n');
	expect([...anchorsOf(text)]).toStrictEqual(['a-b-cd-e_f-g', 'link-text', 'twice', 'twice-1']);
});

test('ссылка на alxwlw/stack: файл и заголовок сверяются с каталогом продукта', () => {
	const dir = mkdtempSync(join(tmpdir(), 'stack-links-'));
	try {
		writeFileSync(join(dir, 'x.md'), '# Title\n\n## Part one\n');
		const at = 'https://github.com/alxwlw/stack/blob/main/';
		const text = `[a](${at}x.md) [b](${at}x.md#part-one) [c](${at}x.md#gone) [d](${at}y.md)`;
		expect(stackLinks(dir, [['R.md', text]])).toStrictEqual({
			checked: 4,
			broken: ['R.md: x.md#gone', 'R.md: y.md'],
		});
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

// CI берёт продукт по тегу v1, а v1 — движок 1.28.4, выпущенный до этих документов: сверять там не с чем.
function skipReason(): string | null {
	if (productDir() === null) return 'без STACK_PRODUCT_DIR';
	const { version } = JSON.parse(readProduct('packages/engine/package.json')) as {
		version: string;
	};
	return version === '1.28.4' ? 'продукт — движок 1.28.4, этих документов в нём ещё нет' : null;
}

const skipped = skipReason();

test.skipIf(skipped !== null)(
	`ссылки на alxwlw/stack ведут в файлы и заголовки продукта${skipped === null ? '' : ` (пропущен: ${skipped})`}`,
	() => {
		const found = stackLinks(productDir() ?? '', markdownFiles(ROOT));
		expect(found.broken).toStrictEqual([]);
		expect(found.checked).toBeGreaterThan(0);
	},
);
