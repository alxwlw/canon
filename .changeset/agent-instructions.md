---
'@alxwlw/canon': minor
---

The canon now keeps a block of instructions for coding agents, `## Shared toolchain`, in every repository of the `node` and `contracts` profiles. `stack sync` adds it to CLAUDE.md, or to AGENTS.md where only that file exists, and creates CLAUDE.md when there is neither; the rest of the file is not touched. Until that `sync`, `stack check` reports the missing block (`file-drift`, or `file-missing` with neither file). To decline the block before the first `sync`, an exception on that file in `.stack.jsonc` is enough; once the block is in the file, delete it with its markers and add the exception in one change, because next to a fresh block the exception alone is a `stale-exception` finding. A broken pair of markers is reported as `canon-block` and fixed by hand.
