import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parsePins } from '@alxwlw/stack-engine/internal/canon.ts';
import { PROTO_GUARDRAIL_TOOLS } from '@alxwlw/stack-engine/internal/guardrails-port.ts';
import { describe, expect, test } from 'bun:test';
import JSON5 from 'json5';

import { canonBundles } from '../packages/stack/src/testkit-owner.ts';

const ROOT = join(import.meta.dir, '..');
// Без тега: #v1 появится с первым релизом этого репозитория.
const AUTOMERGE_PRESET = 'github>alxwlw/canon//renovate/automerge.json5';

// Renovate самого репозитория канона двигает пины канона. Пресет канона он подключать не должен: тот выключает
// proto и каталог dev — ровно то, что здесь нужно поднимать.
const ownRenovate = JSON5.parse(readFileSync(join(ROOT, 'renovate.json5'), 'utf8')) as {
	extends?: string[];
	osvVulnerabilityAlerts?: unknown;
	proto?: { managerFilePatterns?: string[] };
	customManagers?: {
		customType?: string;
		managerFilePatterns?: string[];
		matchStrings?: string[];
		depNameTemplate?: string;
		datasourceTemplate?: string;
		packageNameTemplate?: string;
		extractVersionTemplate?: string;
	}[];
	ignorePaths?: string[];
	packageRules?: {
		groupName?: string;
		separateMajorMinor?: boolean;
		matchFileNames?: string[];
		matchPackageNames?: string[];
		enabled?: boolean;
		allowedVersions?: string;
		automerge?: boolean;
		minimumReleaseAgeBehaviour?: string;
	}[];
};

// Паттерн Renovate вида '/regex/' → проверка, что он попадает в существующий файл (ловит переименование).
function hits(pattern: string, file: string): boolean {
	const m = /^\/(.*)\/$/.exec(pattern);
	expect(m).not.toBeNull();
	return new RegExp(m?.[1] ?? '').test(file) && existsSync(join(ROOT, file));
}

test('свой renovate.json5: без пресета канона', () => {
	// Из пресетов канона подключён только automerge, как у потребителей.
	expect(ownRenovate.extends).toStrictEqual(['config:recommended', AUTOMERGE_PRESET]);
});

// Пресет канона выключает у потребителя каталоги канона, и исправления уязвимостей в них бот там не предлагает:
// закреплённую каноном версию двигает только этот репо. Опцию даёт пресет канона, а здесь он не подключён.
test('свой renovate.json5: уязвимости берутся из OSV', () => {
	expect(ownRenovate.osvVulnerabilityAlerts).toBe(true);
});

// match* внутри правила Renovate склеивает через И, exclude* вычитает: лишнее условие сузило бы правило.
const conditions = (rule: object | undefined) =>
	Object.keys(rule ?? {}).filter((k) => /^(match|exclude)/.test(k));

test('свой renovate.json5: пакеты канона и ссылки на продукт и на себя выключены одним правилом', () => {
	const off = (ownRenovate.packageRules ?? []).filter((r) => r.enabled === false);
	expect(off).toHaveLength(1);
	// Точный список: движок и repo-rules здесь поднимает бот, '!имя' отменил бы отключение.
	expect(off[0]?.matchPackageNames).toStrictEqual([
		'@alxwlw/stack',
		'@alxwlw/oxlint-config',
		'@alxwlw/tsconfig',
		'alxwlw/stack',
		'alxwlw/canon',
	]);
	expect(conditions(off[0])).toStrictEqual(['matchPackageNames']);
});

// Движок приходит из реестра: все его места поднимает одна ветка, отдельно от пинов канона.
test('свой renovate.json5: движок и repo-rules — одна группа engine после canon pins', () => {
	const rules = ownRenovate.packageRules ?? [];
	const canonIdx = rules.findIndex((r) => r.groupName === 'canon pins');
	const found = rules.flatMap((r, i) => (r.groupName === 'engine' ? [i] : []));
	expect(canonIdx).toBeGreaterThanOrEqual(0);
	expect(found).toHaveLength(1);
	expect(found[0]).toBeGreaterThan(canonIdx);
	const rule = rules[found[0] ?? -1];
	expect(rule?.matchPackageNames).toStrictEqual(['@alxwlw/stack-engine', '@alxwlw/repo-rules']);
	expect(conditions(rule)).toStrictEqual(['matchPackageNames']);
	expect(rule?.separateMajorMinor).toBe(false);
});

test('свой renovate.json5: proto видит канон-prototools, jsonata — catalogs.json', () => {
	expect(
		(ownRenovate.proto?.managerFilePatterns ?? []).some((p) =>
			hits(p, 'packages/stack/canon/files/prototools'),
		),
	).toBe(true);
	const jsonata = (ownRenovate.customManagers ?? []).find((c) => c.customType === 'jsonata');
	expect(
		(jsonata?.managerFilePatterns ?? []).some((p) => hits(p, 'packages/stack/canon/catalogs.json')),
	).toBe(true);
});

test('свой renovate.json5: канон и корень — одна группа canon pins', () => {
	const group = (ownRenovate.packageRules ?? []).find((r) => r.groupName === 'canon pins');
	const files = [
		'packages/stack/canon/files/prototools',
		'packages/stack/canon/catalogs.json',
		'.prototools',
		'pnpm-workspace.yaml',
		'package.json',
		'packages/stack/package.json',
	];
	// Точный список: путь к файлу, которого здесь нет, не остаётся незамеченным.
	expect(group?.matchFileNames).toStrictEqual(files);
	for (const f of files) expect(existsSync(join(ROOT, f))).toBe(true);
	// Лишний match*/exclude* сузил бы группу: часть файлов ушла бы из canon pins в отдельные PR.
	expect(Object.keys(group ?? {}).filter((k) => /^(match|exclude)/.test(k))).toEqual([
		'matchFileNames',
	]);
});

// Связка из canon/bundles.json бампается одной веткой: своё правило 'bundle <имя>' с тем же matchPackageNames.
// Правило стоит ниже canon pins: Renovate применяет совпавшие правила по порядку, поздний groupName перекрывает ранний.
describe('renovate.json5: правила связок canon/bundles.json', () => {
	const bundles = canonBundles();
	const rules = ownRenovate.packageRules ?? [];
	const canonIdx = rules.findIndex((r) => r.groupName === 'canon pins');

	test.each(Object.keys(bundles))(
		'bundle %s: одно правило, тот же matchPackageNames, ниже canon pins',
		(name) => {
			expect(canonIdx).toBeGreaterThanOrEqual(0);
			const idx = rules.flatMap((r, i) => (r.groupName === `bundle ${name}` ? [i] : []));
			// Своя группа, ни с кем не общая: общая слила бы мажор одной связки с другой.
			expect(idx).toHaveLength(1);
			const rule = rules[idx[0] ?? -1];
			expect(rule?.matchPackageNames).toStrictEqual(bundles[name]?.match);
			// Лишний match*/exclude* сузил бы правило: часть пакетов связки ушла бы из ветки.
			expect(Object.keys(rule ?? {}).filter((k) => /^(match|exclude)/.test(k))).toStrictEqual([
				'matchPackageNames',
			]);
			expect(rule?.separateMajorMinor).toBe(false);
			expect(idx[0]).toBeGreaterThan(canonIdx);
		},
	);

	test('правило группы по именам пакетов — правило связки из canon/bundles.json или группа engine', () => {
		// Правило с groupName и matchPackageNames группирует пакеты в одну ветку — это связка, и её запись обязана быть.
		// Пакеты группы engine потребителю ставит канон, связкой они не являются.
		const orphans = rules
			.filter((r) => r.groupName !== undefined && r.matchPackageNames !== undefined)
			.map((r) => r.groupName)
			.filter((g) => !Object.keys(bundles).some((n) => g === `bundle ${n}`));
		expect(orphans).toStrictEqual(['engine']);
	});
});

test('свой renovate.json5: фикстуры Renovate не трогает', () => {
	expect(ownRenovate.ignorePaths ?? []).toContain('fixtures/**');
	// ignorePaths заменяет, а не дополняет config:recommended — node_modules надо вернуть явно.
	expect(ownRenovate.ignorePaths ?? []).toContain('**/node_modules/**');
});

test('renovate.json5: typescript не поднимается на ночные сборки', () => {
	const rule = (ownRenovate.packageRules ?? []).find(
		(r) => JSON.stringify(r.matchPackageNames) === JSON.stringify(['typescript']),
	);
	expect(rule?.allowedVersions).toBeDefined();
	// allowedVersions вида '!/regex/': версия, подходящая под regex, отвергается.
	const m = /^!\/(.*)\/$/.exec(rule?.allowedVersions ?? '');
	expect(m).not.toBeNull();
	const night = new RegExp(m?.[1] ?? '');
	expect(night.test('7.1.0-dev.20261104.1')).toBe(true);
	for (const v of ['7.1.0-beta', '7.1.0-rc', '7.1.0', '7.1.1']) expect(night.test(v)).toBe(false);
});

// Версии инструментов группы guardrails двигают свои customManagers: менеджер proto пропускает инструменты из
// [plugins] (unsupported-datasource). Тексты файлов берутся с диска, ожидаемые значения — из parsePins и константы.
describe('renovate.json5: версии инструментов guardrails', () => {
	const managers = (ownRenovate.customManagers ?? []).filter((c) => c.customType === 'regex');
	const read = (f: string) => readFileSync(join(ROOT, f), 'utf8');
	const prototoolsFiles = ['packages/stack/canon/files/prototools', '.prototools'];
	// Renovate читает '/regex/' как RE2; именованные группы и классы здесь общие с JS.
	const toRegExp = (s: string) => new RegExp(s, 'g');
	const covers = (c: { managerFilePatterns?: string[] }, f: string) =>
		(c.managerFilePatterns ?? []).some((p) => hits(p, f));

	test.each(PROTO_GUARDRAIL_TOOLS)(
		'пин %s: одна запись regex, github-releases, пин из текста файла',
		(tool) => {
			const found = managers.filter((c) => c.depNameTemplate === tool);
			expect(found).toHaveLength(1);
			const c = found[0];
			expect(c?.datasourceTemplate).toBe('github-releases');
			const plugin = read(`packages/stack/canon/files/proto-plugins/${tool}.toml`);
			const gitUrl = /^git-url\s*=\s*"https:\/\/github\.com\/([^"]+)"/m.exec(plugin)?.[1];
			expect(gitUrl).toBeDefined();
			expect(c?.packageNameTemplate).toBe(gitUrl);
			const ex = /^\^v\(\?<version>(.+)\)\$$/.exec(c?.extractVersionTemplate ?? '');
			expect(ex).not.toBeNull();
			for (const f of prototoolsFiles) {
				expect(covers(c ?? {}, f)).toBe(true);
				const pin = parsePins(read(f))[tool];
				expect(pin).toBeDefined();
				expect(new RegExp(c?.extractVersionTemplate ?? '').exec(`v${pin}`)?.groups?.version).toBe(
					pin,
				);
				const matches = (c?.matchStrings ?? []).flatMap((m) => [...read(f).matchAll(toRegExp(m))]);
				expect(matches.map((m) => m.groups?.currentValue)).toStrictEqual([pin]);
			}
		},
	);
});

// Версию foundry у потребителей бот ведёт сам (вход version действия), а в настройках канона её ведёт этот репо:
// regex-менеджер читает блок pin правила action-input-pin; тест читает настоящий файл настроек, а прочие образцы
// строит сам.
describe('renovate.json5: версия foundry в настройках канона', () => {
	const SETTINGS = 'packages/stack/canon/settings.json';
	const FOUNDRY_ACTION = 'foundry-rs/foundry-toolchain';
	const found = (ownRenovate.customManagers ?? []).filter((c) => c.depNameTemplate === 'foundry');
	const manager = found[0];
	const toRegExp = (s: string) => new RegExp(s, 'g');
	const covers = (c: { managerFilePatterns?: string[] }, f: string) =>
		(c.managerFilePatterns ?? []).some((p) => hits(p, f));
	const valuesIn = (text: string) =>
		(manager?.matchStrings ?? []).flatMap((m) =>
			[...text.matchAll(toRegExp(m))].map((x) => x.groups?.currentValue),
		);
	const foundryPin = (version: string) => ({
		tool: 'foundry',
		action: FOUNDRY_ACTION,
		input: 'version',
		prefix: 'v',
		version,
	});
	const otherPin = (version: string) => ({
		tool: 'other',
		action: 'owner/setup-tool',
		input: 'version',
		prefix: 'v',
		version,
	});
	const settingsText = readFileSync(join(ROOT, SETTINGS), 'utf8');
	const settings = JSON.parse(settingsText) as {
		rules: Record<string, { pins?: { action: string; version: string }[] } | undefined>;
	};
	const realPin = settings.rules['action-input-pin']?.pins?.find(
		(p) => p.action === FOUNDRY_ACTION,
	);
	const withRule = (pins: object[], indent: string | undefined) =>
		JSON.stringify(
			{ ...settings, rules: { ...settings.rules, 'action-input-pin': { pins } } },
			null,
			indent,
		);

	test('одна запись regex: github-releases, пакет foundry-rs/foundry, покрывает настройки канона', () => {
		expect(found).toHaveLength(1);
		expect(manager?.customType).toBe('regex');
		expect(manager?.datasourceTemplate).toBe('github-releases');
		expect(manager?.packageNameTemplate).toBe('foundry-rs/foundry');
		expect(covers(manager ?? {}, SETTINGS)).toBe(true);
	});

	test('версия находится в настоящих настройках канона', () => {
		expect(realPin?.version).toMatch(/^\d+\.\d+\.\d+$/);
		expect(valuesIn(settingsText)).toStrictEqual([realPin?.version]);
	});

	test('образец в одну строку между двумя другими pin: найдена только версия foundry', () => {
		const text = withRule([otherPin('9.9.9'), foundryPin('1.10.1'), otherPin('8.8.8')], undefined);
		expect(valuesIn(text)).toStrictEqual(['1.10.1']);
	});

	test('образец с pin другого action: версия foundry не находится', () => {
		expect(valuesIn(withRule([otherPin('9.9.9')], '\t'))).toStrictEqual([]);
	});

	// `[^{}]*` держит поиск внутри одного объекта pin: версия соседнего pin не должна достаться foundry.
	test('pin foundry с version до action и соседним pin: версия соседа не находится', () => {
		const first = { tool: 'foundry', version: '1.10.1', action: FOUNDRY_ACTION, input: 'version' };
		expect(valuesIn(withRule([first, otherPin('9.9.9')], '\t'))).toStrictEqual([]);
		expect(valuesIn(withRule([first, otherPin('9.9.9')], undefined))).toStrictEqual([]);
	});

	test('pin foundry без version и соседним pin: версия соседа не находится', () => {
		const first = { tool: 'foundry', action: FOUNDRY_ACTION, input: 'version' };
		expect(valuesIn(withRule([first, otherPin('9.9.9')], '\t'))).toStrictEqual([]);
		expect(valuesIn(withRule([first, otherPin('9.9.9')], undefined))).toStrictEqual([]);
	});

	test('pin foundry с version nightly: не находится', () => {
		expect(valuesIn(withRule([{ ...foundryPin('nightly') }], '\t'))).toStrictEqual([]);
	});

	test.each(['v1.10.1'])('extractVersionTemplate: %s даёт 1.10.1', (tag) => {
		const re = new RegExp(manager?.extractVersionTemplate ?? '(?!)');
		expect(re.exec(tag)?.groups?.version).toBe('1.10.1');
	});

	test.each(['nightly-2cebb37', 'nightly', 'stable', 'v1.11.0-rc1', '1.10.1'])(
		'extractVersionTemplate: %s не совпадает',
		(tag) => {
			expect(new RegExp(manager?.extractVersionTemplate ?? '(?!)').test(tag)).toBe(false);
		},
	);

	test('автослияние foundry выключено последним правилом, настройки канона вне группы canon pins', () => {
		const rules = ownRenovate.packageRules ?? [];
		const idx = rules.findLastIndex((r) =>
			(r.matchPackageNames ?? []).includes('foundry-rs/foundry'),
		);
		expect(idx).toBeGreaterThanOrEqual(0);
		expect(rules[idx]?.automerge).toBe(false);
		// Ни одно позднее правило не возвращает автослияние.
		expect(rules.slice(idx + 1).some((r) => r.automerge === true)).toBe(false);
		const group = rules.find((r) => r.groupName === 'canon pins');
		expect(group).toBeDefined();
		expect(
			(group?.matchFileNames ?? []).some((g) => g === SETTINGS || new Bun.Glob(g).match(SETTINGS)),
		).toBe(false);
	});
});

// Мажор Renovate — тег образа ghcr.io/renovatebot/renovate (вход renovate-version). ghcr.io не отдаёт время релиза,
// и при minimumReleaseAge без timestamp-optional обновление навсегда остаётся pending: PR на новый мажор не открыт.
test('renovate.json5: мажор Renovate не застревает без времени релиза', () => {
	const image = 'ghcr.io/renovatebot/renovate';
	// Образ — умолчание action: правило нужно, пока workflow Renovate продукта задаёт версию этому action.
	const product = process.env.STACK_PRODUCT_DIR;
	if (!product) throw new Error('STACK_PRODUCT_DIR is not set: see scripts/product.sh');
	expect(readFileSync(join(product, '.github/workflows/renovate.yml'), 'utf8')).toMatch(
		/uses: renovatebot\/github-action@\S+\n {8}with:\n(?: {10}.*\n)*? {10}renovate-version: /,
	);
	const rules = ownRenovate.packageRules ?? [];
	const idx = rules.findLastIndex((r) => r.matchPackageNames?.includes(image));
	const rule = rules[idx];
	expect(rule?.minimumReleaseAgeBehaviour).toBe('timestamp-optional');
	// Точный список и ни одного другого match*/exclude*: лишнее условие или '!' сузили бы правило.
	expect(rule?.matchPackageNames).toStrictEqual([image]);
	expect(Object.keys(rule ?? {}).filter((k) => /^(match|exclude)/.test(k))).toStrictEqual([
		'matchPackageNames',
	]);
	// Ни одно позднее правило не возвращает обязательное время релиза.
	expect(rules.slice(idx + 1).some((r) => r.minimumReleaseAgeBehaviour !== undefined)).toBe(false);
});
