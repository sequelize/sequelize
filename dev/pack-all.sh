#!/usr/bin/env bash
set -euo pipefail

# Packs every public package into the given directory.
# order.txt lists the tarballs so that a package comes after the packages it depends on.

output="$(realpath -m "$1")"
mkdir -p "$output"

copied=()
trap 'rm -f "${copied[@]}"' EXIT
for directory in packages/*/; do
  if [ ! -e "${directory}LICENSE" ]; then
    copied+=("${directory}LICENSE")
    cp LICENSE "$directory"
  fi
done

yarn workspaces foreach --all --no-private --topological pack --out "$output/%s-%v.tgz"

(cd "$output" && ls -tr -- *.tgz > order.txt)
