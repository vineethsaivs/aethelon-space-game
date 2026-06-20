---
name: safe-commit
description: Commit and push AETHELON safely. Use instead of raw git whenever an external git client (IDE or GUI) might be running. Prevents .git index corruption.
---

NEVER run `pkill -9 git`. SIGKILL mid-write corrupts `.git` (it happened once: it deleted the master ref and index). Follow these rules.

- Run git commands SERIALLY, never in parallel background tasks (they race `.git/index.lock`).
- On "index.lock exists", just remove the stale lock and retry. Do not kill processes:
  `rm -f .git/index.lock .git/refs/heads/master.lock`
- Stage explicitly so git does not walk node_modules:
  `git add src docs scripts screenshots .claude *.md *.json *.ts index.html`
- Commit with a conventional message; end the body with `Co-Authored-By: Claude ...`.
- Retry loop for transient locks:
  `for i in $(seq 1 6); do rm -f .git/index.lock; git commit --no-verify -q -m "msg" && break; sleep 2; done`

Recovery if the branch ref is lost but objects survive (141+ dirs in `.git/objects`):
find the last commit hash, then `echo <full-40-char-hash> > .git/refs/heads/master`.
If the index is stuck, commit via plumbing (no working-tree scan):
`blob=$(git hash-object -w FILE); git read-tree HEAD; git update-index --cacheinfo 100644,$blob,FILE; tree=$(git write-tree); commit=$(printf 'msg' | git commit-tree $tree -p HEAD); echo $commit > .git/refs/heads/master`.
