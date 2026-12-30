# Canonical-domain audit (Phase −1 open item) — 2026-12-30

**Question (locked PDF p.2 defect #8 + Phase −1 gate):** which domain is
canonical, and are canonical / Open-Graph / sitemap URLs aligned with it?
Sign-off remains a founder decision; this record is the live evidence.

## Live probes (2026-12-30 ~03:17Z, from the v8.1 worktree)

| | ECS (ap-southeast-2) | Vercel production |
|---|---|---|
| URL | `https://ri-2ee86e92ce714a90a2695afa519769ee.ecs.ap-southeast-2.on.aws` | `https://rishi-terminal.vercel.app` |
| `/api/version` commit | **`320eaa18`** | `dfa38cb6` |
| Commit vs `main` (API `compare`, `main` = `320eaa18`, head "docs(p2-storybook-dock) final live state at 3a097c9d (#659)", 2026-12-30T00:03:03Z) | **0 ahead / 0 behind — in sync with main** | **0 ahead / 13 behind — stale** |
| Runtime | Node v22.24.0 | Node v24.24.0 |
| `<link rel="canonical">` | `https://rishi-terminal.vercel.app` | `https://rishi-terminal.vercel.app` |
| `og:url` | same | same |
| sitemap meta | absent | absent |

Raw `/api/version` bodies:

- ECS: `{"sha":"320eaa18fd8d12f4ad5238ad6c24565074f5769e","shaSource":"VERCEL_GIT_COMMIT_SHA","host":"aws-ecs","node":"v22.24.0","now":"2026-12-30T03:16:58.641Z"}`
- Vercel: `{"sha":"dfa38cb6b37aa9e37c4467550bdfb11ec1c4171a","shaSource":"VERCEL_GIT_COMMIT_SHA","host":"vercel","node":"v24.24.0","now":"2026-12-30T03:17:00.025Z"}`

## Findings

1. **ECS is the live mirror of `main` (0/0).** It picked up `320eaa18`
   (2026-12-30T00:03Z) automatically — the deploy lane is working.
2. **Vercel production is 13 commits behind `main`** and did not pick up the
   new head. Until it re-syncs (or is retired), the canonical tag points at
   a STALE environment.
3. **Both environments declare `https://rishi-terminal.vercel.app` as
   canonical/OG** — i.e. the metadata points at the stale host today. This
   is exactly defect #8's failure mode ("ECS deployment exposes canonical
   metadata pointing to rishi-terminal.vercel.app").
4. **Provenance quirk (recorded, not a gate):** the ECS `/api/version`
   reports its commit under `shaSource: "VERCEL_GIT_COMMIT_SHA"`. The ECS
   image evidently carries the Vercel build's env var (or a build shared
   with it). The sha itself is verifiable against GitHub (compare 0/0), but
   the label should be corrected to an ECS-specific source in the next
   deploy-lane PR so provenance is honest.
5. No sitemap meta on either host; the "sitemap URL alignment" half of
   defect #8 is also open (nothing to align to yet).

## Options for the founder's ruling (no ruling issued)

- **(a) ECS is canonical.** Align canonical/OG/sitemap to the ECS URL (or a
  custom domain on ECS), re-sync or retire Vercel prod. Consistent with the
  v8.1 objective ("deploying to AWS ECS ap-southeast-2") and with OA-6
  (`RISHI_BASE_URL` already flipped to ECS for the warm lane).
- **(b) Vercel stays canonical.** Re-deploy Vercel prod to `main`
  (`dfa38cb6` → `320eaa18` or later) and keep ECS as a warm/canary mirror;
  canonical stays where it already points.
- **(c) Custom domain on ECS, Vercel retired.** Long-term form of (a); the
  48-char `.on.aws` FQDN is a poor canonical.

Whichever is chosen, the alignment ships as one small PR (canonical link +
OG + sitemap + `/api/version` `shaSource` label) so the next Phase 5
screenshot pass can verify defect #8 closed.
