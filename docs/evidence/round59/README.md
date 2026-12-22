# Round 59 — audit 2026-12-22 evidence (PR B, repo hygiene)

## free-access inventory scan after the file relocations

Context: PR #445's Commit 2 moved `AUDIT_FINDINGS_COMPREHENSIVE.md` and
`AUDIT_REPORT_20260616_233109.md` into `docs/archive/` and updated the
classification map in `scripts/freeAccessInventory.mjs` to the new paths.
The auditor blocked rewriting the historical artifacts under
`docs/evidence/commit-m/` (C10: historical evidence files are never
rewritten). This round directory carries the NEW scan output instead.

Raw capture (stdout + stderr, exit code 1 — see note):

- `docs/evidence/round59/free-access-inventory-2026-12-22.txt`
  (86 classified files / 565 occurrences; 105 unclassified matches)

Note on the exit code: `scripts/freeAccessInventory.mjs` exits 1 on
unclassified matches and does so on `origin/main` too — the 105-file
unclassified set is byte-identical before and after the relocations
(verified by running the scanner on both trees and diffing the
UNCLASSIFIED lists; no new match was introduced by moving the audit
docs). The unclassified backlog is pre-existing and tracked by the
founder checklist ("fix the 105 unclassified freeAccessInventory.mjs
matches") as a separate follow-up; this PR neither adds to nor removes
from it. The classification-map update here is required for a different
reason: an unclassified match at the NEW path would otherwise be a NEW
unclassified file.

The PASS/FAIL gate that CI runs is `npm run freeAccessAudit`
(scripts/freeAccessAudit.mjs) — separate script, still PASSes:

```
$ npm run freeAccessAudit
freeAccessAudit: scanned 474 product files ...
allowlisted legacy persistence (documented, non-failing): 1
freeAccessAudit: PASS — no product-access dependency on tiers or payments.
exit 0
```

## ps1 relocation proof

```
$ grep -rn "modules/" --include="*.ps1" --include="*.md" --include="*.ts" \
    --include="*.tsx" --include="*.json" --include="*.mjs" . | grep -v node_modules
(no output — exit 1 from grep: no matches)
```

`autoload.ps1` line 2 now dot-sources `scripts\powershell\{functions,
aliases,prompt}.ps1`; `update_macro.ps1` and `README.md` never referenced
the old paths (verified by the same grep).
