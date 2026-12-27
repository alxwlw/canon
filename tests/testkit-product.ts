// Каталог alxwlw/stack на v1: файлы канона зовут его workflow. Каталог называет scripts/product.sh, прогон берёт
// его из STACK_PRODUCT_DIR: шаг product в CI и строка test в .claude/verify.json.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe } from 'bun:test';

type Env = Record<string, string | undefined>;

const PROBE = '.github/workflows/check.yml';
const UNSET = 'STACK_PRODUCT_DIR is not set: see scripts/product.sh';

/** Без STACK_PRODUCT_DIR: в Actions — исключение, локально — null. */
export function productDir(env: Env = process.env): string | null {
	const dir = env.STACK_PRODUCT_DIR;
	if (dir === undefined && env.GITHUB_ACTIONS !== 'true') return null;
	// Пустая строка — не «переменной нет»: её оставляет упавший scripts/product.sh.
	if (!dir) throw new Error(UNSET);
	const probe = join(dir, PROBE);
	if (!existsSync(probe))
		throw new Error(`STACK_PRODUCT_DIR: нет ${probe}, см. scripts/product.sh`);
	return dir;
}

/** Файл продукта: путь от корня alxwlw/stack → текст. */
export function readProduct(path: string, env: Env = process.env): string {
	const dir = productDir(env);
	if (dir === null) throw new Error(`${path}: ${UNSET}`);
	try {
		return readFileSync(join(dir, path), 'utf8');
	} catch (cause) {
		const ref = env.STACK_PRODUCT_REF || 'v1';
		throw new Error(`alxwlw/stack@${ref}: не читается ${path} (${dir})`, { cause });
	}
}

// Тело describe.skip bun всё равно исполняет: читать продукт можно только внутри тестов и хуков.
export const describeProduct: typeof describe = productDir() === null ? describe.skip : describe;
