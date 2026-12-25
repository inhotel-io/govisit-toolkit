#!/usr/bin/env bash
# Import one tracked chat tool from a pinned Agent Extensions commit.
# Leaves the exact source tree and its provenance staged for review/commit.
set -euo pipefail

name=${1:?Usage: scripts/sync-chat-tool.sh TOOL AGENT_EXTENSIONS_CHECKOUT [REVISION]}
case "$name" in
  floating-chat|focus-chat) ;;
  *) echo "Unsupported chat tool: $name" >&2; exit 1 ;;
esac
script_directory=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
source_checkout=${2:?Usage: scripts/sync-chat-tool.sh TOOL AGENT_EXTENSIONS_CHECKOUT [REVISION]}
source_checkout=$(git -C "$source_checkout" rev-parse --show-toplevel)
revision=$(git -C "$source_checkout" rev-parse --verify "${3:-HEAD}^{commit}")
cd "$(git rev-parse --show-toplevel)"
tool=tools/$name
provenance=tools/$name.upstream.json

if ! tree=$(git -C "$source_checkout" rev-parse --verify "$revision:$tool" 2>/dev/null) ||
  [[ $(git -C "$source_checkout" cat-file -t "$tree") != tree ]]; then
  echo "Agent Extensions $revision has no tracked $tool tree; synchronize a revision containing the complete tool." >&2
  exit 1
fi

# Keep edits and untracked files safe, including a new distribution path.
if [[ -n $(git status --porcelain --untracked-files=all -- "$tool" "$provenance") ]]; then
  echo "Commit or stash changes to $tool and its provenance before syncing." >&2
  exit 1
fi

# An existing distribution must match its recorded tree before it can be updated.
# A missing tool and provenance are allowed together for the first import.
if git cat-file -e "HEAD:$tool" 2>/dev/null || [[ -e $provenance ]]; then
  "$script_directory/verify-chat-tool.sh" "$name" --local
  if [[ $(git rev-parse "HEAD:$tool") == "$tree" ]]; then
    echo "$name is already synchronized to tree $tree."
    exit 0
  fi
fi

archive=$(mktemp)
trap 'rm -f "$archive"' EXIT
git -C "$source_checkout" archive "$revision" "$tool" > "$archive"

# Remove obsolete tracked files only. Existing ignored local dependencies and
# build outputs stay local and the source archive contains tracked files only.
git rm -qr --ignore-unmatch -- "$tool"
tar -xf "$archive"
git -C "$source_checkout" ls-tree -r -z --name-only "$revision" -- "$tool" |
  git add -f --pathspec-from-file=- --pathspec-file-nul
jq -n --arg revision "$revision" --arg tree "$tree" --arg tool "$tool" \
  '{repository: "inhotel-io/agent-extensions", path: $tool, revision: $revision, tree: $tree}' > "$provenance"
git add -- "$provenance"

# Git tree identity covers paths, file contents and executable modes.
[[ $(git rev-parse "$(git write-tree):$tool") == "$tree" ]]
echo "Synchronized $name from Agent Extensions $revision ($tree)."
