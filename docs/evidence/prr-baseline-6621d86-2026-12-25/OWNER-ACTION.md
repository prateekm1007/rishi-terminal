# OWNER-ACTION — Actions secrets are the one blocker this session cannot clear

Session tag `[coder-96015a86]`. Auditor direction: arm `licence-safe-ingest`
(#527) with `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_PAT`, then run
`apply-042` → `probe` → `store`.

**Attempted and refused, with evidence.** The founder's token authenticates as
the repository owner (`gh api user` → `prateekm1007`, `admin: true`) but the
Actions secrets API rejects it:

```
$ gh secret set SUPABASE_URL --body <url>
failed to fetch public key: HTTP 403: Resource not accessible by integration
  (https://api.github.com/repos/prateekm1007/rishi-terminal/actions/secrets/public-key)

$ curl -D- -H "Authorization: Bearer <token>" .../actions/secrets/public-key
x-oauth-scopes:            <- empty
x-accepted-oauth-scopes:   <- empty
```

Empty scope headers mean a **fine-grained** token, not a classic PAT with `repo`.
Fine-grained tokens need an explicit **Secrets: read and write** repository
permission; without it every `/actions/secrets` call is 403 regardless of the
account's admin rights. Nothing is wrong with the repository, and no amount of
retrying from this sandbox changes it — the sandbox also has no egress to the
Supabase project, so the migration and the ingest cannot be run from here even
by hand.

## What the owner must do — one of three, all equivalent

**A. Grant the permission (fastest, keeps the same token):** GitHub → Settings →
Developer settings → Fine-grained tokens → this token → Repository permissions →
**Secrets: Read and write** → Save. Then say "go" and this session sets the three
secrets and dispatches `apply-042` → `probe` → `store` on its own.

**B. Set them by hand (2 minutes, no token change):** in the repository,
Settings → Environments → `licence-safe-ingest` → add these three **environment**
secrets (the workflow pins `environment: licence-safe-ingest`, so
environment-scoped is the correct location):

| secret | value |
|---|---|
| `SUPABASE_URL` | `https://<project-ref>.supabase.co` (base URL — the script derives the project ref from the host and does not want the `/rest/v1/` suffix) |
| `SUPABASE_SERVICE_ROLE_KEY` | the project's secret key |
| `SUPABASE_PAT` | a Supabase personal access token (Management API, for `apply-042`) |

Then: Actions → **licence-safe-ingest** → Run workflow → `mode = apply-042` (once,
idempotent), then `mode = probe`, then `mode = store`.

**C. Issue a classic PAT with `repo` scope** and hand it over for this session.

## Why this is the single highest-value owner action left

#527 is merged but its lane has never executed: no `store` run, so no observation
row exists, so the whole licence-safe ingest path — crypto/forex/macro freshness,
`#526` and `#528` as adapters, the freshness SLOs of direction 5 — is parked
behind three missing secrets. The Vercel 402 no longer blocks this path *by
design* (that was #527's point); the secrets do.

## Not in this file

No secret values appear here or anywhere in the repository — that is deliberate
and must stay true. The values already live in the founder's own message; they
belong in GitHub's secret store, never in git history.
