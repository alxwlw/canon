---
'@alxwlw/canon': minor
---

The canon package `@alxwlw/stack` is now called `@alxwlw/canon`; releases under the former name ended at 1.29.1. The `stack` command, `.stack.jsonc` and the canon files keep their names. In your repository replace the old name in the dependency and its entry in the `dev` catalog, in the `minimumReleaseAgeExclude` line, in `$schema` of `.stack.jsonc` and in the `package:` input of your stack check and stack sync workflows, then run `pnpm install` and `stack sync`, and `pnpm install` again if `sync` changed the catalogs.
