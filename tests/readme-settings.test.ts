import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { ROOT } from '@alxwlw/stack-engine/internal/testkit.ts';
import { WORKFLOW_FILE } from '@alxwlw/stack-engine/internal/toolchain-pins.ts';
import { expect, test } from 'bun:test';
import { parse as parseYaml } from 'yaml';

import { OWNER_SOURCE } from '../packages/stack/src/testkit-owner.ts';

// Настройка потребителя — `vars.*` и `secrets.*`, которые читают workflow-файлы канона. Таблица README перечисляет
// их руками, поэтому сверяется в обе стороны. То, что reusable workflow берут из настроек сами, описано и
// проверяется в alxwlw/stack.

type Workflow = {
	on?: { workflow_call?: { secrets?: Record<string, unknown> } | null } | string | string[] | null;
};

const SETTING = /\b(vars|secrets)(?:\.([A-Za-z_][\w-]*)|\['([^']+)'\])/g;

// Имена ищутся в разобранном YAML: комментарии в него не попадают. JSON.stringify пишет перевод строки
// как `\n`, и без замены буква `n` склеилась бы с `secrets` в начале следующей строки.
function settingsOf(text: string): string[] {
	const wf = parseYaml(text) as Workflow;
	const on = typeof wf.on === 'object' && !Array.isArray(wf.on) ? wf.on : null;
	const inputs = Object.keys(on?.workflow_call?.secrets ?? {});
	const found = new Set<string>();
	for (const m of JSON.stringify(wf)
		.replaceAll(/\\[nrt]/g, ' ')
		.matchAll(SETTING)) {
		const name = m[2] ?? m[3] ?? '';
		if (m[1] === 'vars') found.add(`variable ${name}`);
		else if (!inputs.includes(name)) found.add(`secret ${name}`);
	}
	return [...found].toSorted();
}

const CANON = OWNER_SOURCE.entries.filter((e) => WORKFLOW_FILE.test(e.dest)).map((e) => e.content);

// Строки таблицы раздела «Variables and secrets»: вид из второй ячейки, по записи на каждую часть первой
// ячейки между запятыми, в обратных кавычках она или нет; пустая ячейка даёт запись с пустым именем.
// Повторы не схлопываются: имя, названное в таблице дважды, — расхождение.
function readmeSettings(): string[] {
	const section = readFileSync(join(ROOT, 'README.md'), 'utf8')
		.split('\n## Variables and secrets\n')[1]
		?.split(/\n##/)[0];
	if (section === undefined) throw new Error('README: нет раздела «Variables and secrets»');
	const rows = section.split('\n').filter((line) => line.startsWith('|'));
	return rows
		.slice(2)
		.flatMap((row) => {
			const [, names = '', kind = ''] = row.split('|').map((cell) => cell.trim());
			return names
				.split(',')
				.map((part) => `${kind.replace(/s$/, '')} ${part.replaceAll('`', '').trim()}`);
		})
		.toSorted();
}

test('README: таблица «Variables and secrets» называет ровно то, что читают файлы канона', () => {
	const read = [...new Set(CANON.flatMap(settingsOf))].toSorted();
	// Сломанный отбор файлов дал бы пустой список, и пустая таблица прошла бы.
	expect(read.length).toBeGreaterThan(0);
	expect(readmeSettings()).toStrictEqual(read);
});

test('`settingsOf`: комментарий и секрет вызова — не настройки', () => {
	const yaml = [
		'on:',
		'  workflow_call:',
		'    secrets:',
		'      d:',
		'        required: false',
		'jobs:',
		'  j:',
		'    runs-on: ${{ vars.A }}',
		'    steps:',
		'      # secrets.E только в комментарии',
		'      - if: |',
		'          always() &&',
		"          secrets.B != ''",
		'        run: echo',
		'        env:',
		"          C: ${{ vars['C'] }}",
		'          D: ${{ secrets.d }}',
		'',
	].join('\n');
	expect(settingsOf(yaml)).toStrictEqual(['secret B', 'variable A', 'variable C']);
});
