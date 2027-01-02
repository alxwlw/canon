# Releasing the canon

How a release of this repository goes out, step by step. The workflows named here are the source of truth; this page
explains the order. For what consumers see, read [README.md](../README.md), «Releases». The reusable workflows and the
`stack-engine` command come from [alxwlw/stack](https://github.com/alxwlw/stack); how they work inside is described in
[its release page](https://github.com/alxwlw/stack/blob/main/docs/release.md) and is not repeated here.

## Versioning

The three packages under `packages/*` share one version, and so do their entries in
`packages/canon/canon/catalogs.json`. A release is a tag `vX.Y.Z` on the commit that carries that
version. Prerelease tags (`vX.Y.Z-rc.N`) are not supported. `publish.yml` publishes without `--tag`, and npm 11 refuses a
prerelease version without one, so nothing is published.

The engine (`@alxwlw/stack-engine`) and `@alxwlw/repo-rules` are released from alxwlw/stack, with a version row of their
own. This repository pins them to an exact version; a release here does not change those pins, Renovate does (the
`engine` group). So a fix of the engine reaches a consumer through two releases: one of the engine, then one of the canon.

- Bump the minor when a consumer's `check` can turn red after the update, or when the canon gained an
  input or a group. Anything else is a patch.
- Nobody edits a version by hand: `pnpm run release:version` writes it, and the publish workflow refuses a
  tag that disagrees with any package.

## Changesets

A change a consumer will notice ships with a file in `.changeset/`, in the same PR:

```bash
pnpm changeset --minor @alxwlw/canon -m 'The canon gains the `foo` input.'
```

- **Package**: the one whose behaviour changed. The other two get the same version through the `fixed`
  group in `.changeset/config.json`.
- **Level**: the minor and patch rule above. `--major` starts a new major, see
  [A new major](#a-new-major).
- **Text**: what the consumer has to know, or do, after the update. This repository is public: no names of
  consumers, people or internal tasks.

[Changesets](https://github.com/changesets/changesets) collects these files into the next version and into
`packages/*/CHANGELOG.md`. `pnpm changeset status` shows what is waiting. `changeset publish` and
`changeset git-tag` are not used: they tag each package, and `publish.yml` runs on one tag for all three.

## Cut a release

1. Branch from a fresh `main`.
2. An engine update that Renovate merged brings no changeset, and `release:version` fails when there is none: add
   the changeset in the release PR.
3. Run `pnpm run release:version`. It runs three steps:
   - `changeset version` takes the version from the changesets, writes it into every `packages/*/package.json`,
     adds an entry to each `packages/*/CHANGELOG.md` and deletes the used changesets. Without a changeset it fails and
     changes nothing.
   - `pnpm exec stack-engine sync-version` writes the same version into the entries of `canon/catalogs.json` that name
     these packages, which Changesets does not know about.
   - `pnpm install --lockfile-only` brings the lockfile up to date, so that CI with `--frozen-lockfile` passes.

   `pnpm exec stack-engine version X.Y.Z` still sets an explicit version everywhere, without a changelog.

4. Read the diff: the version and the changelog texts. A new package under `packages/*` is picked up by `stack-engine`
   and by the `publish` job by itself; only the first release of a new package name needs work by hand (see
   [First release of a new package name](#first-release-of-a-new-package-name)).
5. Run the repository gates:

   ```bash
   STACK_PRODUCT_DIR="$(scripts/product.sh)" bun test
   pnpm exec oxlint --type-aware
   pnpm exec oxfmt --check .
   pnpm exec tsc --build
   pnpm exec stack-engine schema --check
   proto run actionlint -- -color
   ```

   `scripts/product.sh` prints the directory with alxwlw/stack at its `v1`. Without `STACK_PRODUCT_DIR` the tests that
   compare this repository with the workflows there are skipped on a developer's machine.

6. Open a PR titled `chore(release): X.Y.Z` and merge it.

## First release of a new package name

The npm page is built from the package alone, not from the root README: a new package brings its own
`README.md`, `description`, `keywords` and `repository` (`scripts/npm-page.test.ts`). The page
changes only with a release.

`publish.yml` publishes through trusted publishing, and trusted publishing is configured on an existing
package. So before the first tag that carries a new package, the owner publishes a stub `0.0.0-bootstrap.0`
with the dist-tag `bootstrap` from their own account and sets up `npm trust github <name> …` for
`publish.yml` of this repository. Check with `npm view <name> dist-tags`.

## Tag and publish

1. If this repository has no tag of the major yet (`v1` for a `1.x` release), first run
   `gh workflow disable rollout.yml`, so that the release does not roll out by itself (see
   [The first v1](#the-first-v1)). Then, on the merge commit, create an annotated tag and push it:

   ```bash
   git tag -a vX.Y.Z -m vX.Y.Z <merge commit>
   git push origin vX.Y.Z
   ```

2. `publish.yml` runs on tags matching `v[0-9]*.[0-9]*.[0-9]*` only. The floating `v1` tag does not
   match, so moving it never starts a second publish.
3. Job `selftest` runs the test, lint, format and typecheck gates.
4. Job `publish` calls `canon-publish.yml@v1` of alxwlw/stack. It refuses a tag that disagrees with any package
   (`stack-engine check-tag`) and publishes every package under `packages/` with `--provenance`, through npm trusted
   publishing (OIDC, no npm token). Trusted publishing is set up for the name of the calling file, `publish.yml`.
   A version that is already in the registry is skipped, so a re-run after a partial publish finishes the rest.
   After publishing, the job waits (60 attempts, 10 s apart) until the registry lists every published version and
   serves its tarball, and goes green only then.

## GitHub Release

`github-release.yml` starts, like the rollout, after a `publish` run that a tag push started and that succeeded. It
calls `canon-github-release.yml@v1` of alxwlw/stack, which writes the GitHub Release of the tag from what
`packages/*/CHANGELOG.md` say about the version
([GitHub Release](https://github.com/alxwlw/stack/blob/main/docs/workflows.md#github-release)). Nothing has to be done
by hand.

To write it again, or to write the release of an earlier tag:

```bash
gh workflow run github-release.yml -f tag=vX.Y.Z
```

A second run rewrites the title and the text, so an edit made by hand on GitHub is lost.

It is a workflow of its own, not a job of `publish.yml`: the rollout waits for a successful publish. A failure here
does not stop the rollout; fix the cause and run the command above.

## Rollout

`rollout.yml` starts after a `publish` run that a tag push started and that succeeded, or by hand with the name of the
tag. It calls `canon-rollout.yml@v1` of alxwlw/stack, which dispatches `stack-sync` with the version on the default
branch of every consumer: every repository of an installation of the GitHub App that is not archived, not disabled and
has this workflow active. There is no list to join. The App credentials are the secrets `STACK_BOT_APP_ID` and
`STACK_BOT_PRIVATE_KEY`.

The dispatches go out in waves: `ROLLOUT_WAVE_SIZE` consumers at a time (default 4), with a pause of
`ROLLOUT_WAVE_PAUSE_MINUTES` between waves (default 15, `0` for none). Both are repository variables. All consumers at
once would load their shared runners enough to fail tests with a time limit.

This repository is public, so the log carries counters only:
`installations: 2, consumers: 3, dispatched: 3, failed: 0`. A run with `failed > 0` or with `consumers: 0` ends red.

On the consumer side the sync workflow of alxwlw/stack runs `bunx @alxwlw/canon@X.Y.Z sync-pr`, and `stack sync-pr` opens the PR (see
[README.md](../README.md), «Rollout to consumers»). If a consumer's runner sees the registry later than the publisher
did, the run fails before anything is changed, with `No version matching "X.Y.Z" found` or a 404 on a tarball. Re-run
that consumer with the command at the end of «After a release».

### Dispatch a release again

```bash
gh workflow run rollout.yml -f version=vX.Y.Z
```

Runs the same rollout for a released version, 1.30.0 or later (`@alxwlw/canon` has no older one: a consumer's run
fails with `No version matching` and changes nothing), without a publish: every consumer gets the dispatch, and a consumer that
already has a sync PR of that version gets it updated. Give the name of the tag: with it the run waits for the automatic
rollout of that release, if one is still going. A bare `X.Y.Z` is accepted too and does not wait.

### List the consumers

Run `pnpm exec stack-engine rollout --list` from the repository root with `STACK_BOT_APP_ID` and
`STACK_BOT_PRIVATE_KEY` in the environment. It prints the repositories the next rollout would reach, one per line, then
the counters. It dispatches nothing and needs no `VERSION`. Run it before tagging a release whenever the set of
consumers changed. It exits 1 when it could not read
an installation or the workflow of one of its repositories, and when there is no consumer. It refuses to run in
Actions, because the log of this repository is public and this is the one mode that prints repository names.

### VERSION arrives with the tag prefix

For a tag push, `github.event.workflow_run.head_branch` is the tag name (`v1.2.3`), not the bare version.
`rollout.yml` passes it (or the `version` of a manual run) on as it is, and `stack-engine rollout` removes the leading
`v` and refuses anything that is not a version, so a stray ref such as `main` is not fanned out to the consumers.

## Move the floating v1 tag

The `v1` tag of this repository moves one thing: the Renovate presets, which consumers read at `#v1` (`canon.json5`,
`automerge.json5` and `night.json5`). The reusable workflows and actions that consumers call at `@v1` belong to
alxwlw/stack and move with its releases; `publish.yml`, `rollout.yml` and `renovate-self.yml` here call them at `@v1`
too. After a release within major 1 the tag of this repository has to move to it.

Do it only when `publish` is green and `npm view <package>@X.Y.Z version` answers for **every** package under
`packages/*`. Consumers resolve `v1` at once, so moving it earlier points them at a release they cannot install yet.

```bash
old="$(git ls-remote --tags origin refs/tags/v1 | awk '$2 == "refs/tags/v1" { print $1 }')"
test -n "$old"
git tag -f -a v1 -m v1 'vX.Y.Z^{commit}'
git push --force-with-lease="refs/tags/v1:$old" origin refs/tags/v1
git ls-remote origin 'refs/tags/v1^{}' 'refs/tags/vX.Y.Z^{}'
```

The last command must print the same SHA twice. The lease makes the push fail if someone moved `v1`
since you read it.

The tag has to exist before any consumer gets a sync PR: that PR rewrites the preset addresses of the consumer to
`#v1` of this repository, and Renovate fails on a preset that is not there. Once `v1` exists, the automatic rollout may
run before the tag moves: until then consumers read the presets of the previous release.

### The first v1

While this repository has no `v1` tag, keep the release from rolling out by itself:

1. Before pushing the release tag, run `gh workflow disable rollout.yml`.
2. Tag and publish. When the packages are served, create the tag. There is nothing to lease against:

   ```bash
   git tag -a v1 -m v1 'vX.Y.Z^{commit}'
   git push origin refs/tags/v1
   git ls-remote origin 'refs/tags/v1^{}' 'refs/tags/vX.Y.Z^{}'
   ```

3. Run `gh workflow enable rollout.yml`, then [dispatch the release](#dispatch-a-release-again).

## A new major

A new major of the canon gets its own floating tag (`v2`) and a new literal wherever `#v1` is written. Find the places
with `git grep -n '#v1'`: the Renovate preset and the targets of the former addresses in
`packages/canon/canon/settings.json` (`rules.renovate-preset`), the canon's Renovate seed, the comments of the presets
in `renovate/`, the tests that pin the literal, the README and this file. Move the literal and the tag in the same
release. `@v1` in the workflow files is the major of alxwlw/stack and follows its releases, not the canon's.

Add the `#v1` addresses of the three presets to `rules.renovate-preset.moved` as former addresses with their `#v2`
replacements: without them a consumer on `#v1` gets a finding that `sync` cannot fix. The pairs that are already there
have to lead to `#v2` as well, because the engine refuses a map in which a new address is itself a former one.

`v2` does not exist before the first release of the new major: run `gh workflow disable rollout.yml` before pushing its
tag, and follow [The first v1](#the-first-v1) with `v2` in place of `v1`.

## After a release

- Compare `consumers` in the rollout run with the previous rollout: a drop can mean a repository lost the App
  or its sync workflow, was archived, lost its installation to a suspension, or failed to read. A red run
  means a delivery that did not happen, and its log names nobody: [list the consumers](#list-the-consumers), then look
  for the one with no `stack-sync` run of this version, and re-run it with the command below.
- Check the `stack-sync` run of each consumer.
- Re-run one consumer by hand:

  ```bash
  gh workflow run stack-sync.yml -R acme/app -f version=X.Y.Z
  ```

## Repository settings

What protects `main` and the version tags is set in the repository, not in a file of it. This section holds what is set
and the commands that set it. Every command needs admin rights on the repository.

The ruleset `main`: a change comes through a pull request, which needs no approval; the required checks are `ci` of
`ci.yml` and `check / build` of `site-docs.yml`, which both run on every pull request; a force push and the deletion of
the branch are refused. The branch does not have to be up to date with `main` to merge. A test keeps the list equal to
the jobs of `ci.yml`, so a job that is added, removed or renamed changes this file, and then the ruleset.
`check / build` is the exception: the job `build` belongs to the workflow of the site, called at `@main`, and a rename
there leaves the check pending, see [When a required check hangs](#when-a-required-check-hangs).

```json
{
	"name": "main",
	"target": "branch",
	"enforcement": "active",
	"conditions": { "ref_name": { "include": ["~DEFAULT_BRANCH"], "exclude": [] } },
	"rules": [
		{ "type": "deletion" },
		{ "type": "non_fast_forward" },
		{
			"type": "pull_request",
			"parameters": {
				"required_approving_review_count": 0,
				"dismiss_stale_reviews_on_push": false,
				"require_code_owner_review": false,
				"require_last_push_approval": false,
				"required_review_thread_resolution": false
			}
		},
		{
			"type": "required_status_checks",
			"parameters": {
				"strict_required_status_checks_policy": false,
				"required_status_checks": [{ "context": "ci" }, { "context": "check / build" }]
			}
		}
	]
}
```

The ruleset `version tags`: a tag of a release is neither moved nor deleted. Creating one is free, and `v1` does not
match the pattern, so [the move of `v1`](#move-the-floating-v1-tag) works as before. A version tag pushed to the wrong
commit can be neither moved nor deleted: switch this ruleset off, delete the tag and switch it on, with the commands of
[When a required check hangs](#when-a-required-check-hangs).

```json
{
	"name": "version tags",
	"target": "tag",
	"enforcement": "active",
	"conditions": { "ref_name": { "include": ["refs/tags/v*.*.*"], "exclude": [] } },
	"rules": [{ "type": "update" }, { "type": "deletion" }]
}
```

Neither ruleset names anyone who may bypass it: the rules hold for the owner too. Save each block to a file of its own
and create the rulesets from them:

```bash
gh api -X POST repos/alxwlw/canon/rulesets --input <file of the ruleset main>
gh api -X POST repos/alxwlw/canon/rulesets --input <file of the ruleset version tags>
```

To change a ruleset that exists, take its id from `gh api repos/alxwlw/canon/rulesets` and send the file with
`gh api -X PUT repos/alxwlw/canon/rulesets/<id> --input <file>`.

The other settings: workflows of a pull request from any outside contributor wait for approval, not only those of a
first-time one; private vulnerability reporting is on ([SECURITY.md](../SECURITY.md)); the wiki is off.

```bash
gh api -X PUT repos/alxwlw/canon/actions/permissions/fork-pr-contributor-approval \
  -f approval_policy=all_external_contributors
gh api -X PUT repos/alxwlw/canon/private-vulnerability-reporting
gh api -X PATCH repos/alxwlw/canon -F has_wiki=false
```

### When a required check hangs

A required check that no run reports stays pending and blocks every merge. Switch the ruleset off, merge the fix and
switch it on again:

```bash
gh api -X PUT repos/alxwlw/canon/rulesets/<id> -f enforcement=disabled
gh api -X PUT repos/alxwlw/canon/rulesets/<id> -f enforcement=active
gh api repos/alxwlw/canon/rulesets/<id>
```

The last command shows that the ruleset is `active` and has its rules.
