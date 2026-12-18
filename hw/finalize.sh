#!/usr/bin/env bash
# Last step before submitting (hw_readme "วิธีส่งงาน" steps 4–5): record hw_final_commit and tag hw-final.
#
#   bash hw/finalize.sh            # on main, after the last commit of the work (results/, DELIVERY.md, ...)
#
# A commit cannot contain its own id, so:
#   C = HEAD now: the commit that holds all the work
#   D = one more commit that only writes C into submission.json ("hw_final_commit")
#   tag hw-final -> D  (D's tree = C's tree + submission.json)
# Then push, create the Release with the weights, and put the id of tag hw-final in the Google Form.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

[ "$(git rev-parse --abbrev-ref HEAD)" = "main" ] || { echo "switch to main first (the tag must be on main)"; exit 1; }
git diff --quiet && git diff --cached --quiet || { echo "commit or stash your changes first"; exit 1; }
[ -z "$(git ls-files --others --exclude-standard)" ] || { echo "untracked files: commit them or add to .gitignore"; git ls-files --others --exclude-standard | head; exit 1; }
git rev-parse -q --verify refs/tags/hw-final >/dev/null && { echo "tag hw-final already exists (git tag -d hw-final to redo)"; exit 1; }

# Nothing secret in any committed file or in the history of this branch (-10 points per spec).
SECRET='ak-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY'
if git grep -qE "$SECRET" HEAD; then
  echo "secret-like text in the tree:"; git grep -nE "$SECRET" HEAD | head; exit 1
fi
if git log --all --name-only --format= | grep -E '(^|/)\.env$|storage.?state' | grep -v '\.env\.example$' | head -1 | grep -q .; then
  echo ".env or Playwright storage state in git history: remove it before submitting"; exit 1
fi

C="$(git rev-parse HEAD)"
python3 - "$C" <<'EOF'
import json, sys
p = "submission.json"
d = json.load(open(p, encoding="utf-8"))
d["hw_final_commit"] = sys.argv[1]
open(p, "w", encoding="utf-8").write(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
EOF
git add submission.json
git commit -q -m "submission: hw_final_commit = ${C:0:7}"
D="$(git rev-parse HEAD)"
[ "$(git diff --name-only "$C" "$D")" = "submission.json" ] || { echo "unexpected change between $C and $D"; exit 1; }
git tag -a hw-final -m "hw-final · work at $C · submission.json records it" "$D"

cat <<EOF
hw_final_commit = $C   (all the work)
tag hw-final    = $D   (= $C + submission.json)

Next:
  git push origin main hw-final
  gh release create hw-final <best.pt> [baseline.pt] --title hw-final --notes "weights"
  Google Form: GitHub URL + commit of tag hw-final = $D
EOF
