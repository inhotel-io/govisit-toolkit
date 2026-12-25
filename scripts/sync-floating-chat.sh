#!/usr/bin/env bash
# Import the tracked tool directory from an Agent Extensions checkout at HEAD.
# Leaves the synchronized files and their provenance staged for review/commit.
set -euo pipefail

source_checkout=${1:?Usage: scripts/sync-floating-chat.sh AGENT_EXTENSIONS_CHECKOUT}
source_checkout=$(git -C "$source_checkout" rev-parse --show-toplevel)
cd "$(git rev-parse --show-toplevel)"
tool=tools/floating-chat
provenance=tools/floating-chat.upstream.json
revision=$(git -C "$source_checkout" rev-parse HEAD)
tree=$(git -C "$source_checkout" rev-parse "HEAD:$tool")

# Keep local edits and untracked files safe. The archive contains only tracked
# source files, so existing ignored dependencies and build outputs stay local.
if [[ -n $(git status --porcelain --untracked-files=all -- "$tool" "$provenance") ]]; then
  echo 'Commit or stash changes to Floating Chat and its provenance before syncing.' >&2
  exit 1
fi
if [[ -f $provenance ]] && [[ $(git rev-parse "HEAD:$tool") == "$tree" ]] &&
  [[ $(jq -er .tree "$provenance") == "$tree" ]]; then
  echo "Floating Chat is already synchronized to tree $tree."
  exit 0
fi

# Remove obsolete tracked files, including files removed upstream.
git rm -qr --ignore-unmatch -- "$tool"
git -C "$source_checkout" archive "$revision" "$tool" | tar -xf -
git -C "$source_checkout" ls-tree -r -z --name-only "$revision" -- "$tool" |
  git add -f --pathspec-from-file=- --pathspec-file-nul
jq -n --arg revision "$revision" --arg tree "$tree" \
  '{repository: "inhotel-io/agent-extensions", path: "tools/floating-chat", revision: $revision, tree: $tree}' > "$provenance"
git add -- "$provenance"

# Git tree identity covers names, file contents and executable modes.
[[ $(git rev-parse "$(git write-tree):$tool") == "$tree" ]]
echo "Synchronized Floating Chat from Agent Extensions $revision ($tree)."
