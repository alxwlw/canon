# Security

## Reporting a vulnerability

Report it privately, through GitHub:
<https://github.com/alxwlw/canon/security/advisories/new>. Do not open a public issue for it.

The first answer comes within 7 days.

## Supported versions

Only the latest version gets fixes: a fix comes as a new release of the canon, and the tag `v1` moves to it. Earlier
versions are not patched.

## What you trust when you take this canon

A repository that takes this canon runs, in its CI and with its secrets, what this canon and
[alxwlw/stack](https://github.com/alxwlw/stack) release.

**The package.** A repository without `package.json` (the `infra` profile) runs the newest published `@alxwlw/canon` in
each check. Other repositories check with the version they installed. The sync workflow runs the version it is
dispatched with, in a job that holds the token of your bot.

**The workflows that `sync` writes.** They call reusable workflows of alxwlw/stack at `@v1`, a tag that moves with the
releases there. A called workflow runs whatever the tag points to at the time of the run, and it gets the token of the
run (`contents: read` in these files) and the secrets the file passes. Each name in the first column leads to the source
of the file that `sync` puts into `.github/workflows`:

| Workflow                                                                                                                                                  | Calls                                                                                                      | Secrets it passes                                                     |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| [`stack-check`](packages/canon/canon/files/workflow-stack-check.yml), [in the `infra` profile](packages/canon/canon/files/workflow-stack-check-infra.yml) | [`check`](https://github.com/alxwlw/stack/blob/main/.github/workflows/check.yml)                           | `STACK_REGISTRY_TOKEN`; none in the `infra` profile                   |
| [`stack-sync`](packages/canon/canon/files/workflow-stack-sync.yml)                                                                                        | [`sync`](https://github.com/alxwlw/stack/blob/main/.github/workflows/sync.yml)                             | `STACK_BOT_APP_ID`, `STACK_BOT_PRIVATE_KEY`, `STACK_REGISTRY_TOKEN`   |
| [`renovate`](packages/canon/canon/files/workflow-renovate.yml)                                                                                            | [`renovate`](https://github.com/alxwlw/stack/blob/main/.github/workflows/renovate.yml)                     | `RENOVATE_APP_ID`, `RENOVATE_APP_PRIVATE_KEY`, `STACK_REGISTRY_TOKEN` |
| [`renovate-post-sync`](packages/canon/canon/files/workflow-renovate-post-sync.yml), only with the group of that name                                      | [`renovate-post-sync`](https://github.com/alxwlw/stack/blob/main/.github/workflows/renovate-post-sync.yml) | `RENOVATE_APP_ID`, `RENOVATE_APP_PRIVATE_KEY`, `STACK_REGISTRY_TOKEN` |

**The Renovate presets.** The `renovate.json5` that `sync` creates reads `canon.json5` and `automerge.json5` from this
repository at `#v1`. When that tag moves, what Renovate does in your repository changes without a pull request. The
automerge preset lets Renovate merge updates by itself: drop it to merge by hand.

## Pinning

The workflow files belong to `sync`, and `check` reports an edited one as drift. To decide yourself when the called code
changes, replace `@v1` with a commit SHA and hold the file with an exception
([Holding a difference](README.md#holding-a-difference)): the file then gets no more updates from the canon.

A pin does not reach the setup action: `check.yml`, `sync.yml` and `renovate-post-sync.yml` of alxwlw/stack call it at
`@v1` themselves, `sync.yml` in the job that holds the token of your bot, the other two in a job that holds
`STACK_REGISTRY_TOKEN` when your file passes it. More about pins is in
[Pinning a commit instead of `@v1`](https://github.com/alxwlw/stack/blob/main/docs/canon-author.md#pinning-a-commit-instead-of-v1).
The address of the canon preset cannot be pinned: `check` requires it at `#v1`.
