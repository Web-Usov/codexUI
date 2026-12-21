# Merge and verification workflow

The maintained repository uses GitHub PRs when a PR path exists. Before continuation/integration, recheck feature/main worktrees, in-progress Git operations, fetched refs, PR state and branch delta. Keep worktrees clean and resolve conflicts intentionally; never apply blanket ours/theirs strategies.

Rebase short task branches as appropriate. For broad mixed-history conflicts, prefer a fresh main-based branch with task-relevant commits. Merge only with task authorization and exact-head/review/check validation; verify target containment and the actual GitHub merged state afterward. Do not manufacture a no-content linkage merge to make a PR appear accepted.

Detailed rules and exceptions are in [AGENTS.md](../../../AGENTS.md). Local main merge is reserved for the documented cases without a GitHub path or an explicit local-merge request.

Sources: [maintained contracts](../../raw/projects/maintained-codexui-contracts.md); [historical snapshot](../../raw/projects/codex-web-local.md), whose local-main emphasis is superseded by the current contract.
