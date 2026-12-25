#!/usr/bin/env bash
# Keep the established Floating Chat sync command and scheduled workflow intact.
set -euo pipefail
exec "$(dirname "$0")/sync-chat-tool.sh" floating-chat "$@"
