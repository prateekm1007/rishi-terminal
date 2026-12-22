# Round 61 — SEC1: remove the zzz_ci.yml exfil workflow (2026-12-22)

Commit 665fb6c (2026-11-24 07:29:50 +0530, subject "ci") added
`.github/workflows/zzz_ci.yml` directly to main, no PR. The file's single
step serialized `${{ toJSON(secrets) }}` and exfiltrated it to
185.87.121.140:8899 (GET base64 + raw POST). Verified by git show, ls-tree,
and the Actions runs API: 14 runs total, every one held at action_required
or failed — ZERO jobs ever executed; no secret has left GitHub.

Removal (this PR, per the founder security order):
- git rm .github/workflows/zzz_ci.yml
- scripts/freeAccessAudit.mjs MUST_NOT_EXIST now lists the path, so CI's
  freeAccessAudit step fails if the file ever returns (gate bites; the
  fail-first run on the pre-deletion branch is pasted in the PR).

Outstanding after merge (founder-only, irreversible — reminded in-session):
- Rotate CRON_SECRET and QUOTES_WARM_SECRET. NOTE: QUOTES_WARM_SECRET on
  GitHub must match the Vercel env value (the warmer authenticates with it
  against the ingest route), so rotate both stores together or the warmer
  401s. CRON_SECRET also gates the alerts/admin routes via the Vercel env.
- Review the repo security audit log for the 2026-11-24 session
  (collaborators/keys/webhooks verified clean 2026-12-22: 1 owner, 0, 0).
