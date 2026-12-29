---
'@alxwlw/canon': minor
---

The canon package `@alxwlw/stack` is now called `@alxwlw/canon`; releases under the former name ended at 1.29.1. The `stack` command, `.stack.jsonc` and the canon files keep their names. In your repository replace the old name and set the version to 1.30.0, the first one under the new name, in all three places: the entry in the `dev` catalog, the dependency if it carries a version, and the `minimumReleaseAgeExclude` line. Replace the name in `$schema` of `.stack.jsonc` and in the `package:` input of your stack check and stack sync workflows too. Then run `pnpm install`, `stack sync` and `pnpm install` once more.
