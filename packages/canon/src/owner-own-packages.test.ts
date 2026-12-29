import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { readCanonSource } from '@alxwlw/stack-engine/internal/canon.ts';
import { isOwnPackage } from '@alxwlw/stack-engine/internal/own-packages.ts';
import { served } from '@alxwlw/stack-engine/internal/testkit.ts';
import { expect, test } from 'bun:test';

import { loadCanon, OWNER_CANON, OWNER_DEPS, OWNER_SOURCE } from './testkit-owner.ts';

test('настоящий канон: три пакета канона в версии канона, движок и repo-rules — в версии из dependencies', () => {
	const v = OWNER_SOURCE.manifest.version;
	const own = loadCanon({ profile: 'node', with: [], exceptions: [] }).ownPackages;
	expect(Object.fromEntries(own.map((p) => [p.name, p.version]))).toStrictEqual({
		'@alxwlw/canon': v,
		'@alxwlw/oxlint-config': v,
		'@alxwlw/tsconfig': v,
		'@alxwlw/stack-engine': OWNER_DEPS['@alxwlw/stack-engine'],
		'@alxwlw/repo-rules': OWNER_DEPS['@alxwlw/repo-rules'],
	});
});

test('настоящий канон: движок и repo-rules — свои пакеты версией из dependencies, их ждёт sync-pr', () => {
	const engine = OWNER_DEPS['@alxwlw/stack-engine'];
	const rules = OWNER_DEPS['@alxwlw/repo-rules'];
	const own = loadCanon({ profile: 'node', with: [], exceptions: [] }).ownPackages;
	expect(
		own.filter((p) => p.name === '@alxwlw/stack-engine' || p.name === '@alxwlw/repo-rules'),
	).toStrictEqual([
		{ name: '@alxwlw/repo-rules', version: rules },
		{ name: '@alxwlw/stack-engine', version: engine },
	]);
	expect(served(OWNER_SOURCE)).toContain(`served @alxwlw/stack-engine@${engine}`);
});

test('OWNER_SOURCE.manifest.version — version из packages/canon/package.json', () => {
	const pkg = JSON.parse(readFileSync(join(import.meta.dir, '..', 'package.json'), 'utf8')) as {
		version: string;
	};
	expect(OWNER_SOURCE.manifest.version).toBe(pkg.version);
	expect(OWNER_SOURCE.manifest.version).toMatch(/^\d+\.\d+\.\d+/);
});

test.each([...OWNER_SOURCE.settings.profiles])(
	'canonFor: ownPackages не зависят от профиля %s и групп',
	(profile) => {
		const base = loadCanon({ profile: 'node', with: [], exceptions: [] }).ownPackages;
		expect(base.length).toBeGreaterThan(0);
		const source = readCanonSource(OWNER_CANON);
		const withAll = [...source.groups.catalogs, ...source.settings.groups];
		expect(withAll.length).toBeGreaterThan(0);
		expect(loadCanon({ profile, with: [], exceptions: [] }).ownPackages).toStrictEqual(base);
		expect(loadCanon({ profile, with: withAll, exceptions: [] }).ownPackages).toStrictEqual(base);
	},
);

test('настоящие настройки канона: свои пакеты — scope @alxwlw/', () => {
	expect(OWNER_SOURCE.settings.ownPackages).toStrictEqual(['@alxwlw/']);
	expect(isOwnPackage(OWNER_SOURCE.settings.ownPackages, '@alxwlw/canon')).toBe(true);
	expect(isOwnPackage(OWNER_SOURCE.settings.ownPackages, '@alxwlx/stack')).toBe(false);
});
