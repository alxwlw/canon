/**
 * Контракт пакета канона с пакетом движка: прямые зависимости и точные версии. Движок выходит своими релизами,
 * поэтому его версия и версия канона — разные.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { isOwnPackage } from '@alxwlw/stack-engine/internal/own-packages.ts';
import { expect, test } from 'bun:test';

import { ENGINE_PACKAGE, OWNER_PACKAGE, OWNER_SOURCE } from './testkit-owner.ts';

type Manifest = {
	name: string;
	version: string;
	dependencies?: Record<string, string>;
	devDependencies?: Record<string, string>;
	peerDependencies?: Record<string, string>;
	optionalDependencies?: Record<string, string>;
};

const read = (dir: string): Manifest =>
	JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as Manifest;

const ENGINE = read(ENGINE_PACKAGE);
const CANON = read(OWNER_PACKAGE);

// Корень репозитория над packages/canon.
const ROOT_MANIFEST = read(join(OWNER_PACKAGE, '..', '..'));

test('каждая зависимость scope у движка — прямая зависимость пакета канона той же версии, что у движка', () => {
	const own = Object.keys(ENGINE.dependencies ?? {}).filter((n) =>
		isOwnPackage(OWNER_SOURCE.settings.ownPackages, n),
	);
	expect(own).toContain('@alxwlw/repo-rules');
	expect(own.filter((n) => CANON.dependencies?.[n] !== ENGINE.dependencies?.[n])).toStrictEqual([]);
	expect(ENGINE.version).toBe(CANON.dependencies?.['@alxwlw/stack-engine'] as string);
});

test('движок и repo-rules записаны точной версией, корень репозитория держит тот же движок', () => {
	const engine = CANON.dependencies?.['@alxwlw/stack-engine'];
	expect(engine).toMatch(/^\d+\.\d+\.\d+$/);
	expect(CANON.dependencies?.['@alxwlw/repo-rules']).toMatch(/^\d+\.\d+\.\d+$/);
	expect(ROOT_MANIFEST.devDependencies?.['@alxwlw/stack-engine']).toBe(engine as string);
});
