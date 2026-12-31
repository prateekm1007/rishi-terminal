#!/usr/bin/env node
// scripts/ci/deployVerify.mjs — task deploy-rollout-stability (2026-12-31).
//
// Why this exists. The ECS service is Express Mode: an update rolls out as a
// canary deployment with automatic 5XX rollback alarms. deploy-aws-ecs's last
// step ("Update ECS Express Mode service") returns as soon as the update is
// accepted — run 52898139168 reported success at 04:04:15Z without waiting
// for the rollout. Release 41b83eec served from ~04:06Z and had reverted to
// the previous release e6e8aff6 by 04:14:29Z, with no workflow, revert or
// second deploy in this repo. During a later rollout (04:27:57Z → 04:28:29Z)
// the new route already answered 200 while /api/version still reported the
// old SHA: answers are split between old and new tasks for minutes. A green
// deploy job was therefore never evidence that the release was live, let
// alone that it stayed live.
//
// What it does. Polls GET {base}/api/version ({"sha": "<40-hex>", ...}) and
// runs two phases (every deadline is checked at the TOP of the loop and again
// the moment an answer returns — a request takes up to 15 s, so an answer
// that completes after the settle window is reported but never counted; a
// tie fails closed):
//   SETTLE (≤ --settle-seconds, default 600 s, one poll per
//     --interval-seconds, default 20 s): the rollout counts as SERVED only
//     after --consecutive (default 3) consecutive polls return HTTP 200 with
//     sha === expected. Old and mixed answers are tolerated and logged while
//     the tasks swap. If the window elapses first → exit 2 ROLLOUT NOT
//     SERVED, with the last sha that was served.
//   STABLE (--stable-seconds, default 900 s, counted from the SERVED moment):
//     keeps polling. When the window has elapsed a FINAL sample is taken at
//     the deadline first — the last regular poll is up to one interval old,
//     and the hold is never declared over an unobserved interval. A poll
//     whose sha differs from the expected one — the final sample included —
//     triggers two confirmation re-polls ~10 s apart; the first DIFFERING
//     confirmation ends the run with exit 1 ROLLBACK DETECTED (the second
//     would add nothing). If both confirmations serve the expected sha →
//     "transient mismatch" is logged and the hold continues; the window is
//     NOT reset. An UNVERIFIED final sample proves nothing and is retried
//     ~10 s apart until a sample verifies or the unverified streak (3 in a
//     row) ends the run with exit 3 — a stable verdict is never reported over
//     an unverified end. A final mismatch whose confirmations come back
//     inconclusive gets ONE more confirmation round; if it is still unresolved
//     the run ends with exit 3 — never a stable verdict over an unresolved
//     mismatch either.
//   A non-200 / timeout / unparseable body is an UNVERIFIED poll and is never
//     counted as a mismatch: it only breaks the consecutive-match streak and
//     feeds a streak of its own — 3 consecutive unverified polls → exit 3
//     ORIGIN UNREACHABLE. A confirmation that is unverified while the other
//     one does not differ is "inconclusive" — neither transient nor a
//     rollback; its unverified count joins the streak and the next regular
//     poll decides.
//   Success → exit 0 ROLLOUT STABLE. Every outcome prints human lines and
//     ends with one JSON summary line. Total runtime is bounded by settle +
//     stable + 2 min for every allowed cadence: every request carries a 15 s
//     timeout, each sleep is clamped to the phase deadline so the next check
//     lands ON it (a 300 s interval would otherwise overshoot the final
//     sample past the budget), and the hard budget is enforced after every
//     poll — confirmations included — and before any stable verdict (exit 4 if
//     it is ever reached; with the defaults it should not be).
//
// Default-window rationale — stated as what it is: an ASSUMPTION. The
// measured auto-rollback hit within ~6–10 minutes of the shift (04:04:15Z
// update accepted → served ~04:06Z → reverted by 04:14:29Z); the Express
// Mode alarm evaluation window is NOT documented in this repo, so 900 s is
// an assumption, tunable via the flag — and in the deploy job via the
// repository variable ECS_ROLLOUT_STABLE_SECONDS. Set it from AWS evidence
// (service events, 5XX alarm history), not from this number.
//
// Exit codes: 0 ROLLOUT STABLE · 1 ROLLBACK DETECTED · 2 ROLLOUT NOT SERVED
//             3 ORIGIN UNREACHABLE · 4 VERIFY ERROR (internal) · 64 usage
//
// Importing this module has no side effects: main() runs only when invoked
// directly. The decision helpers are pure and are what test/deployVerify.test.ts
// drives with injected polls and a fake clock.

import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const EXIT = Object.freeze({
  OK: 0,
  ROLLBACK: 1,
  NOT_SERVED: 2,
  UNREACHABLE: 3,
  INTERNAL: 4,
  USAGE: 64,
});

export const VERDICT = Object.freeze({
  OK: "ROLLOUT STABLE",
  ROLLBACK: "ROLLBACK DETECTED",
  NOT_SERVED: "ROLLOUT NOT SERVED",
  UNREACHABLE: "ORIGIN UNREACHABLE",
  INTERNAL: "VERIFY ERROR",
});

const KEY_BY_CODE = Object.freeze({
  [EXIT.OK]: "stable",
  [EXIT.ROLLBACK]: "rollback",
  [EXIT.NOT_SERVED]: "not-served",
  [EXIT.UNREACHABLE]: "unreachable",
  [EXIT.INTERNAL]: "internal",
});

/** The verdict string by exit code — the deploy job's log is grepped for these. */
const MESSAGE_BY_CODE = Object.freeze({
  [EXIT.OK]: VERDICT.OK,
  [EXIT.ROLLBACK]: VERDICT.ROLLBACK,
  [EXIT.NOT_SERVED]: VERDICT.NOT_SERVED,
  [EXIT.UNREACHABLE]: VERDICT.UNREACHABLE,
  [EXIT.INTERNAL]: VERDICT.INTERNAL,
});

export const DEFAULTS = Object.freeze({
  settleSeconds: 600,
  stableSeconds: 900,
  intervalSeconds: 20,
  consecutive: 3,
  path: "/api/version",
  confirmGapMs: 10_000,
  unverifiedLimit: 3,
  slackSeconds: 120,
  requestTimeoutMs: 15_000,
});

/** Upper bounds (fail closed, exit 64): a typo must not hold a deploy job for hours. */
const LIMITS = Object.freeze({
  settleSeconds: 3600,
  stableSeconds: 7200,
  intervalSeconds: 300,
  consecutive: 50,
});

/** A sha is a lowercase 40-hex string, exactly as git and /api/version emit it. */
const SHA_RE = /^[0-9a-f]{40}$/;
const NUMERIC_FLAGS = Object.freeze({
  "--settle-seconds": "settleSeconds",
  "--stable-seconds": "stableSeconds",
  "--interval-seconds": "intervalSeconds",
  "--consecutive": "consecutive",
});
const STRING_FLAGS = Object.freeze({
  "--sha": "expectedSha",
  "--base": "base",
  "--path": "path",
});

export const USAGE_LINES = Object.freeze([
  "Usage: node scripts/ci/deployVerify.mjs --sha <40-hex> --base <origin> [--settle-seconds 600] [--stable-seconds 900] [--interval-seconds 20] [--consecutive 3] [--path /api/version]",
  "  --sha              the 40-hex commit SHA the rollout must serve (GITHUB_SHA)",
  "  --base             origin, http(s)://… (NEXT_PUBLIC_BASE_URL)",
  `  --settle-seconds   max wait for the rollout to be served, 0–${LIMITS.settleSeconds} (default ${DEFAULTS.settleSeconds})`,
  `  --stable-seconds   hold after being served, 0–${LIMITS.stableSeconds} (default ${DEFAULTS.stableSeconds}; an assumption, see the header)`,
  `  --interval-seconds poll cadence, 1–${LIMITS.intervalSeconds} (default ${DEFAULTS.intervalSeconds})`,
  `  --consecutive      consecutive matching polls that count as served, 1–${LIMITS.consecutive} (default ${DEFAULTS.consecutive})`,
  `  --path             polled path, must start with "/" (default ${DEFAULTS.path})`,
  "Exit codes: 0 ROLLOUT STABLE · 1 ROLLBACK DETECTED · 2 ROLLOUT NOT SERVED · 3 ORIGIN UNREACHABLE · 4 VERIFY ERROR (internal) · 64 usage",
]);

function clip(text) {
  return JSON.stringify(String(text ?? "").slice(0, 80));
}

function iso(ms) {
  return new Date(ms).toISOString();
}

// ── pure decision helpers ────────────────────────────────────────────────────

/**
 * Classify one raw poll against the expected sha.
 *   match     — HTTP 200 whose JSON body carries sha === expected
 *   mismatch  — HTTP 200 whose JSON body carries a DIFFERENT valid sha
 *   unverified— everything else (non-200, transport error, unparseable body,
 *               no lowercase 40-hex "sha" such as the literal "unknown")
 * An unverified poll is never a match and never a mismatch.
 * @param {{status: number|null, body: string|null, error: string|null}} raw
 * @param {string} expectedSha
 * @returns {{kind: "match"|"mismatch"|"unverified", sha: string|null, detail: string}}
 */
export function classifyPoll(raw, expectedSha) {
  if (raw.status !== 200) {
    return {
      kind: "unverified",
      sha: null,
      detail: raw.error ? `transport error: ${raw.error}` : `HTTP ${raw.status ?? "—"} body ${clip(raw.body)}`,
    };
  }
  let body;
  try {
    body = JSON.parse(raw.body ?? "");
  } catch {
    return { kind: "unverified", sha: null, detail: `HTTP 200, body is not JSON: ${clip(raw.body)}` };
  }
  if (body === null || typeof body !== "object" || Array.isArray(body) || typeof body.sha !== "string" || !SHA_RE.test(body.sha)) {
    return { kind: "unverified", sha: null, detail: `HTTP 200, body carries no lowercase 40-hex "sha": ${clip(raw.body)}` };
  }
  return body.sha === expectedSha
    ? { kind: "match", sha: body.sha, detail: "HTTP 200" }
    : { kind: "mismatch", sha: body.sha, detail: "HTTP 200" };
}

function confirmationSide(c, expectedSha) {
  if (c && typeof c.sha === "string" && SHA_RE.test(c.sha)) return c.sha === expectedSha ? "match" : "differs";
  return "unverified";
}

/**
 * Verdict over the two confirmation re-polls of a stable-phase mismatch.
 *   rollback     — ANY confirmation carries a sha that differs from expected
 *   transient    — BOTH confirmations carry the expected sha
 *   inconclusive — no differing confirmation, but at least one unverified
 *                  (not transient: the expected sha was not confirmed twice;
 *                  not a rollback: unverified is never a mismatch)
 * Decided on the shas themselves, not on the caller's labels.
 * @returns {{type: "rollback"|"transient"|"inconclusive", sides: string[]}}
 */
export function evaluateConfirmations(c1, c2, expectedSha) {
  const sides = [confirmationSide(c1, expectedSha), confirmationSide(c2, expectedSha)];
  if (sides.includes("differs")) return { type: "rollback", sides };
  if (sides.every((s) => s === "match")) return { type: "transient", sides };
  return { type: "inconclusive", sides };
}

/**
 * Options as parseArgs validates them (and runVerify insists on).
 * @typedef {{expectedSha: string, base: string, settleSeconds: number, stableSeconds: number, intervalSeconds: number, consecutive: number, path: string}} Options
 */

/** All problems with an options object; empty = valid. @param {Partial<Options>} o */
export function validateOptions(o) {
  const errors = [];
  if (typeof o.expectedSha !== "string" || !SHA_RE.test(o.expectedSha)) {
    errors.push("--sha must be a lowercase 40-hex commit SHA (the pushed SHA)");
  }
  let base = null;
  if (typeof o.base !== "string") {
    errors.push("--base is required (the origin to poll, http(s)://…)");
  } else {
    try {
      base = new URL(o.base);
      if (base.protocol !== "http:" && base.protocol !== "https:") errors.push(`--base must be http(s), got ${base.protocol}`);
      if (base.search || base.hash) errors.push("--base must not carry a query string or fragment");
    } catch {
      errors.push(`--base is not a URL: ${clip(o.base)}`);
    }
  }
  const int = (name, v, min, max) => {
    if (!Number.isInteger(v) || v < min || v > max) errors.push(`${name} must be an integer ${min}–${max}, got ${String(v)}`);
  };
  int("--settle-seconds", o.settleSeconds, 0, LIMITS.settleSeconds);
  int("--stable-seconds", o.stableSeconds, 0, LIMITS.stableSeconds);
  int("--interval-seconds", o.intervalSeconds, 1, LIMITS.intervalSeconds);
  int("--consecutive", o.consecutive, 1, LIMITS.consecutive);
  if (typeof o.path !== "string" || !o.path.startsWith("/") || /[?#\s]/.test(o.path)) {
    errors.push(`--path must start with "/" and carry no query, fragment or whitespace, got ${clip(o.path)}`);
  }
  return errors;
}

/**
 * Parse the CLI. Returns {ok: true, options} | {ok: true, help: true} |
 * {ok: false, errors}. Accepts only the documented flags; a repeated flag,
 * a missing value or anything out of range is a usage error (exit 64).
 * @param {string[]} argv
 * @returns {{ok: true, options: Options} | {ok: true, help: true} | {ok: false, errors: string[]}}
 */
export function parseArgs(argv) {
  const o = {
    expectedSha: null,
    base: null,
    settleSeconds: DEFAULTS.settleSeconds,
    stableSeconds: DEFAULTS.stableSeconds,
    intervalSeconds: DEFAULTS.intervalSeconds,
    consecutive: DEFAULTS.consecutive,
    path: DEFAULTS.path,
  };
  const errors = [];
  const seen = new Set();
  let help = false;
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--help" || a === "-h") {
      help = true;
      continue;
    }
    if (seen.has(a)) errors.push(`${a} given more than once`);
    seen.add(a);
    if (a in NUMERIC_FLAGS) {
      const v = argv[i + 1];
      if (v === undefined) errors.push(`${a} needs a value`);
      else if (!/^\d+$/.test(v)) errors.push(`${a} must be a non-negative integer, got ${clip(v)}`);
      else o[NUMERIC_FLAGS[a]] = Number(v);
      i += 1;
    } else if (a in STRING_FLAGS) {
      const v = argv[i + 1];
      if (v === undefined) errors.push(`${a} needs a value`);
      else o[STRING_FLAGS[a]] = v;
      i += 1;
    } else {
      errors.push(`unknown argument ${clip(a)}`);
    }
  }
  if (help) return { ok: true, help: true };
  if (typeof o.base === "string") o.base = o.base.replace(/\/+$/, "");
  errors.push(...validateOptions(o));
  return errors.length === 0 ? { ok: true, options: /** @type {Options} */ (o) } : { ok: false, errors };
}

// ── the state machine ────────────────────────────────────────────────────────

/** @param {{expectedSha: string, settleMs: number, stableMs: number, slackMs: number}} cfg */
function createVerifier(cfg, startedAt) {
  return {
    cfg,
    startedAt,
    settleDeadline: startedAt + cfg.settleMs,
    hardDeadline: startedAt + cfg.settleMs + cfg.stableMs + cfg.slackMs,
    phase: "settle",
    consecutiveMatch: 0,
    bestConsecutive: 0,
    unverifiedStreak: 0,
    servedAt: null,
    stableDeadline: null,
    polls: 0,
    settleOther: 0,
    mismatches: 0,
    stableMatch: 0,
    unverified: 0,
    transients: 0,
    inconclusive: 0,
    lastSha: null,
    lastDetail: null,
    rollback: null,
    finalSample: null, // kind of the sample taken at the stable deadline (null until then)
  };
}

/**
 * Apply one classified poll (at nowMs) to the verifier state. Pure apart
 * from the state object it mutates. Returns the decision:
 *   continue         — keep polling (note says what it was)
 *   served           — the consecutive streak completed; phase is now stable
 *   needs-confirmation— a stable-phase mismatch; the driver re-polls
 *   unreachable      — the unverified streak hit the limit
 */
export function advance(state, obs, nowMs) {
  if (obs.kind === "unverified") {
    state.unverified += 1;
    state.unverifiedStreak += 1;
    state.lastDetail = obs.detail;
    // Not a 200 with the expected sha, so the consecutive-match streak breaks.
    state.consecutiveMatch = 0;
    if (state.unverifiedStreak >= state.cfg.unverifiedLimit) return { type: "unreachable" };
    return { type: "continue", note: "unverified" };
  }
  state.unverifiedStreak = 0;
  state.lastSha = obs.sha;
  state.lastDetail = obs.detail;
  if (state.phase === "settle") {
    if (obs.kind === "match") {
      state.consecutiveMatch += 1;
      state.bestConsecutive = Math.max(state.bestConsecutive, state.consecutiveMatch);
      if (state.consecutiveMatch >= state.cfg.consecutive) {
        state.phase = "stable";
        state.servedAt = nowMs;
        state.stableDeadline = nowMs + state.cfg.stableMs;
        return { type: "served" };
      }
      return { type: "continue", note: "settle-match" };
    }
    state.consecutiveMatch = 0;
    state.settleOther += 1;
    return { type: "continue", note: "settle-other" };
  }
  if (obs.kind === "match") {
    state.stableMatch += 1;
    return { type: "continue", note: "stable-match" };
  }
  state.mismatches += 1;
  return { type: "needs-confirmation" };
}

// ── the driver (I/O injected) ─────────────────────────────────────────────────

/**
 * Run both phases. Every dependency is injected so the tests drive it with
 * scripted poll results and a fake clock (no real sleeping, no network).
 * @param {{
 *   options: Options,
 *   poll: () => Promise<{status: number|null, body: string|null, error: string|null}>,
 *   sleep: (ms: number) => Promise<void>,
 *   now: () => number,
 *   log: (line: string) => void,
 *   tuning?: Partial<Pick<typeof DEFAULTS, "confirmGapMs"|"unverifiedLimit"|"slackSeconds">>,
 * }} deps
 * @returns {Promise<{exitCode: number, verdict: string, summary: object, state: object}>}
 */
export async function runVerify({ options, poll, sleep, now, log, tuning = {} }) {
  const problems = validateOptions(options);
  if (problems.length > 0) throw new Error(`deployVerify: invalid options — ${problems.join("; ")}`);
  const cfg = {
    expectedSha: options.expectedSha,
    settleMs: options.settleSeconds * 1000,
    stableMs: options.stableSeconds * 1000,
    intervalMs: options.intervalSeconds * 1000,
    consecutive: options.consecutive,
    confirmGapMs: tuning.confirmGapMs ?? DEFAULTS.confirmGapMs,
    unverifiedLimit: tuning.unverifiedLimit ?? DEFAULTS.unverifiedLimit,
    slackMs: (tuning.slackSeconds ?? DEFAULTS.slackSeconds) * 1000,
  };
  const state = createVerifier(cfg, now());
  const say = (line) => log(`deploy-verify ${iso(now())} ${line}`);
  const classify = (raw) => classifyPoll(raw, cfg.expectedSha);
  const is = (code) => KEY_BY_CODE[code];

  const finish = (code, detail) => {
    const endedAt = now();
    say(`${MESSAGE_BY_CODE[code]} — ${detail}`);
    const summary = {
      tool: "deployVerify",
      verdict: is(code),
      exitCode: code,
      message: MESSAGE_BY_CODE[code],
      expectedSha: cfg.expectedSha,
      servedSha: state.servedAt === null ? null : cfg.expectedSha,
      base: options.base,
      path: options.path,
      startedAt: iso(state.startedAt),
      servedAt: state.servedAt === null ? null : iso(state.servedAt),
      endedAt: iso(endedAt),
      elapsedSeconds: Math.round((endedAt - state.startedAt) / 1000),
      settleSeconds: options.settleSeconds,
      stableSeconds: options.stableSeconds,
      intervalSeconds: options.intervalSeconds,
      consecutive: options.consecutive,
      polls: state.polls,
      bestConsecutive: state.bestConsecutive,
      settleOther: state.settleOther,
      mismatches: state.mismatches,
      stableMatch: state.stableMatch,
      unverified: state.unverified,
      unverifiedLimit: cfg.unverifiedLimit,
      transients: state.transients,
      inconclusive: state.inconclusive,
      lastServedSha: state.lastSha,
      rollback: state.rollback,
      finalSample: state.finalSample,
    };
    log(JSON.stringify(summary));
    return { exitCode: code, verdict: MESSAGE_BY_CODE[code], summary, state };
  };

  const unreachable = () =>
    finish(EXIT.UNREACHABLE, `${cfg.unverifiedLimit} consecutive unverified poll(s) — last: ${state.lastDetail}`);

  // Exit 2 with whatever was last served. `late` marks an answer that
  // completed after the window: it is reported but never counted.
  const notServed = (late, t) => {
    const lastAnswer = state.lastSha
      ? `last served sha ${state.lastSha} (${state.lastDetail})`
      : `no verified answer was ever received (last poll: ${state.lastDetail ?? "none"})`;
    return finish(
      EXIT.NOT_SERVED,
      `${options.settleSeconds} s elapsed with at most ${state.bestConsecutive}/${cfg.consecutive} consecutive match(es); ` +
        `${lastAnswer}` +
        (late ? ` — this last poll completed at +${Math.round((t - state.startedAt) / 1000)} s, AFTER the window, and is not counted` : "") +
        `; expected ${cfg.expectedSha}`,
    );
  };
  const budgetGone = (t) =>
    finish(
      EXIT.INTERNAL,
      `TIME BUDGET EXHAUSTED — settle + stable + ${cfg.slackMs / 1000} s exceeded at ${iso(t)} (budget ${iso(state.hardDeadline)}); failing closed rather than guessing`,
    );

  /** One classified poll with its completion time. */
  const pollOnce = async () => {
    const raw = await poll();
    state.polls += 1;
    const obs = classify(raw);
    return { obs, tPoll: now() };
  };

  const rollbackFinish = (obs, tPoll, confirmations) => {
    state.rollback = { expectedSha: cfg.expectedSha, servedSha: obs.sha, mismatchAt: iso(tPoll), confirmations };
    return finish(
      EXIT.ROLLBACK,
      `expected ${cfg.expectedSha} but served ${obs.sha} at ${iso(tPoll)}, confirmed at ` +
        confirmations.map((c) => `${c.at} (${c.side}${c.sha ? ` ${c.sha}` : ""})`).join(", ") +
        " — the service is no longer on this release: an automatic canary rollback, or a NEWER deploy-aws-ecs run updating the service. Check the deploy-aws-ecs run list before rolling anything back; for a rollback apply the procedure in docs/DR.md",
    );
  };

  /**
   * Re-poll a stable-phase mismatch ~10 s apart, at most twice; the first
   * DIFFERING confirmation ends the sequence (the second would add nothing).
   * Unverified confirmations join the unverified streak.
   */
  const confirmMismatch = async (obs, tPoll) => {
    say(`poll #${state.polls} MISMATCH sha ${obs.sha} != expected ${cfg.expectedSha} — re-polling to confirm`);
    const confirmations = [];
    let rollback = false;
    let overBudget = false;
    for (let k = 1; k <= 2; k += 1) {
      await sleep(cfg.confirmGapMs);
      const c = classify(await poll());
      state.polls += 1;
      const side = confirmationSide(c, cfg.expectedSha);
      confirmations.push({ at: iso(now()), sha: c.sha, side });
      say(`confirmation ${k} ${c.detail}${c.sha ? ` sha ${c.sha}` : ""} — ${side}`);
      // The hard budget is enforced after EVERY poll, confirmations included.
      overBudget = now() >= state.hardDeadline;
      if (overBudget) break;
      if (side === "unverified") {
        state.unverified += 1;
        state.unverifiedStreak += 1;
      } else {
        state.unverifiedStreak = 0;
        state.lastSha = c.sha;
        state.lastDetail = c.detail;
      }
      if (side === "differs") {
        rollback = true;
        break;
      }
    }
    return { rollback, confirmations, overBudget };
  };

  /**
   * Sleep one interval, but never past the phase deadline: the next check
   * lands ON the deadline instead of up to one interval after it, so the
   * settle + stable + 2 min budget holds for every allowed cadence (a 300 s
   * interval would otherwise overshoot the final sample past the budget).
   */
  const nap = async () => {
    const deadline = state.phase === "settle" ? state.settleDeadline : state.stableDeadline;
    await sleep(Math.min(cfg.intervalMs, Math.max(0, deadline - now())));
  };

  /** Count and log a stable-phase mismatch that was NOT a rollback. */
  const noteConfirmations = (confirmations, whatNext) => {
    if (confirmations.every((c) => c.side === "match")) {
      state.transients += 1;
      say(`transient mismatch — both confirmations served ${cfg.expectedSha}; ${whatNext}`);
    } else {
      state.inconclusive += 1;
      say(`confirmation inconclusive (${confirmations.map((c) => c.side).join(", ")}) — an unverified poll is never a mismatch; ${whatNext}`);
    }
  };

  for (;;) {
    const tTop = now();
    if (tTop >= state.hardDeadline) return budgetGone(tTop);
    if (state.phase === "settle" && tTop >= state.settleDeadline) return notServed(false, tTop);
    if (state.phase === "stable" && tTop >= state.stableDeadline) {
      // Final sample at or after the deadline (Codex P2, PR #706 thread
      // 5106562207): the last regular poll is up to one interval old, and the
      // hold must not be declared over an unobserved interval. The sample goes
      // through the same rules as any stable-phase poll — a confirmed rollback
      // ends the run here too. An UNVERIFIED sample proves nothing, so it is
      // retried ~10 s apart until a sample verifies or the unverified streak
      // (3 in a row) ends the run with exit 3: a stable verdict is never
      // reported over an unverified end (Codex P2, head ad26c004).
      let obs;
      let tPoll;
      let d;
      for (let attempt = 0; ; attempt += 1) {
        if (attempt > 0) await sleep(cfg.confirmGapMs);
        ({ obs, tPoll } = await pollOnce());
        state.finalSample = obs.kind;
        if (tPoll >= state.hardDeadline) return budgetGone(tPoll);
        say(`final sample${attempt ? ` retry ${attempt}` : ""} at +${Math.round((tPoll - state.startedAt) / 1000)} s — ${obs.kind === "unverified" ? `UNVERIFIED ${obs.detail}` : `${obs.detail} sha ${obs.sha}`}`);
        d = advance(state, obs, tPoll);
        if (d.type !== "continue" || d.note !== "unverified") break;
      }
      if (d.type === "unreachable") return unreachable();
      if (d.type === "needs-confirmation") {
        let c = await confirmMismatch(obs, tPoll);
        if (c.overBudget) return budgetGone(now());
        if (state.unverifiedStreak >= cfg.unverifiedLimit) return unreachable();
        if (c.rollback) return rollbackFinish(obs, tPoll, c.confirmations);
        if (!c.confirmations.every((x) => x.side === "match")) {
          // Inconclusive at the deadline: no later regular poll exists to
          // resolve an observed mismatch, so ONE more confirmation round runs
          // (~10 s apart, inside the budget). Both match → transient; any
          // differing → rollback; still unresolved → exit 3: a stable verdict
          // is never reported over an unresolved mismatch (Codex P2, head efb7bba3).
          if (now() >= state.hardDeadline) return budgetGone(now());
          c = await confirmMismatch(obs, tPoll);
          if (c.overBudget) return budgetGone(now());
          if (state.unverifiedStreak >= cfg.unverifiedLimit) return unreachable();
          if (c.rollback) return rollbackFinish(obs, tPoll, c.confirmations);
          if (!c.confirmations.every((x) => x.side === "match")) {
            return finish(
              EXIT.UNREACHABLE,
              `the final sample served ${obs.sha} at ${iso(tPoll)} and the mismatch could not be resolved after two confirmation rounds ` +
                `(${c.confirmations.map((x) => x.side).join(", ")}) — a stable verdict needs a verified end`,
            );
          }
        }
        noteConfirmations(c.confirmations, "the stable window has elapsed");
      }
      // Never a stable verdict past the hard budget.
      if (now() >= state.hardDeadline) return budgetGone(now());
      return finish(
        EXIT.OK,
        `${cfg.expectedSha} served at ${iso(state.servedAt)} and held for ${options.stableSeconds} s — ` +
          `${state.stableMatch} stable-phase poll(s) matched, ${state.unverified} unverified, ${state.transients} transient mismatch(es), ` +
          `${state.inconclusive} inconclusive confirmation(s); ${state.polls} poll(s) in total; final sample ${state.finalSample}`,
      );
    }

    const { obs, tPoll } = await pollOnce();

    // Deadlines are re-checked the moment the answer returns — a real request
    // takes up to 15 s, so an answer that started inside the window can land
    // outside it. Such an answer is reported but never advances the state:
    // neither the served streak nor the unverified streak (a tie fails closed).
    if (tPoll >= state.hardDeadline) return budgetGone(tPoll);
    if (state.phase === "settle" && tPoll >= state.settleDeadline) {
      if (obs.sha) state.lastSha = obs.sha; // reported below; an unverified late answer keeps the earlier sha
      state.lastDetail = obs.detail;
      say(`poll #${state.polls} ${obs.kind.toUpperCase()} — ${obs.detail} — completed after the settle window; not counted`);
      return notServed(true, tPoll);
    }
    const d = advance(state, obs, tPoll);

    if (d.type === "unreachable") return unreachable();
    if (d.type === "continue") {
      if (d.note === "unverified") {
        say(`poll #${state.polls} UNVERIFIED — ${obs.detail} (streak ${state.unverifiedStreak}/${cfg.unverifiedLimit})`);
      } else if (d.note === "settle-match") {
        say(`poll #${state.polls} sha ${obs.sha} — settle: ${state.consecutiveMatch}/${cfg.consecutive} consecutive`);
      } else if (d.note === "settle-other") {
        say(`poll #${state.polls} sha ${obs.sha} — settle: served ${obs.sha} (expected ${cfg.expectedSha}); tolerated while the tasks swap`);
      } else {
        say(`poll #${state.polls} sha ${obs.sha} — stable: held for ${Math.round((tPoll - state.servedAt) / 1000)} s`);
      }
      await nap();
      continue;
    }
    if (d.type === "served") {
      say(
        `ROLLOUT SERVED — ${cfg.consecutive} consecutive poll(s) served ${cfg.expectedSha} at +${Math.round((tPoll - state.startedAt) / 1000)} s; ` +
          `holding the stable window for ${options.stableSeconds} s (until ${iso(state.stableDeadline)})`,
      );
      await nap();
      continue;
    }

    // needs-confirmation: a stable-phase mismatch.
    const c = await confirmMismatch(obs, tPoll);
    if (c.overBudget) return budgetGone(now());
    if (state.unverifiedStreak >= cfg.unverifiedLimit) return unreachable();
    if (c.rollback) return rollbackFinish(obs, tPoll, c.confirmations);
    noteConfirmations(c.confirmations, "continuing (the stable window is not reset)");
    await nap();
  }
}

// ── real I/O + entry point ───────────────────────────────────────────────────

const realSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** One raw poll: cache-busted GET with a hard timeout. Never throws. */
function makeHttpPoll(base, path, timeoutMs) {
  const url = `${base.replace(/\/+$/, "")}${path}`;
  return async () => {
    try {
      const res = await fetch(`${url}?t=${Date.now()}`, {
        headers: { accept: "application/json", "cache-control": "no-cache", "user-agent": "deploy-verify/1" },
        redirect: "follow",
        signal: AbortSignal.timeout(timeoutMs),
      });
      const body = await res.text();
      return { status: res.status, body, error: null };
    } catch (err) {
      const timedOut = err instanceof Error && err.name === "TimeoutError";
      return { status: null, body: null, error: timedOut ? `no answer within ${timeoutMs} ms` : String(err instanceof Error ? err.message : err) };
    }
  };
}

/**
 * CLI entry. Returns the exit code; prints usage errors to stderr. Any
 * unexpected failure is reported as exit 4 — it must never land on 1, which
 * means ROLLBACK DETECTED.
 * @param {string[]} argv
 * @param {{
 *   log?: (line: string) => void,
 *   err?: (line: string) => void,
 *   poll?: () => Promise<{status: number|null, body: string|null, error: string|null}>,
 *   sleep?: (ms: number) => Promise<void>,
 *   now?: () => number,
 * }} [io]
 */
export async function main(argv, io = {}) {
  const out = io.log ?? console.log;
  const err = io.err ?? console.error;
  const parsed = parseArgs(argv);
  if (parsed.help) {
    USAGE_LINES.forEach(out);
    return EXIT.OK;
  }
  if (!parsed.ok) {
    err([...USAGE_LINES, ...parsed.errors.map((e) => `deploy-verify: ${e}`)].join("\n"));
    return EXIT.USAGE;
  }
  const options = parsed.options;
  try {
    const r = await runVerify({
      options,
      poll: io.poll ?? makeHttpPoll(options.base, options.path, DEFAULTS.requestTimeoutMs),
      sleep: io.sleep ?? realSleep,
      now: io.now ?? Date.now,
      log: out,
    });
    return r.exitCode;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    out(`deploy-verify ${new Date().toISOString()} ${VERDICT.INTERNAL} — ${message}`);
    out(JSON.stringify({ tool: "deployVerify", verdict: KEY_BY_CODE[EXIT.INTERNAL], exitCode: EXIT.INTERNAL, message: VERDICT.INTERNAL, error: message }));
    return EXIT.INTERNAL;
  }
}

const invokedDirectly = (() => {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return pathToFileURL(realpathSync(entry)).href === import.meta.url;
  } catch {
    return false;
  }
})();

if (invokedDirectly) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (e) => {
      console.error(`deploy-verify: ${e instanceof Error ? e.stack : e}`);
      process.exitCode = EXIT.INTERNAL;
    },
  );
}
