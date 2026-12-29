// Ссылки markdown-файлов канона на документы alxwlw/stack и якоря заголовков: сверка с каталогом продукта.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const PRODUCT_LINK =
	/\]\(https:\/\/github\.com\/alxwlw\/stack\/blob\/main\/([^)\s#]+)(?:#([^)\s]*))?\)/g;

/** Якоря заголовков так, как их строит GitHub; строка `#` внутри блока кода — не заголовок. */
export function anchorsOf(markdown: string): Set<string> {
	const found = new Set<string>();
	const seen = new Map<string, number>();
	const prose = markdown.replaceAll(/^ *```[\s\S]*?^ *```/gm, '');
	for (const [, heading = ''] of prose.matchAll(/^#{1,6} +(.+)$/gm)) {
		const slug = heading
			.replaceAll(/\[([^\]]*)\]\([^)]*\)/g, '$1')
			.trim()
			.toLowerCase()
			.replaceAll(/[^\p{L}\p{N} _-]/gu, '')
			.replaceAll(' ', '-');
		const repeat = seen.get(slug) ?? 0;
		seen.set(slug, repeat + 1);
		found.add(repeat === 0 ? slug : `${slug}-${repeat}`);
	}
	return found;
}

/** Markdown-файлы репозитория парами «путь, текст». CHANGELOG — история: её ссылки не правятся. */
export function markdownFiles(root: string): [string, string][] {
	return execFileSync('git', ['ls-files', '*.md'], { cwd: root, encoding: 'utf8' })
		.split('\n')
		.filter((file) => file !== '' && !file.endsWith('CHANGELOG.md'))
		.map((file) => [file, readFileSync(join(root, file), 'utf8')]);
}

/** Ссылки на alxwlw/stack, у которых в `dir` нет файла или заголовка; `checked` — сколько ссылок сверено. */
export function stackLinks(
	dir: string,
	files: [string, string][],
): { checked: number; broken: string[] } {
	const broken: string[] = [];
	let checked = 0;
	for (const [name, text] of files) {
		for (const [, path = '', anchor] of text.matchAll(PRODUCT_LINK)) {
			checked += 1;
			const target = join(dir, path);
			if (!existsSync(target)) broken.push(`${name}: ${path}`);
			else if (anchor !== undefined && !anchorsOf(readFileSync(target, 'utf8')).has(anchor))
				broken.push(`${name}: ${path}#${anchor}`);
		}
	}
	return { checked, broken };
}
