---
'@alxwlw/canon': minor
---

The canon now keeps a block of instructions for coding agents, `## Shared toolchain`, in every repository of the `node` and `contracts` profiles. `stack sync` adds it to `CLAUDE.md`, or to `AGENTS.md` where only that file exists, and creates `CLAUDE.md` when there is neither; the rest of the file is not touched. Until that `sync`, `stack check` reports the missing block (`file-drift`, or `file-missing` with neither file). To decline the block, add an exception on that file in `.stack.jsonc`. A broken pair of markers is reported as `canon-block` and fixed by hand.
