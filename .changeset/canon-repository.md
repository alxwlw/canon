---
'@alxwlw/stack': minor
---

The canon now lives in `github.com/alxwlw/canon`. `sync` rewrites the addresses of the three Renovate presets (`canon`, `automerge`, `night`) with the `#v1` tag in the Renovate config of a repository, and `check` reports such a former address as a finding until then. An address in any other form (without a tag, or with another tag) is changed by hand. The workflow files of the canon name the package, the command and the config file explicitly. The references to the reusable workflows and the names of the packages stay the same. With the `#v1` addresses there is nothing to do by hand.
