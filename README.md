# canon

| Repository     | What it is                                                          | Go there to                                                   |
| -------------- | ------------------------------------------------------------------- | ------------------------------------------------------------- |
| `alxwlw/stack` | the tool: the engine, shared workflows and actions                  | fix or learn how sync, check and CI work, make your own canon |
| `alxwlw/canon` | the content: versions, rules and files of the author's repositories | bump a version, change a rule or a shared file                |

Toolchain canon for a family of repositories: one source of truth for lint/format config,
`tsconfig` presets, CI workflows, moon task definitions and pinned dependency versions, kept in
sync by a small CLI instead of copy-pasted by hand.

## What it is

The canon is three things:

- a **CLI** (`stack init | sync | check`) that seeds a repo with the canon's files, keeps them in
  sync, and fails CI the moment a repo's copy drifts from the canon;
- a **file canon**: `.editorconfig`, `.gitleaks.canon.toml`, `.yamllint`, `.markdownlint-cli2.jsonc`,
  `.prototools` (+ vendored `proto` plugins), `.oxfmtrc.jsonc`, `.oxlintrc.json`, `tsconfig.options.json`,
  GitHub Actions workflows and `moon` task files, chosen per repo **profile**;
- a **dependency catalog**: pinned versions for the shared toolchain (TypeScript, oxlint, oxfmt, …)
  and, opt-in, for common application libraries, synced into a pnpm workspace's
  `pnpm-workspace.yaml#catalogs`, each repo getting only the entries it refers to.

A repo adopts the canon once, drifts away from it never (or gets caught doing so in CI).

This README says what this canon chooses. How the command, its rules and the workflows work is described in
[alxwlw/stack](https://github.com/alxwlw/stack/blob/main/README.md): [commands and the config
file](https://github.com/alxwlw/stack/blob/main/docs/cli.md), [rule
groups](https://github.com/alxwlw/stack/blob/main/docs/rules.md), [workflows and
actions](https://github.com/alxwlw/stack/blob/main/docs/workflows.md). Words such as profile, group, drift, exception
and rollout are defined in [its glossary](https://github.com/alxwlw/stack/blob/main/GLOSSARY.md); the terms of this
canon alone are under [Terms](#terms).

## Who it's for

Repositories already on:

- **pnpm** workspaces with **moon** as the task runner
- **proto** for toolchain pinning (node/bun/pnpm/moon)
- **TypeScript 7**
- **oxlint** + **oxfmt** for lint/format (not eslint/prettier)

The CLI's sync/drift-check mechanism is generic, but the file contents this repo ships are opinionated
for that exact stack.

## Packages

This repository releases three packages, `@alxwlw/canon`, `@alxwlw/oxlint-config` and `@alxwlw/tsconfig`, in lockstep:
they always share one version number. The engine (`@alxwlw/stack-engine`) and `@alxwlw/repo-rules` come from
[alxwlw/stack](https://github.com/alxwlw/stack), with a version row of their own. The canon holds them at an exact
version, so a fix of the engine reaches a consumer through two releases: one of the engine, then one of the canon.

| Package                 | What it ships                                                                                                                                                                                                                          |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@alxwlw/canon`         | The `stack` CLI (`init`, `sync`, `check`) and the canon file/catalog sources it syncs                                                                                                                                                  |
| `@alxwlw/oxlint-config` | oxlint presets — `base`, `node`, `nest`, `react`, `next`, plus the `library` overlay — plus an in-house `stack` JS plugin; an object entry with the same presets and two [rule layers](./packages/oxlint-config/README.md#rule-layers) |
| `@alxwlw/tsconfig`      | TypeScript 7 `tsconfig` presets — `base`, `node`, `library`, `react`, `refs`, `nest`, `bun`                                                                                                                                            |

`@alxwlw/oxlint-config` and `@alxwlw/tsconfig` also work standalone — see each package's own README.
`@alxwlw/canon` is what wires all of it into a repo and keeps it there. It depends on the engine, so a consumer does
not install it.

This is the canon of its author; to make a canon of your own with alxwlw/stack, read [Your own canon](https://github.com/alxwlw/stack/blob/main/docs/canon-author.md).

## Quick start

A repository that already has its own lint, format or dependency bot setup reads [The first sync of an existing
repository](#the-first-sync-of-an-existing-repository) first.

In the root of a repository that has a `package.json`:

```bash
pnpm add -D --save-catalog-name=dev @alxwlw/canon   # add -w in the root of a pnpm workspace
npx stack init --profile node   # or contracts, infra
npx stack sync
pnpm install
npx stack check
```

`--save-catalog-name=dev` puts the version into the `dev` catalog, where this canon keeps it: with a plain range the
first `check` is red (`inline-version`). The command needs **bun** on `PATH`, and node too when it runs through `npx`
or `pnpm exec`.

`init` writes `.stack.jsonc`, `sync` seeds or updates the files and catalogs of the canon, and `check` writes nothing
and exits with `1` when something has drifted: wire it into CI. A repository without `package.json` (the `infra`
profile) installs nothing and runs the same commands as `bunx @alxwlw/canon`. What each command does, the config file,
catalogs, copies of pins, exceptions and exit codes: [Commands and the config
file](https://github.com/alxwlw/stack/blob/main/docs/cli.md).

To get later releases as pull requests, install the [`alxwlw-stack-bot`](https://github.com/apps/alxwlw-stack-bot)
GitHub App on the repository, set its secrets `STACK_BOT_APP_ID` and `STACK_BOT_PRIVATE_KEY` at the repository or the
organization level (without them the sync run fails), and merge the first sync into the default branch: see [Rollout to
consumers](#rollout-to-consumers). The Renovate workflow that the same `sync` writes needs its own pair,
`RENOVATE_APP_ID` and `RENOVATE_APP_PRIVATE_KEY`, or its run fails. With a private npm registry both also need the
variable `STACK_REGISTRY` (the host of the registry) and the secret `STACK_REGISTRY_TOKEN`; without the variable the
secret does nothing: [Variables and secrets](#variables-and-secrets).

`alxwlw-stack-bot` belongs to the author of this canon, and only the author issues its private key. Without the key,
apply a release by hand: `bunx @alxwlw/canon@<version> sync` runs the sync of that version, which also moves the entry
of the canon in the `dev` catalog. The steps that a sync pull request takes after the sync and before its commit are
yours to run by hand: [Sync pull request](https://github.com/alxwlw/stack/blob/main/docs/cli.md#sync-pull-request). For
a rollout of your own, make [a canon of your own](https://github.com/alxwlw/stack/blob/main/docs/canon-author.md).

## Profiles and groups

`profile` (required, set once by `init`) picks which canon files apply at all. `with` is a list of
opt-in groups layered on top — extra files, one more catalog to take packages from, or an extra check of `stack check`
(`peers`, `repo-rules`, `guardrails`), that not every repo on a profile needs.

| Profile     | For                                                                                                                                                                                                                                                                             |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `node`      | A TypeScript/Node service or library — the full canon: oxlint, oxfmt, tsconfig, moon tasks, Renovate (see [Dependency updates](#dependency-updates)).                                                                                                                           |
| `contracts` | A Hardhat/Solidity repo with a TypeScript test/deploy layer — same JS/TS canon as `node`.                                                                                                                                                                                       |
| `infra`     | A repo with no pnpm workspace/TS toolchain — canon reduces to what's stack-agnostic (editorconfig, gitleaks, yamllint, markdownlint, `.prototools`, one moon task, its own `stack-check` workflow, Renovate). Catalog checks are skipped when there's no `pnpm-workspace.yaml`. |

| Group                | Adds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Profiles                     |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| `libs`               | Catalog pins for common application libraries (a NestJS/Prisma/React-ish stack) and shared web packages (Vite, viem, Testing Library, …), written when the repo refers to them. A package enters a catalog of the canon when at least four consumers declare it, forks not counted; entries added earlier that fall below that stay                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | any                          |
| `moon-tasks`         | Syncs `.moon/tasks/{typescript,oxlint,oxfmt,bun-test}.yml` **verbatim** — Bun-run `typecheck` (`tsc --noEmit`), `lint`, `format`, `test` — for `node`/`contracts`; the task files hash the lockfile, `.prototools` and the package manifests, and `lint` also the oxlint config, root and per-project, under any of its names; seeds `stack.yml` (repo-owned) for every profile, the only file `infra` gets. `typecheck` is `--noEmit` and does not build project `references` (refs/nest presets) — override it with `tsc --build`, calling the compiler in the same form as the canon, `"$MOON_WORKSPACE_ROOT/node_modules/typescript/bin/tsc"` — not moon's workspace-root token, or its hash is its own in every checkout; override a task's args in a project's moon config file with `mergeArgs: 'replace'`; skip the group if you hand-roll moon tasks | `node`, `contracts`, `infra` |
| `knip`               | Syncs `knip.base.json` **verbatim** — the canon's base for unused-code detection; build your own knip config on top of it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `node`                       |
| `depcruise`          | Syncs the base dependency-cruiser config **verbatim** — import/architecture boundary rules; your own dependency-cruiser config pulls them in with `extends`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `node`, `contracts`          |
| `deploy`             | Syncs `scripts/ci/deploy-env.sh` **verbatim** — moves an environment to a commit: re-points its floating image tags, then pushes the `env/<name>` branch (see [Environment branch](#environment-branch))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `node`                       |
| `healthcheck`        | Syncs `scripts/healthcheck.mjs` **verbatim** — the container healthcheck that succeeds while the readiness key of a service is in Redis (see [Readiness key](#readiness-key)); the repository installs `ioredis` itself                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `node`                       |
| `renovate-post-sync` | Syncs `.github/workflows/renovate-post-sync.yml` **verbatim** — runs the repo's `stack:post-sync` script on Renovate branches and commits what it changed (see [Post-sync on Renovate branches](#post-sync-on-renovate-branches))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `node`, `contracts`          |
| `peers`              | Adds the `pnpm peers check` gate to `stack check`, against a committed baseline (see [Peer dependencies](https://github.com/alxwlw/stack/blob/main/docs/rules.md#peer-dependencies)); needs `pnpm-lock.yaml`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `node`, `contracts`          |
| `repo-rules`         | Adds the rules of `@alxwlw/repo-rules` to `stack check`, at the version the engine depends on and against the repo's own repo-rules baseline (see [Repo rules](https://github.com/alxwlw/stack/blob/main/docs/rules.md#repo-rules)); needs a git repository                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | any                          |
| `guardrails`         | Adds actionlint, shellcheck, gitleaks, hadolint, markdownlint-cli2 and yamllint to `stack check`, over the files git tracks; the versions are the pins in the repo's `.prototools` (four tools), the `@alxwlw/stack-engine` dependency (markdownlint-cli2) and a constant in the engine (yamllint, run through the pinned uv); gitleaks also scans the commits of a pull request, and the group requires `timeout-minutes`, `permissions` and `concurrency` in every workflow file (see [Guardrails](https://github.com/alxwlw/stack/blob/main/docs/rules.md#guardrails)); needs a git repository                                                                                                                                                                                                                                                             | any                          |
| `renovate`           | Deprecated, does nothing: Renovate is the canon's dependency bot for every profile. Still accepted so older `.stack.jsonc` files parse                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | —                            |

A group whose files do not apply to the profile is accepted and adds no files; a catalog or a check of the same name
still applies, whatever the profile.

```bash
npx stack init --profile node --with libs --with moon-tasks
```

The `stack.yml` seed defines one `stack-check` task that every moon project inherits. It runs from the
workspace root, where `.stack.jsonc` lives: `pnpm exec stack check`, or `bunx @alxwlw/canon check` on `infra`
(no `package.json` there). `moon run <project>:stack-check` checks the repo once; `moon run :stack-check`
repeats the same check for every project.

## What the canon pins

The files with their profiles and groups are listed in
[the manifest](packages/canon/canon/manifest.json), the versions in
[the catalogs](packages/canon/canon/catalogs.json) and the rules with their parameters in
[the settings](packages/canon/canon/settings.json).

### Files and catalogs

Some files are synced **verbatim** (the canon owns the content forever, e.g. `.prototools`, `.oxfmtrc.jsonc`); others
are **seeded once** and then belong to the repo (`create-if-absent`, e.g. .gitleaks.toml, `.oxlintrc.json`). The oxlint
seed also counts .oxlintrc.jsonc and `oxlint.config.{ts,mts}` as names of its config ([Files and
seeds](https://github.com/alxwlw/stack/blob/main/docs/cli.md#files-and-seeds)). A `.oxlintrc.json` seeded earlier stays
where it is and is still checked.

The canon has two catalogs: `dev`, for every repository with a `pnpm-workspace.yaml`, and `libs`, for one that also has
the `libs` group. Only the entries that a repository refers to are written
([Catalogs](https://github.com/alxwlw/stack/blob/main/docs/cli.md#catalogs)).

This canon holds these seeds to extending it (`canon-not-extended`):

| Seed                     | What it has to keep                                                                                           |
| ------------------------ | ------------------------------------------------------------------------------------------------------------- |
| the gitleaks seed        | an `[extend]` table whose `path` is the canon ruleset file next to it                                         |
| `.oxlintrc.{json,jsonc}` | an `extends` entry inside `@alxwlw/oxlint-config/`, such as `./node_modules/@alxwlw/oxlint-config/node.jsonc` |
| `oxlint.config.{ts,mts}` | an import of `@alxwlw/oxlint-config` itself, such as `import { node } from '@alxwlw/oxlint-config'`           |
| `tsconfig.options.json`  | an `extends` entry inside `@alxwlw/tsconfig/`, such as `@alxwlw/tsconfig/node.json`                           |

When each of these files is read and how to hold the finding: [A seed keeps extending the
canon](https://github.com/alxwlw/stack/blob/main/docs/cli.md#a-seed-keeps-extending-the-canon).

### Instructions for agents

A coding agent reads the instruction file of a repository before it writes code. The canon keeps a block there,
`## Shared toolchain`, with [its text](packages/canon/canon/files/agents.md): where the versions come from, which files
`sync` overwrites, what not to write (`any`, a promise nobody awaits, a disable comment without a reason) and what to run
before a commit. Repositories of the `node` and `contracts` profiles get it; `infra` does not.

The block stands between two markers in CLAUDE.md, or in AGENTS.md where that is the file the repository has; with
neither, `sync` creates CLAUDE.md. The rest of the file stays yours, byte for byte, and you may move the block with its
markers. A change between the markers is a finding of `check`, and `sync` restores the text.

To decline the block before the first `sync` brings it, an exception on the file that the finding names is enough. Once
the block is in the file, delete it with its markers and add the exception in one change: next to a fresh block the
exception alone is a `stale-exception` finding.

```jsonc
// .stack.jsonc
"exceptions": [{ "file": "CLAUDE.md", "reason": "this repository writes its own instructions" }]
```

How `sync` chooses the file and what each finding means: [Instructions for
agents](https://github.com/alxwlw/stack/blob/main/docs/canon-author.md#instructions-for-agents).

### Rules

On top of the files and catalogs, this canon turns on these rules of the engine; what each one does is in
[Findings](https://github.com/alxwlw/stack/blob/main/docs/cli.md#findings).

| Rule                                          | What this canon sets                                                                                                                                                                                                                                                                                                                                                |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `toolchain-pin`                               | a bare `latest` of a pinned tool is a version to replace; besides node, bun, pnpm and proto it follows moon (`@moonrepo/cli` in a Dockerfile and the `https://moonrepo.dev/install/moon.sh` installer), uv (the `version` input of `astral-sh/setup-uv`) and the tag of the `mcr.microsoft.com/playwright` image, which follows `@playwright/test` of catalog `dev` |
| `action-input-pin`                            | foundry in the `version` input of `foundry-rs/foundry-toolchain` (the number lives in the settings, a dependency bot moves it, so it is not written here)                                                                                                                                                                                                           |
| `release-age`, `release-age-exclude`          | `minimumReleaseAge` of at least 1440 minutes; own packages are those of the `@alxwlw/` scope                                                                                                                                                                                                                                                                        |
| `catalog-source`, `inline-version`            | a package of the canon comes from the canon's catalog                                                                                                                                                                                                                                                                                                               |
| `package-manager`, `engines-node`             | `packageManager` follows the pnpm pin, and `engines.node` has to allow the node pin                                                                                                                                                                                                                                                                                 |
| `renovate-preset`, `dependabot-config`        | Renovate with the preset of this repository at `#v1` is the only dependency bot (see [Dependency updates](#dependency-updates))                                                                                                                                                                                                                                     |
| `canon-not-extended`                          | the seeds in the table above                                                                                                                                                                                                                                                                                                                                        |
| `moon-toolchain-version`, `moon-v1-toolchain` | `.prototools` owns the tool versions, and moon's toolchain config sits under its moon 2 name                                                                                                                                                                                                                                                                        |
| `moon-default-branch`                         | `sync` writes `main`, the branch the canon's `stack` workflow runs on                                                                                                                                                                                                                                                                                               |

### Configs of the guardrails tools

The `guardrails` group reads configs that the canon syncs or seeds in every profile:

- gitleaks: the chain .gitleaks.toml (seeded, yours) → .gitleaks.canon.toml (canon) → gitleaks' default;
- yamllint: `.yamllint` (canon), which ignores the paths of `.yamllint-canon-ignores` (canon) and `.yamllint-ignores`
  (seeded, yours);
- markdownlint-cli2: .markdownlint-cli2.jsonc (canon), which reads `.markdownlintignore` (seeded, yours);
- the tools themselves: the pins of the canon's `.prototools` and the plugins in the moon proto plugins directory.

This README holds no version of yamllint and markdownlint-cli2: take it from the note of the run ([Running the tools by
hand](https://github.com/alxwlw/stack/blob/main/docs/rules.md#running-the-tools-by-hand)). PYYAML_VERSION and
PATHSPEC_VERSION are in the [yamllint module of the
engine](https://github.com/alxwlw/stack/blob/main/packages/engine/src/guardrails-yamllint.ts) that the run used: for a
release made from alxwlw/canon, the engine version that the canon package of that release pins. The file lies in
`packages/engine/src/` of alxwlw/stack; up to 1.19.0 it lay in `packages/stack/src/`.

### Holding a difference

A file or a version a repository has to keep different is held by an exception with its reason
([Exceptions](https://github.com/alxwlw/stack/blob/main/docs/cli.md#exceptions) lists what can be held):

```jsonc
// .stack.jsonc
{
	"profile": "node",
	"with": ["libs"],
	"exceptions": [
		{ "file": ".oxlintrc.json", "reason": "not yet migrated off a repo-local override" },
		{
			"catalog": "libs",
			"name": "react",
			"reason": "migrating off React 18, tracked in acme/app#123",
		},
	],
}
```

## Dependency updates

Renovate is the canon's only dependency bot; Dependabot is no longer seeded. `stack sync` brings two
files:

- The `renovate` workflow (canon, overwritten) runs Renovate every day at 06:00 UTC and on demand
  (`workflow_dispatch`, with a `debug` log level when a run needs explaining). It calls the reusable
  `alxwlw/stack/.github/workflows/renovate.yml@v1` under a GitHub App (`RENOVATE_APP_ID`, `RENOVATE_APP_PRIVATE_KEY`;
  the permissions it needs are listed in
  [Renovate](https://github.com/alxwlw/stack/blob/main/docs/workflows.md#renovate)). There is no PAT fallback since
  1.19.0: without the App secrets the run fails.
- `renovate.json5` (seeded once, yours to edit) extends `config:recommended`, the canon preset
  `github>alxwlw/canon//renovate/canon.json5#v1` and the automerge preset
  `github>alxwlw/canon//renovate/automerge.json5#v1` (see Automerge below). It isn't seeded when the repo already has a
  Renovate config under any name Renovate looks for (`renovate.json`, `.github/renovate.json5`, …).

The preset turns Renovate off for everything `stack sync` moves: `@alxwlw/*` packages and
`alxwlw/stack/...` workflow/action refs, the references to the presets of `alxwlw/canon`, the canon's catalogs (`dev`, and `libs` for repos with that
group), `packageManager`, `engines`, the `.prototools` pins and their copies: the `node` and `oven/bun` images
of Dockerfiles and the `node-version`, `bun-version` and `proto-version` inputs of workflow steps. It also switches off
the tag of the `mcr.microsoft.com/playwright` image (it follows `@playwright/test` of catalog `dev`) and the `version`
input of `astral-sh/setup-uv` and `foundry-rs/foundry-toolchain`; the actions themselves stay with Renovate. Without it the bot and the rollout would fight: Renovate bumps a pin, the next `stack sync` reverts it. The preset
is read from the floating `v1` tag, so a release updates it everywhere without a PR: the update arrives once the
release moves the `v1` tag of `alxwlw/canon`, and until then `#v1` still points at the previous release. The `@v1`
references are a different tag: it belongs to `alxwlw/stack` and follows the releases there.

Vulnerabilities come from osv.dev (`osvVulnerabilityAlerts`), so the App needs no Dependabot alerts permission. The
option is experimental, and compared with Dependabot alerts the repository loses advisories for GitHub Actions (osv.dev
has no ecosystem for them). What the preset switches off stays off for vulnerability fixes too: those versions move
with a canon release.

The presets used to live in `alxwlw/stack`, at `github>alxwlw/stack//renovate/canon.json5#v1`,
`github>alxwlw/stack//renovate/automerge.json5#v1` and `github>alxwlw/stack//renovate/night.json5#v1`. `sync` rewrites
these addresses to `alxwlw/canon` by itself; until it has, `check` reports each of them as a finding. An address written
in any other form, without a tag or with another one, is changed by hand.

One rule is not a switch-off: npm versions younger than a day are not proposed (`minimumReleaseAge: '1 day'`), except
vulnerability fixes, which skip the wait. In a repo that sets `minimumReleaseAge` itself pnpm still refuses a fixed
version that is too fresh: the PR shows a lock file error until the version is old enough or is added to
`minimumReleaseAgeExclude` in `pnpm-workspace.yaml` by hand (since version 45 Renovate does not add it by default).
Where `pnpm-workspace.yaml` sets `minimumReleaseAge` itself (strict mode), pnpm refuses a fresher version, so a
Renovate PR for it would leave the lock file stale and fail its checks; elsewhere pnpm 12's built-in 1-day
default is non-strict and falls back to an older version. The automerge preset, which comes later in `extends`,
raises the age to 3 days for the updates it merges. The preset also turns off Renovate's `renovate/stability-days`
commit status (`statusCheckNames`): a PAT without the Commit statuses permission got a 403 on it and the run failed (kept
for the App runs too).

The preset is wider than `sync`: Renovate stops moving some places that `sync` does not rewrite either, so nobody
moves them and they are changed by hand. They are:

- an image of `node`, `oven/bun` or `mcr.microsoft.com/playwright` pinned by digest, with a tag built from an `ARG`, named
  in `COPY --from`, or (Playwright) with a tag that has no `v` prefix;
- an image in a file `sync` does not read: a Dockerfile in a hidden directory such as `.devcontainer`, in `dist` or
  `build`, or a `Containerfile`;
- the `node-version`, `bun-version` and `proto-version` inputs, and the `version` input of `astral-sh/setup-uv` and
  `foundry-rs/foundry-toolchain`, in an action file outside the `.github` directory;
- every image and version input the preset switches off, and the foundry version, in a file held back by an
  exception.

An image under a registry or another namespace is not a pin copy and stays with Renovate, and so do the actions
themselves. A `pnpm@<version>` literal, `@moonrepo/cli@<version>` in a `RUN` line and the `moonrepo.dev/install/moon.sh`
installer are not something Renovate reads at all.

`stack check` fails when the Renovate config (the first one found, in Renovate's own lookup order) doesn't extend the
preset with exactly the `#v1` tag — no tag or `#main` would pull an unreleased canon — and when a Dependabot config (the
file dependabot, `.yml` or `.yaml`, in `.github`) exists. Neither can be held back by an exception. The former addresses
above are listed as moved presets, so `sync` replaces them ([Dependency
bot](https://github.com/alxwlw/stack/blob/main/docs/cli.md#dependency-bot)).

### The first sync of an existing repository

What the first `stack sync`, or the first sync-PR, of a repository with its own setup runs into:

- `check` goes red on `renovate-preset` if the repo already has its own Renovate config without the preset (add
  `github>alxwlw/canon//renovate/canon.json5#v1` to its `extends`), and on `dependabot-config` if a Dependabot config
  (the file dependabot, `.yml` or `.yaml`, in `.github`) exists (move its rules into the Renovate config and delete the
  file). The seeded `renovate.json5` is never written over an existing config, so add
  `github>alxwlw/canon//renovate/automerge.json5#v1` by hand if you want Automerge.
- `sync` rewrites the Dockerfiles and workflows whose copies lag behind `.prototools`, the moon, uv and bun copies, the
  Playwright image tag, the foundry `version` input, a bare `latest` of a pinned tool, and writes a missing
  `minimumReleaseAge` (as 1440). The rewrite can change a major inside an image (node, or the pnpm it installs), and
  the tag of a freshly pinned version may not be in the image registry yet: build the images from the branch before
  merging, or hold the file with an exception (`{ "file": "<path>", "reason": "…" }`) added in that same PR.
- `check` stays red on what only a hand can fix: a `foundry-rs/foundry-toolchain` step without the `version` input, a
  `minimumReleaseAge` below 1440, a package of the canon taken from another catalog that `sync` does not move
  (`catalog-source`: another major, an `overrides` entry, an entry with a YAML anchor), and a moon toolchain config
  left under its moon 1 file name (`moon-v1-toolchain`). Fix the place or hold it with
  `{ "file": "<path>", "rule": "<code>", "reason": "…" }`, and for a catalog entry with
  `{ "catalog": "<name>", "name": "<package>", "rule": "catalog-source", "reason": "…" }` (an `overrides` entry is not
  held by it: fix it).
- `sync` covers the canon's own packages in `minimumReleaseAgeExclude`; for a package of your own that you install on
  the day it is released, a bare name there saves editing the entry at every release: a written `minimumReleaseAge`
  turns on the strict mode of pnpm by default, so a younger version is not installed unless it is listed ([Release
  age](https://github.com/alxwlw/stack/blob/main/docs/cli.md#release-age)).
- `check` goes red on `canon-not-extended` where the gitleaks seed, the oxlint config or `tsconfig.options.json` does
  not extend the canon, typically a gitleaks config that still says `useDefault = true` or a `tsconfig.options.json`
  that spells every option out. `sync` does not fix it: restore the link (for gitleaks, replace `useDefault = true`
  with the `path` the finding names) or hold the file with an exception.
- When you write `oxlint.config.{ts,mts}`, delete the seeded `.oxlintrc.json`: [A seed keeps extending the
  canon](https://github.com/alxwlw/stack/blob/main/docs/cli.md#a-seed-keeps-extending-the-canon). For the presets and
  layers such a file imports, see [Rule layers](./packages/oxlint-config/README.md#rule-layers).

Before adding `"with": ["guardrails"]`, [run the tools by
hand](https://github.com/alxwlw/stack/blob/main/docs/rules.md#running-the-tools-by-hand) and add the keys of [workflow
hygiene](https://github.com/alxwlw/stack/blob/main/docs/rules.md#workflow-hygiene); for the group itself see
[Guardrails](https://github.com/alxwlw/stack/blob/main/docs/rules.md#guardrails).

### Automerge

An optional second preset lets Renovate merge the safe updates itself. Add it after the canon preset:

```json5
extends: [
  'config:recommended',
  'github>alxwlw/canon//renovate/canon.json5#v1',
  'github>alxwlw/canon//renovate/automerge.json5#v1',
],
```

What merges: `patch` updates of any dependency, `minor` updates of `devDependencies` and of GitHub Actions and
reusable workflows (only when the current version is 1 or later; not the `with` inputs, container images or
runners), and lock file maintenance where the repo enables it. What does not: `major` updates, `minor` updates of
runtime dependencies, and any `0.x` version, where a minor may break.

Renovate merges the pull request itself (not GitHub auto-merge) on its next run, and only when every check of the
branch is green; a branch without checks is not merged. It needs the GitHub App above; its bot, not the token owner, opens the PRs. A group merges whole or not at all: every update in it must
qualify (Renovate source, group generation: `upgrades.every((upgrade) => upgrade.automerge)`). Schedule, groups and `ignorePaths` stay with the repo.

Updates wait 3 days after the release before they merge, a guard against freshly published compromised versions
(`internalChecksFilter: 'strict'` keeps the wait even if a repo loosens that filter). Lock file maintenance has no such
wait: Renovate leaves its age to the package manager, so newer transitive versions are held only by the package manager's
own release age. A release with no timestamp (images on ghcr.io or quay.io, some private registries) has no wait and is
not held back. Renovate reads each branch's check runs before it merges, which is why it runs only under the GitHub App
above (a fine-grained PAT has no Checks permission). The branch is rebased only on a conflict,
not each time the base moves: otherwise Renovate rebases it on every run and a busy `main` outruns the merge (Renovate
source, branch reuse: `determineRebaseWhenValue`). It merges at most two PRs per run in a repo: after a merge it restarts
the repo job once (Renovate source, repository run: "Restarting repository job after automerge result").

A pull request that fixes a vulnerability does not wait the 3 days, and a patch fix merges by itself on the next run once
its checks are green. The reason is in Renovate's source: the vulnerability rule forces the `minimumReleaseAge: null` of
`vulnerabilityAlerts` over every other rule, and that default sets no `automerge`.

### Night window

An optional third preset, `github>alxwlw/canon//renovate/night.json5#v1`, sets `schedule: ['before 7am']` in
`Europe/Warsaw` and `updateNotScheduled: false`: Renovate creates and rebases branches only at night, so the CI wave of
its PRs lands on idle runners. A branch that gets a conflict during the day waits for the night; the checkbox in its PR
rebases it on the next run.
Add it after the automerge preset. A repo's own `schedule` replaces it whole. Vulnerability PRs ignore any schedule
(Renovate's design), and automerge still happens on runs outside the window.

The window needs a run inside it. In some accounts GitHub starts the canon's 06:00 UTC cron 9–13 hours late
(measured 2026-11-30), so a repo there needs its own night dispatch: a host timer running
`gh workflow run renovate.yml` at 02:00 UTC, for example. Without a run inside the window the preset stops regular
updates.

### Post-sync on Renovate branches

Renovate bumps versions and runs no `stack:post-sync` script, so generated files that follow a version go stale on its
branch. The group `renovate-post-sync` closes that: `stack sync` writes the `renovate-post-sync` workflow (a file of
your own at that path is overwritten), which runs the script of the root `package.json` on every push to a `renovate/**`
branch and commits what it changed. It needs the script and the App Renovate runs under (`RENOVATE_APP_ID`,
`RENOVATE_APP_PRIVATE_KEY`; Repository: Contents read and write). What the script has to be ready for, and what to do
when a job fails: [Post-sync on Renovate
branches](https://github.com/alxwlw/stack/blob/main/docs/workflows.md#post-sync-on-renovate-branches).

```jsonc
// .stack.jsonc
{ "profile": "node", "with": ["renovate-post-sync"] }
```

## Deploy and readiness

### Environment branch

The `deploy` group syncs `scripts/ci/deploy-env.sh`. The contract it keeps: the branch `env/production` or
`env/staging` points at the commit that is deployed to that environment, and the floating tag of each image points
at the image of that commit. The script moves the tags first (`docker buildx imagetools create`) and pushes the
branch after that, so whatever deploys on the push (Dokploy or another listener of the branch) pulls the new image.

| Env             | Required | Value                                                                                                                 |
| --------------- | -------- | --------------------------------------------------------------------------------------------------------------------- |
| `ENVIRONMENT`   | yes      | `production` or `staging`                                                                                             |
| `SHA`           | yes      | the full 40-character commit sha                                                                                      |
| `IMAGES`        | yes      | `<repository>:<floating tag>` entries on one line, separated by spaces; a registry with a port is refused with code 2 |
| `SOURCE_TAG`    | no       | the immutable tag to promote; default `SHA`                                                                           |
| `REMOTE`        | no       | the git remote; default `origin`                                                                                      |
| `PUSH_FLAGS`    | no       | extra flags of `git push`, such as `--no-verify`                                                                      |
| `GITHUB_OUTPUT` | no       | set by GitHub Actions; the script appends `action=<value>` to the file it names                                       |

`action` says what happened:

- `deployed` — the tags were moved and the branch was created or moved forward to `SHA`;
- `already-deployed` — the branch is at `SHA` already: the tags are pointed at its image again and nothing is pushed;
- `superseded` — the branch holds a newer commit (a re-run of an older run): nothing is moved.

Exit codes: `0` — `deployed`, `already-deployed` or `superseded`; `1` — the history of the branch diverged from
`SHA`, or the remote cannot be read; `2` — bad inputs. A failed promote, fetch or push ends the run with the non-zero
code of `docker` or `git`.

The job needs the history (`fetch-depth: 0`), the permission to push the branch, a `docker` login to the registry,
and images already tagged with `SOURCE_TAG`.

Runs that deploy one environment must be serialised, one at a time (`concurrency` with the group
`deploy-<environment>` and `cancel-in-progress: false`): the script is not atomic. When a newer run finishes after an
older run has read the branch and before it moves the tags, the older run points the tags back at its own image: the
branch names the newer commit, the tags the older image.

| What you see                                                        | What is left                                                                                                 | What to do                                                                                                                             |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| `its history diverged`, exit 1, in a clone without history          | nothing moved                                                                                                | set `fetch-depth: 0` and run again; check this before you touch the branch                                                             |
| `its history diverged`, exit 1, with the full history               | nothing moved                                                                                                | move the branch by hand, on purpose: the canon ships no rollback workflow, whatever the error message says                             |
| `docker` fails on the second or a later image                       | the tags of the images before it moved; the rest and the branch did not                                      | re-run the same commit                                                                                                                 |
| `git push` is rejected                                              | every tag moved, the branch did not                                                                          | remove the cause and re-run the same commit; if a newer commit has reached the branch by then, re-run that one                         |
| race: the older run had a push to make, and it fails, push rejected | the branch names the newer commit, the tags the older image                                                  | re-run the newer commit; a re-run of the older one ends `superseded` and moves nothing                                                 |
| race: the older run was `already-deployed`, and it ends green       | the same, and nothing shows it                                                                               | re-run the newer commit                                                                                                                |
| green run, `IMAGES` with a line break or of spaces only             | the branch moved; no image after the first line was promoted, and none at all when the first line names none | put `IMAGES` on one line and re-run the same commit; a value written in the workflow itself takes a new commit, with images of its own |

`sync` does not set the executable bit, so call the script through `bash`. A whole workflow; the images tagged with
the commit are pushed before it, for example by a job that this one `needs`:

```yaml
name: deploy
on: workflow_dispatch
permissions: { contents: write, packages: write }
jobs:
  deploy:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    concurrency: { group: deploy-staging, cancel-in-progress: false }
    steps:
      - uses: actions/checkout@v7
        with:
          fetch-depth: 0
      - uses: docker/login-action@v4
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}
      - id: deploy
        run: bash scripts/ci/deploy-env.sh
        env:
          ENVIRONMENT: staging
          SHA: ${{ github.sha }}
          IMAGES: ghcr.io/acme/api:staging ghcr.io/acme/web:staging
```

A push made with `GITHUB_TOKEN` starts no Actions workflow. When a workflow or a check has to run on
`env/<environment>`, give `actions/checkout` a GitHub App installation token in its `token` input.

### Readiness key

The `healthcheck` group syncs `scripts/healthcheck.mjs`. The contract it keeps: a service is ready while the key
`sg:service:healthy:<name>` is in Redis. The service itself writes it, with the value `1` and an expiry of 15
seconds, again every 5 seconds; the canon ships no code for that side. The script only asks whether the key exists.

`<name>` is the argument of the script, and the writer and the compose file have to agree on it. It goes into the key
as it is, so it can be a compound one, such as `plugin:<plugin>:<service>`.

| Env              | Default     | Value                                              |
| ---------------- | ----------- | -------------------------------------------------- |
| `REDIS_URL`      | —           | a Redis URL, used instead when set and not empty   |
| `REDIS_HOST`     | `localhost` | the host                                           |
| `REDIS_PORT`     | `6379`      | the port                                           |
| `REDIS_USERNAME` | —           | the user                                           |
| `REDIS_PASSWORD` | —           | the password, sent only together with the username |
| `REDIS_DB`       | `0`         | the database number                                |

With `REDIS_URL` set, the other variables are ignored. The rule about the password is a rule of those variables: a
bare `REDIS_PASSWORD` would be `AUTH` as the user `default`, and where that user is disabled it fails the whole
connection. So a Redis that has only `requirepass` needs `REDIS_USERNAME=default` next to the password, or
`REDIS_URL`. A URL is passed to `ioredis` as it is, so a password in it without a username is sent as `default`.

The output never holds the address, the user or the password, because Docker keeps it in the health log of the
container. The script prints its own lines only and drops whatever `ioredis` or the runtime would write, a `DEBUG`
trace included. A check that could not ask Redis prints `healthcheck error: <reason>`. The reason is the code of the
system error (`ECONNREFUSED`, `ENOTFOUND`, `ETIMEDOUT`, `ENOENT`), the first word of an error reply of Redis
(`WRONGPASS`, `NOAUTH`, `NOPERM`, `ERR`), or `connection failed` when there is neither.

When Redis refuses `SELECT`, for a database number it does not have, `ioredis` goes on with database 0. The check
prints `healthcheck warning: SELECT refused (ERR), database 0 was asked`, and the exit code is that of database 0.

Percent-encode the user and the password in `REDIS_URL`: a URL that does not parse ends with
`healthcheck error: REDIS_URL is not a valid URL`, and one that still parses may point somewhere else.

The key belongs to the name and not to the container: after a redeploy the key of the old container answers for up to
15 seconds, and replicas of one name answer for each other. So this check alone is no proof of a deploy.

`ioredis` is a dependency of your repository: the group adds none. The script is written for `ioredis` 6; with an
older one the output stays as clean, but the reason may be another code. It has to resolve from the directory of the file
in the image, that is from `node_modules` in `scripts/` or above it. The script imports nothing else of the
repository, so copying this one file is enough. With the `knip` group add `scripts/healthcheck.mjs` to `entry` of
your own knip config: otherwise `knip` reports the file and `ioredis` as unused.

`sync` does not set the executable bit, so call the script through `node` or `bun`. Paths are relative to `WORKDIR`:

```dockerfile
# Node image
COPY scripts/healthcheck.mjs scripts/
HEALTHCHECK --interval=10s --timeout=5s --retries=3 CMD ["node", "scripts/healthcheck.mjs", "api"]
```

```dockerfile
# Bun image
COPY scripts/healthcheck.mjs scripts/
HEALTHCHECK --interval=10s --timeout=5s --retries=3 CMD ["bun", "scripts/healthcheck.mjs", "api"]
```

Keep the `--timeout` (`timeout` in a compose file): the script sets no deadline on a reply, so against a Redis that
accepted the connection and stays silent it does not end by itself.

Exit codes: `0` — the key exists; `1` — it does not, or Redis could not be asked (then the reason is on stderr); `2` —
no service name.

## Variables and secrets

What the workflow files of the canon read from the settings of a consumer, at the repository or the organization
level. None of the variables is required.

| Name                                          | Kind     | Read for                                                                                                                                                 | Without it                                                                |
| --------------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `STACK_REGISTRY`                              | variable | the host of a private npm registry, in the check, sync, Renovate and post-sync workflows                                                                 | no registry is set up                                                     |
| `STACK_SYNC_BASE`                             | variable | the base branch of the sync PR                                                                                                                           | the default branch                                                        |
| `STACK_REGISTRY_TOKEN`                        | secret   | the read token of that registry                                                                                                                          | needed only with `STACK_REGISTRY`                                         |
| `STACK_BOT_APP_ID`, `STACK_BOT_PRIVATE_KEY`   | secrets  | the ID and the private key of the GitHub App that opens the sync PR (see [Rollout to consumers](#rollout-to-consumers))                                  | the sync run fails                                                        |
| `RENOVATE_APP_ID`, `RENOVATE_APP_PRIVATE_KEY` | secrets  | the ID and the private key of the GitHub App Renovate runs under and the post-sync commit is pushed with (see [Dependency updates](#dependency-updates)) | the Renovate run fails, and so does a post-sync run with a change to push |

The reusable workflows also read the variable `RUNNER_LABEL` themselves ([Variables and
secrets](https://github.com/alxwlw/stack/blob/main/docs/workflows.md#variables-and-secrets)). The check workflow of the
`infra` profile passes no registry. A repository opts in to a private npm registry by setting the two `STACK_REGISTRY`
names: for `acme/app` in GitHub Packages, the variable `STACK_REGISTRY=npm.pkg.github.com` and the secret
`STACK_REGISTRY_TOKEN`.

The five canon workflow files that `stack sync` writes into a consumer (two check variants, the sync, the renovate and,
with its group, the post-sync workflow) declare `permissions: contents: read`; for the sync one that is a ceiling kept
in reserve. Each also declares a `concurrency` group; where the called job queues, the group of the canon file holds
`github.run_id`, so the two never collide ([Permissions and
concurrency](https://github.com/alxwlw/stack/blob/main/docs/workflows.md#permissions-and-concurrency)). No canon file
calls the `gates` workflow: your own caller passes `registry` and `registry-token` itself
([Gates](https://github.com/alxwlw/stack/blob/main/docs/workflows.md#gates)).

The `stack-check` workflow file is synced verbatim, so another `with:` entry in it is drift, `gitleaks: true` included:
enable the [secret scan](https://github.com/alxwlw/stack/blob/main/docs/workflows.md#secret-scanning) from a workflow of
your own.

## Terms

The terms of this canon; words in bold such as **Canon file** and **Group** are defined in
[the glossary of alxwlw/stack](https://github.com/alxwlw/stack/blob/main/GLOSSARY.md).

**Environment branch**:
`env/production` or `env/staging`, the branch that points at the commit deployed to that environment, while the floating tag of each image points at the image of that commit; the tags are moved first and the branch is pushed after them. The **Canon file** that moves both is the deploy script of this canon (group `deploy`); see [Environment branch](#environment-branch).
_Avoid_: deploy branch, release branch

**Readiness key**:
`sg:service:healthy:<name>`, the Redis key that says a service is ready while it exists; the service writes it with an expiry, and the container healthcheck only asks for it. The **Canon file** that asks is the healthcheck script of this canon (group `healthcheck`); see [Readiness key](#readiness-key).
_Avoid_: heartbeat, health key

**Bundle**:
A set of catalog entries that pin each other exactly and must move together: the Renovate of the canon repository bumps them in one branch, major and minor alike, and inside each version group they share one version within each catalog. A bundle is a record of [the bundle list](packages/canon/canon/bundles.json) of the canon package: the glob patterns it matches (as in Renovate's `matchPackageNames`, no negation or regex), the names every catalog holding the bundle must have, and the groups of patterns with one version. Only the tests of the canon read it, against its catalogs and the Renovate config of its repository; it is not part of `Canon`.
_Avoid_: group (a **Group** is a slice switched on through `with`), package family

**Fixture**:
A term of the tests of this repository: a minimal consumer holding only its seed, which contains no canon file at all, seed-strategy ones included (typically a config file, a `package.json` and a workspace file without catalogs). Tests copy it and run a sync to obtain what a real consumer would have.
_Avoid_: snapshot, example repo

**Dogfood test**:
A term of the tests of this repository: a test asserting that its root files stay equal to the canon's, because the repository does not run `stack sync` on itself.
_Avoid_: self-check

## Releases

The three packages of this repository share one semver version, tagged `vX.Y.Z`. What changed is in each package's
`CHANGELOG.md`, from the first release after 1.22.0. The engine and `@alxwlw/repo-rules` are released from
`alxwlw/stack`, with versions of their own. Publishing runs through npm's trusted publishing (OIDC from GitHub Actions —
no long-lived npm token in CI), and a floating `v1` tag of this repository moves the Renovate presets for consumers
(`#v1`); the workflows and actions they call at `@v1` live in `alxwlw/stack`. A consumer takes the package from the
`dev` catalog, which `sync` keeps at the version of the canon it applies:

```jsonc
// package.json
{
	"devDependencies": {
		"@alxwlw/canon": "catalog:dev",
	},
}
```

How a release goes out: [docs/release.md](docs/release.md).

### Keeping the canon current

Renovate runs on this repo too (`.github/workflows/renovate-self.yml`, every day at 06:00 UTC, needs the same App
secrets). Unlike a consumer it does not extend the canon preset — moving the
canon's pins is its job. The engine and `@alxwlw/repo-rules` move together in one PR, the `engine` group, a day after
their release: a patch of it merges by itself once the checks are green, a minor waits for a person. One version lives in several places here: the canon
(`packages/canon/canon/files/prototools`, `canon/catalogs.json`) and this repo's own toolchain
(`.prototools`, `pnpm-workspace.yaml`, `package.json#packageManager`). Renovate moves each dependency in both
places at once, because the dogfood tests fail when the root and the canon disagree: minor and patch bumps land in the `canon pins` PR, major bumps in their own `major-canon-pins` PR.
A `canon pins` PR in which every update is a patch or a minor `devDependencies` bump is merged by Renovate itself (this repo extends the automerge preset);
merge any other one at a time by hand. Renovate rebases the remaining ones on its next run or on a manual
`workflow_dispatch`. Merging changes nothing for consumers until a release: tag it, and the rollout
below carries the new pins out.

Vulnerabilities come from osv.dev here too (`osvVulnerabilityAlerts`). The canon preset switches the canon's catalogs off
in consumers, so a fix for a pinned version starts in this repo: Renovate opens a `[SECURITY]` PR per package, outside
the `canon pins` group and without the release-age wait, and a patch fix is merged like any other patch. Consumers get
it with the next release. Renovate checks npm versions this way, not the tools taken from GitHub releases
(actionlint, shellcheck, gitleaks, hadolint).

### Rollout to consumers

A release pushes itself out. When `publish` succeeds, the canon dispatches its sync workflow, `stack-sync`, in every
repository where the [`alxwlw-stack-bot`](https://github.com/apps/alxwlw-stack-bot) GitHub App is installed and that
workflow is active on the default branch; it runs `stack sync-pr` for the new version and, if anything changed, opens a
PR on branch `stack/v<version>`. The first adoption is a PR you open yourself with `stack init` and `stack sync`. The
run needs the secrets `STACK_BOT_APP_ID` and `STACK_BOT_PRIVATE_KEY` of that App ([Variables and
secrets](#variables-and-secrets)). Only the author of this canon issues the private key of the App, so a repository
without it takes a release by hand ([Quick start](#quick-start)).

A consumer picks the base of its sync with the repository variable `STACK_SYNC_BASE` (for a repo whose default branch
only takes merges from another). A `stack:post-sync` script in the root `package.json` runs in the sync, so that
regenerated files land in the same PR. STACK_SYNC_INSTALL is no longer read: the repository decides itself by having
a root `package.json` or not. A consumer's copy of the sync workflow made before 1.12.0 still passes the variable as the
`install` input on its first sync (`false` becomes `--no-install`), and that sync PR replaces the copy. The sync
workflow runs `@alxwlw/canon`, which has no version older than 1.30.0: dispatching an older one fails with
`No version matching` and changes nothing.

How the rollout and the sync work: [Sync and
rollout](https://github.com/alxwlw/stack/blob/main/docs/workflows.md#sync-and-rollout) and [Sync pull
request](https://github.com/alxwlw/stack/blob/main/docs/cli.md#sync-pull-request); the order of a release here:
[docs/release.md](docs/release.md).

## Docs

The pages of [alxwlw.com/docs/canon](https://alxwlw.com/docs/canon) are built from this README and the other documents
that `push.paths` of [`site-docs.yml`](.github/workflows/site-docs.yml) lists. A push to `main` that changes one of
them rebuilds the site. A pull request that can change the pages (it changes a Markdown file, an image or that
workflow, or deletes a file) first builds the site with its documents, and a broken link fails the check.

The documents of the engine and the workflows are in alxwlw/stack and are shown on
[alxwlw.com/docs/stack](https://alxwlw.com/docs/stack):
[commands](https://github.com/alxwlw/stack/blob/main/docs/cli.md), [rule
groups](https://github.com/alxwlw/stack/blob/main/docs/rules.md), [workflows and
actions](https://github.com/alxwlw/stack/blob/main/docs/workflows.md) and [your own
canon](https://github.com/alxwlw/stack/blob/main/docs/canon-author.md).

How to report a vulnerability, and what a repository trusts when it takes this canon: [SECURITY.md](SECURITY.md).

## License

MIT — see each package's own `LICENSE`. `@alxwlw/oxlint-config` additionally ships a `NOTICE` for one
rule ported from a private original that is no longer kept in lockstep with it.
