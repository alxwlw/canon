// Раздел «Gates» README — то, по чему потребитель пишет свой вызов gates.yml, и входы самого workflow.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { ROOT } from '@alxwlw/stack-engine/internal/testkit.ts';
import { parse as parseYaml } from 'yaml';

export const inputs = (): Record<string, { default?: unknown }> =>
	(
		parseYaml(readFileSync(join(ROOT, '.github/workflows/gates.yml'), 'utf8')) as {
			on: { workflow_call: { inputs: Record<string, { default?: unknown }> } };
		}
	).on.workflow_call.inputs;

export function section(): string {
	const found = readFileSync(join(ROOT, 'README.md'), 'utf8')
		.split('\n### Gates\n')[1]
		?.split(/\n##/)[0];
	if (found === undefined) throw new Error('README: нет раздела «Gates»');
	return found;
}
