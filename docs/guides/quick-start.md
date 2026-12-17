# Quick Start

Every command below was run against the packaged `0.2.0-beta.6` tarball in a fresh directory.

```bash
npm install -g @latysh-development/monolith@beta
mkdir my-project && cd my-project && git init
monolith init --yes                    # scaffolds .monolith/, AGENTS.md, CLAUDE.md, monolith.config.json, .claude/settings.json
git add -A && git commit -m "init monolith"
monolith validate                      # static integrity check -> PASS
monolith brief                         # bounded, read-only summary of project state
```

Track work:

```bash
monolith mission start --title "First task" --system core --story S-1
monolith mission checkpoint MIS-0001 --summary "what is done, what remains"
monolith evidence run -- npm test      # runs the command, records its exit status as OBSERVED evidence
monolith evidence report --help        # records only a statement (REPORTED; not verification)
monolith governance check              # read-only check of governance documents
monolith handover check                # what is recorded vs. what was verified
monolith mission finish MIS-0001 --result completed --summary "..."
```

Recover context in a new session: `monolith brief` (or let the Claude Code SessionStart hook do it).
Park a thought without leaving the task: `monolith idea add --title "..." --description "..."`.
See it in the browser: `monolith ui`.

Close a Story with owner approval: `monolith finalize plan --proposal p.json`, review the digest, then
`monolith finalize apply --proposal p.json --approve <digest>`. Several Stories at once:
`monolith finalize campaign plan|apply --manifest m.json` ([CLI reference](../reference/cli.md#monolith-finalize-campaign)).

Next: [Claude Code integration](./claude-code.md) · [Codex integration](./codex.md) · [MCP setup](./mcp-setup.md) · [CLI reference](../reference/cli.md) ·
[Known limitations](../release/0.2.0-beta.6.md#known-limitations).
