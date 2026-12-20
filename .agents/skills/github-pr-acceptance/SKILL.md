---
name: github-pr-acceptance
description: Use when the user explicitly asks to accept or merge a GitHub pull request and its GitHub merged state must be verified.
---

# GitHub PR acceptance

Apply only when merge is authorized. Follow AGENTS.md; canonical repository is `Web-Usov/codexUI`.

1. Recheck feature/main worktree cleanliness, branch, in-progress merge/rebase state, fetched refs, branch delta and current PR state. Inspect exact head, base, reviews and checks.
2. Prefer the existing GitHub PR update/rebase/merge path. Resolve conflicts intentionally; do not merge locally first merely because this skill is invoked. Never use blanket conflict bias or a no-content `-s ours` linkage merge to force a PR status.
3. Perform only the authorized merge against the verified head SHA. If checks/reviews or the head change, re-evaluate before merging. Test approval alone is not merge authorization.
4. Verify GitHub reports MERGED with non-null mergedAt/mergeCommit, and verify fetched target containment. For example:

   ```bash
   gh pr view <number> --repo Web-Usov/codexUI --json state,mergedAt,mergeCommit,mergeStateStatus,url
   ```

5. Synchronize local main only through the clean-worktree rules in AGENTS.md. Report the merge commit and any deployment still pending; merge does not imply deployment.

Use a local main merge only when no PR/GitHub path exists or the user explicitly requests it. A local merge does not by itself establish GitHub acceptance.
