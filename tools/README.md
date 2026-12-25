# Open-source tools

Standalone tools live under `tools/<name>/`. Each directory is an independently
buildable project with its own README, dependency manifests and lockfiles,
license notices, tests, and deployment examples.

| Tool | Description |
| --- | --- |
| [Floating Chat](floating-chat/README.md) | A floating chatbot optimized for travel and hospitality websites and A2A-compatible agents |

### Floating Chat source and distribution

[Agent Extensions](https://github.com/inhotel-io/agent-extensions/tree/main/tools/floating-chat)
is the canonical source. The complete GoVisit distribution remains at
`tools/floating-chat/`, including the launcher and self-hostable application.
Propose changes to the tool in Agent Extensions.

The [source provenance](floating-chat.upstream.json) records the exact upstream
commit and Git tree. The [Sync Floating Chat workflow](../.github/workflows/sync-floating-chat.yml)
checks upstream `main` hourly and can also be run manually. When the tree
changes, it builds and tests the pinned upstream revision, synchronizes the
complete source directory, and dispatches the existing GoVisit Floating Chat
deployment workflow. The mirror CI checks the precise upstream tree identity.

For a manual update, check out the desired Agent Extensions commit and run
`bash scripts/sync-floating-chat.sh /path/to/agent-extensions/worktree` from a
GoVisit Toolkit checkout. Review and commit the staged changes.

The public embed URL remains `https://floating-chat.govisit.ai/widget.js`.

## Adding a tool

- Use a descriptive directory name in lowercase with hyphens and a human-readable
  name in the tool's README.
- Document installation, configuration, development, build, tests, deployment,
  external service requirements, and maintenance status inside that directory.
- Apply the [Apache License 2.0](LICENSE) to standalone tools and their new
  contributions. Include a standalone LICENSE, NOTICE with applicable
  attribution, and any upstream copyright and license notices in each
  distribution.
- Keep dependencies and build output inside the tool directory. Keep secrets and
  environment-specific production deployment credentials outside the repository.
- Add a workflow under the repository's `.github/workflows/` that runs the tool's
  checks. Nested workflow directories are not executed by GitHub Actions.
- Give each tool its own version and release assets when releases are needed.
  The root release pipeline currently distributes agent skills and plugins.

`skills/` holds canonical portable Agent Skills and `plugins/` holds generated
native agent packages. The root build regenerates `plugins/` and root `dist/`;
tool artifacts belong in their own directory or separately named release assets.
Root `npm test` runs the toolkit distribution tests; run each tool's documented
commands from its directory. A root dependency workspace is not required to add
a standalone tool.
