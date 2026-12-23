#!/usr/bin/env node
// scripts/ci/duplicatePRGate.mjs — Constitution v2, Core rule C17: no two
// OPEN PRs may share the same task token (auditor order 2026-12-23).
//
// C17 mechanically enforces C11/C14 (one task token = one owner agent =
// one branch = one PR; first-PR-wins): the branch-side half is C7's
// branchCheck (one token per branch); this gate is the repo-side half —
// if two open PRs both carry `fix(F004): …`, the second owner skipped the
// C11 pre-flight (check open PRs before claiming a token), and every one
// of those PRs fails CI until the duplicate is withdrawn or re-titled.
// Both PRs fail (not just the younger one): CI cannot tell which PR
// legitimately owns the token — the owners resolve it per C14
// (first-PR-wins) and the loser re-tokens or closes.
//
// Design, copied from the sibling gates:
//   - branchCheck.mjs: the EXACT `type(TOKEN):` subject regex, the
//     `script: message` print style, exit codes 0/1/2;
//   - freeAccessAudit.mjs: fail-closed on ANY error — a missing token,
//     a 4xx/5xx API response, or a JSON parse failure refuses (exit 1),
//     never falls through to "no duplicates found" (C2: the gate that
//     cannot verify must not pass);
//   - deployCadence.mjs: the decision logic lives in an exported PURE
//     function (findTokenCollisions) so the rule is unit-testable and
//     fail-first-provable without network or real duplicate PRs.
//
// Pagination: GitHub caps `per_page` at 100; the gate follows the Link
// header up to MAX_PAGES pages (300 open PRs). Hitting the cap FAILS —
// an unauditable tail of open PRs is a refused verdict, not a pass (C2).
//
// Usage:
//   node scripts/ci/duplicatePRGate.mjs                # gate (CI, blocking)
//   node scripts/ci/duplicatePRGate.mjs --audit-only   # print the PR/token
//                                                     # table, never fail
//                                                     # on collisions (an
//                                                     # API error still
//                                                     # fails — fail-closed
//                                                     # applies to the DATA,
//                                                     # not the verdict)
//   GITHUB_TOKEN / GH_TOKEN env: required for the gate (fail-closed when
//   absent — same discipline as freeAccessAudit's MUST_NOT_EXIST guards).
//
// Exit codes: 0 = PASS (no shared token among open PRs), 1 = FAIL
// (collision, or API/token error — fail-closed), 2 = usage error.

// Same subject grammar as scripts/ci/branchCheck.mjs (C7): a type word,
// a token of letters/digits/._-, a colon, then a non-empty subject.
export const TOKEN_RE = /^([a-z]+)\(([A-Za-z0-9][A-Za-z0-9._-]*)\):\s*(\S.*)$/i;

// Same normalization branchCheck applies when matching a token against a
// branch name (`fix/con-b1-…` carries token `CON-B1`): lowercased, then
// everything that is not a letter/digit dropped. Two PRs claiming `F004`
// and `f004` are the same task token — the C11 pre-flight ("check all
// open PRs for that task token") is about task identity, not casing.
const normalize = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Extract the task token from a PR title, or null when the title does
 *  not follow the `type(TOKEN): subject` convention (titles without a
 *  token are REPORTED as untokened but never collide — C17 governs
 *  token ownership, not title formatting; C7 branchCheck is the
 *  formatting gate). Pure. */
export function extractToken(title) {
  const m = TOKEN_RE.exec((title ?? "").trim());
  return m ? m[2] : null;
}

/** The core rule, pure and fixture-testable (deployCadence pattern):
 *  given open PRs `[{number, title, state?}]`, find every task token
 *  carried by two or more OPEN PRs. A PR whose `state` is present and
 *  not "open" is ignored (defensive: the API query already filters
 *  `state=open`, but the decision must not depend on the caller having
 *  filtered — a closed PR owns nothing, C14 first-PR-wins already
 *  resolved it). Returns { collisions, untokened } where collisions is
 *  `[{token, prs: [{number, title}]}]` sorted by token (deterministic
 *  output) with prs sorted by PR number (first-PR-wins reads off the
 *  head of the list), and untokened lists PRs without a token. */
export function findTokenCollisions(prs) {
  const byToken = new Map();
  const untokened = [];
  for (const pr of prs) {
    if (pr.state !== undefined && pr.state !== "open") continue;
    const token = extractToken(pr.title);
    if (token === null) {
      untokened.push({ number: pr.number, title: pr.title });
      continue;
    }
    const key = normalize(token);
    if (!byToken.has(key)) byToken.set(key, { token, prs: [] });
    byToken.get(key).prs.push({ number: pr.number, title: pr.title });
  }
  const collisions = [...byToken.values()]
    .filter((g) => g.prs.length >= 2)
    .map((g) => ({
      token: g.token,
      prs: g.prs.sort((a, b) => a.number - b.number),
    }))
    .sort((a, b) => a.token.localeCompare(b.token));
  return { collisions, untokened };
}

// ── GitHub API (REST via fetch, the openPr.mjs/prodReceipt.mjs pattern;
//    `gh` CLI is NOT guaranteed on the runner) ────────────────────────────

const REPO = process.env.GITHUB_REPOSITORY || "prateekm1007/rishi-terminal";
const API = `https://api.github.com/repos/${REPO}/pulls`;
const MAX_PAGES = 3; // 3 × per_page 100 = 300 open PRs, then refuse (C2)

function die(msg, code = 2) {
  console.error(`duplicate-pr-gate: ${msg}`);
  process.exit(code);
}

async function fetchOpenPRs() {
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (!token) {
    die(
      "FAIL — no GITHUB_TOKEN/GH_TOKEN in the environment; refusing to audit (C2 fail-closed: an unverifiable open-PR list must not pass)",
      1,
    );
  }
  const prs = [];
  let url = `${API}?state=open&per_page=100`;
  for (let page = 1; page <= MAX_PAGES; page++) {
    let res;
    try {
      res = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/vnd.github+json",
          "User-Agent": "rishi-terminal-ci",
        },
        signal: AbortSignal.timeout(30_000),
      });
    } catch (err) {
      die(`FAIL — GitHub API request error on page ${page}: ${err.message} (C2 fail-closed)`, 1);
    }
    if (!res.ok) {
      die(
        `FAIL — GitHub API ${res.status} on page ${page}; refusing to audit a partial open-PR list (C2 fail-closed)`,
        1,
      );
    }
    let json;
    try {
      json = await res.json();
    } catch (err) {
      die(`FAIL — GitHub API returned unparseable JSON on page ${page}: ${err.message} (C2 fail-closed)`, 1);
    }
    if (!Array.isArray(json)) {
      die(`FAIL — GitHub API returned a non-array payload on page ${page} (C2 fail-closed)`, 1);
    }
    for (const pr of json) {
      prs.push({ number: pr.number, title: pr.title ?? "", state: pr.state ?? "open" });
    }
    // Link header pagination (GitHub REST): <https://…/pulls?…&page=2>;
    // rel="next". Absent rel="next" = last page.
    const link = res.headers.get("link") ?? "";
    const next = /<([^>]+)>;\s*rel="next"/.exec(link);
    if (!next) return { prs, truncated: false };
    url = next[1];
    if (page === MAX_PAGES) {
      die(
        `FAIL — more than ${MAX_PAGES * 100} open PRs (page cap ${MAX_PAGES} reached with a next page); the tail is unauditable, refusing (C2 fail-closed — close or merge PRs, or raise MAX_PAGES consciously)`,
        1,
      );
    }
  }
  return { prs, truncated: false }; // unreachable: the loop returns or dies
}

// ── report (branchCheck print style) ─────────────────────────────────────

function printTable(prs, { collisions, untokened }) {
  console.log(
    `duplicate-pr-gate: ${prs.length} open PR(s) audited, ${prs.length - untokened.length} tokened, ${collisions.length} token collision(s)`,
  );
  for (const pr of prs) {
    const token = extractToken(pr.title);
    console.log(
      `  #${pr.number}  ${token === null ? "(no token)" : token}  ${pr.title}`,
    );
  }
  if (untokened.length > 0) {
    console.log(
      `  note: ${untokened.length} open PR(s) carry no type(TOKEN): title — reported, not a C17 collision (C7 branchCheck governs title format)`,
    );
  }
}

async function main() {
  const auditOnly = process.argv.includes("--audit-only");

  const { prs } = await fetchOpenPRs();
  const verdict = findTokenCollisions(prs);

  if (auditOnly) {
    printTable(prs, verdict);
    if (verdict.collisions.length > 0) {
      console.log(
        `duplicate-pr-gate: AUDIT-ONLY — ${verdict.collisions.length} collision(s) recorded above; not failing (--audit-only; the CI step runs without the flag)`,
      );
    } else {
      console.log("duplicate-pr-gate: AUDIT-ONLY — no duplicate tokens among open PRs");
    }
    process.exit(0);
  }

  if (verdict.collisions.length > 0) {
    console.error(`duplicate-pr-gate: FAIL — token(s) owned by 2+ open PRs (C17 → C11/C14: one token, one owner, one open PR; first-PR-wins)`);
    for (const c of verdict.collisions) {
      console.error(`  ✗ token '${c.token}' claimed by ${c.prs.length} open PRs:`);
      for (const pr of c.prs) {
        console.error(`      #${pr.number}  ${pr.title}`);
      }
    }
    process.exit(1);
  }

  printTable(prs, verdict);
  console.log(
    `duplicate-pr-gate: PASS — no task token shared by 2+ open PRs (${prs.length} open, ${prs.length - verdict.untokened.length} tokened)`,
  );
  process.exit(0);
}

const isMain =
  process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop());
if (isMain) main();
