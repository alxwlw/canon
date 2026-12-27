#!/usr/bin/env bash
# Prints one line: the directory with alxwlw/stack at the tag ${STACK_PRODUCT_REF:-v1}. One directory per commit, in the
# temp directory of the job or in the user's cache: a second run does not clone again and runs leave no copies behind.
# Without the network or the tag it exits non-zero and prints nothing to stdout.
set -euo pipefail

repo=https://github.com/alxwlw/stack
ref="${STACK_PRODUCT_REF:-v1}"

# Said apart from a missing tag: the remedy is another one.
if ! refs="$(git ls-remote "$repo" "refs/tags/$ref^{}" "refs/tags/$ref")"; then
  echo "product.sh: cannot read the tags of $repo" >&2
  exit 1
fi
# The commit of an annotated tag is the line ^{}; a lightweight tag has only its own line. ls-remote sorts by name, so
# the tag object of an annotated tag comes first.
sha="$(awk '$2 ~ /\^\{\}$/ { peeled = $1; next } { plain = $1 } END { print (peeled != "" ? peeled : plain) }' <<<"$refs")"
if [ -z "$sha" ]; then
  echo "product.sh: no tag $ref in $repo" >&2
  exit 1
fi

cache="${RUNNER_TEMP:-${XDG_CACHE_HOME:-$HOME/.cache}}/alxwlw-stack-product"
dir="$cache/$sha"
if [ ! -d "$dir" ]; then
  mkdir -p "$cache"
  tmp="$(mktemp -d "$cache/.clone.XXXXXX")"
  trap 'rm -rf "$tmp"' EXIT
  git -c advice.detachedHead=false clone --quiet --depth 1 --branch "$ref" "$repo" "$tmp" >&2
  # The tag may move between the two requests: the directory is named after the commit and holds nothing else.
  got="$(git -C "$tmp" rev-parse HEAD)"
  if [ "$got" != "$sha" ]; then
    echo "product.sh: the tag $ref moved from $sha to $got during the clone, run again" >&2
    exit 1
  fi
  # A parallel run may have created the directory meanwhile: then mv puts this copy inside it, and it is removed.
  mv "$tmp" "$dir"
  rm -rf "${dir:?}/${tmp##*/}"
fi
printf '%s\n' "$dir"
