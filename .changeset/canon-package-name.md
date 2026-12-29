---
'@alxwlw/canon': minor
---

The canon package `@alxwlw/stack` is now called `@alxwlw/canon`; releases under the former name ended at 1.29.1. The `stack` command, `.stack.jsonc` and the canon files keep their names. In your repository replace the old name in all three places: the entry in the `dev` catalog, the dependency in `package.json` and the `minimumReleaseAgeExclude` line. Set the version to 1.30.0, the first one under the new name, wherever a version is written as a number; the dependency is renamed even when it has none. Replace the name in `$schema` of `.stack.jsonc` and in the `package:` input of your stack check and stack sync workflows too. Then run `pnpm install`, `stack sync` and `pnpm install` once more.
