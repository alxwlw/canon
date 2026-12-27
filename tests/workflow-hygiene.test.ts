import { PR_CANCEL_CONCURRENCY as EXPECTED } from '@alxwlw/stack-engine/internal/testkit-step.ts';
import { checkWorkflowHygiene } from '@alxwlw/stack-engine/internal/workflow-hygiene.ts';
import { expect, test } from 'bun:test';
import { parse as parseYaml } from 'yaml';

import { ownWorkflows, type Workflow } from './testkit-calls.ts';

// Гигиена своих workflow репозитория: permissions, concurrency, timeout-minutes. Канон-файлы — в
// packages/stack/src/owner-workflow-hygiene-dogfood.test.ts.

const own = ownWorkflows();

test('свои workflow репозитория проходят гигиену', () => {
	expect(own.size).toBeGreaterThanOrEqual(4);
	expect(checkWorkflowHygiene(own)).toEqual([]);
});

test('ci.yml: PR отменяет, push — нет', () => {
	const ci = parseYaml(own.get('.github/workflows/ci.yml') ?? '') as Workflow;
	expect(ci.concurrency).toStrictEqual(EXPECTED);
});
