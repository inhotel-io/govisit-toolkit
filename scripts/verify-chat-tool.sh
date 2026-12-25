#!/usr/bin/env bash
# Compare a committed distribution with its provenance and optionally the source.
set -euo pipefail

name=${1:?Usage: scripts/verify-chat-tool.sh TOOL [--local|AGENT_EXTENSIONS_CHECKOUT]}
case "$name" in
  floating-chat|focus-chat) ;;
  *) echo "Unsupported chat tool: $name" >&2; exit 1 ;;
esac
source_checkout=${2:-}
cd "$(git rev-parse --show-toplevel)"
tool=tools/$name
provenance=tools/$name.upstream.json

if [[ -n $(git status --porcelain --untracked-files=all -- "$tool" "$provenance") ]]; then
  echo "Uncommitted $tool distribution or provenance changes." >&2
  exit 1
fi

if [[ ! -f $provenance ]] || ! git cat-file -e "HEAD:$tool" 2>/dev/null; then
  echo "Missing $tool distribution or its pinned provenance." >&2
  exit 1
fi
if ! jq -e --arg tool "$tool" '
  .repository == "inhotel-io/agent-extensions" and .path == $tool and
  (.revision | test("^[a-f0-9]{40}$")) and (.tree | test("^[a-f0-9]{40}$"))
' "$provenance" >/dev/null; then
  echo "Invalid provenance for $tool." >&2
  exit 1
fi
revision=$(jq -er .revision "$provenance")
expected_tree=$(jq -er .tree "$provenance")
if [[ $(git rev-parse "HEAD:$tool") != "$expected_tree" ]]; then
  echo "Committed $tool has drifted from its pinned upstream tree." >&2
  exit 1
fi

if [[ $source_checkout == --local ]]; then
  echo "Verified local $tool tree $expected_tree."
  exit 0
fi

if [[ -n $source_checkout ]]; then
  upstream_tree=$(git -C "$source_checkout" rev-parse --verify "$revision:$tool")
else
  tools_tree=$(gh api "repos/inhotel-io/agent-extensions/git/trees/$revision" --jq '.tree[] | select(.path == "tools" and .type == "tree").sha')
  upstream_tree=$(gh api "repos/inhotel-io/agent-extensions/git/trees/$tools_tree" --jq ".tree[] | select(.path == \"$name\" and .type == \"tree\").sha")
fi
if [[ $upstream_tree != "$expected_tree" ]]; then
  echo "Pinned $tool tree differs from Agent Extensions $revision." >&2
  exit 1
fi
echo "Verified $tool against Agent Extensions $revision ($expected_tree)."
