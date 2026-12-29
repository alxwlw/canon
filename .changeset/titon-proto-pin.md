---
'@alxwlw/stack': patch
---

Canon pin moves: proto 0.65.3. moonrepo is now titon, and `ghcr.io/moonrepo/*` answers 403: proto 0.65.2 with an empty plugin cache fails at `proto install` with `Failed to load plugin from ghcr.io/moonrepo/schema_tool:0.20.0`. proto 0.65.3 takes its plugins from `ghcr.io/titon`. moon 2.6.10 has the same fault and no stable fix yet: until then a repository names the new addresses itself, `plugin: 'registry://ghcr.io/titon/<name>_toolchain:<version>'` per toolchain in `.moon/toolchains.yml`.
