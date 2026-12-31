#!/usr/bin/env node
// scripts/ci/deployEcsPaths.mjs — the ECS deploy trigger's path filter as ONE
// checked definition.
//
// Defect (audit 2026-12-30): FD-34 made `.github/workflows/deploy-aws-ecs.yml`
// the only production deploy path, but — unlike the Vercel ignored-build-step —
// it had no skip rule: EVERY push to main built an image and rolled the
// service. On 2026-12-30 the docs-only merges #669 (06:11Z) and #666 (06:41Z)
// each rolled ECS (deploy-aws-ecs runs 52692594459 and 52696660042). The C8
// cadence gate exempts exactly those merges because "the ignored build step
// skips them" — a premise that had stopped being true for production.
//
// ECS_DEPLOY_PATHS below is the single definition of what does NOT deploy to
// ECS. The workflow's `on.push.paths` must equal it verbatim; workflowLint
// runs checkDeployEcsWorkflow on that file on every CI run
// (test/workflows.shape.test.ts), so the filter cannot silently drift.
//
// The scope mirrors the C8 deploy-skip scope (SKIP_PATHS in
// scripts/ci/deployCadence.mjs, rule 3 of scripts/ci/vercel-ignore.sh) with ONE
// deliberate difference: `docs/methodology/**` re-deploys, because the
// Dockerfile bakes those files into the image (lib/methodology/index.ts reads
// them at build time and .dockerignore re-includes them). A methodology
// change is a production change; the Vercel-era scope never made that
// distinction.
//
// GitHub `paths` semantics (GitHub docs, "Workflow syntax for GitHub Actions"):
// patterns are evaluated in order and a later matching pattern wins — a
// negative `!` pattern after a positive match excludes the path, a positive
// pattern after a negative match includes it again. The workflow runs when at
// least one changed file is included, and pushes use a two-dot diff, so a
// merge push is judged on everything the merge brought to main. An unknown
// path is included: a skip gate that guesses must never stop shipping code
// (Constitution art. II — fail closed).

import yaml from "js-yaml";

/** The workflow file this policy governs. */
export const ECS_WORKFLOW_FILE = "deploy-aws-ecs.yml";

/**
 * Ordered GitHub `paths` patterns for `on.push` in deploy-aws-ecs.yml.
 * Order is part of the policy: `docs/methodology/**` must come AFTER the
 * two negative patterns that would otherwise exclude it.
 */
export const ECS_DEPLOY_PATHS = Object.freeze([
  "**", // include everything …
  "!*.md", // … except markdown at any depth (root included explicitly) …
  "!**/*.md",
  "!docs/**", // … except docs …
  "docs/methodology/**", // … but methodology docs ARE baked into the image
  "!scripts/ci/**",
  "!artifacts/**",
  "!.github/**",
  "!test/**", // … and except tests — #708/#710 each rolled production ECS (founder order 2026-12-31 item 3)
]);

/** Translate one GitHub Actions path glob into an anchored RegExp. */
export function globToRegExp(pattern) {
  let p = pattern;
  const negate = p.startsWith("!");
  if (negate) p = p.slice(1);
  let re = "";
  for (let i = 0; i < p.length; i++) {
    const c = p[i];
    if (c === "*") {
      if (p[i + 1] === "*") {
        // `**` matches across directory separators; `**/` also matches zero segments.
        if (p[i + 2] === "/") {
          re += "(?:.*/)?";
          i += 2;
        } else {
          re += ".*";
          i += 1;
        }
      } else {
        re += "[^/]*";
      }
    } else if (c === "?") {
      re += "[^/]";
    } else if (c === "+") {
      re += "[^/]+";
    } else if (c === "[" || c === "]") {
      re += c;
    } else if ("\\^$.|(){}".includes(c)) {
      re += `\\${c}`;
    } else {
      re += c;
    }
  }
  return { negate, re: new RegExp(`^${re}$`) };
}

/**
 * GitHub's documented evaluation: walk the patterns in order and let the LAST
 * matching pattern decide. Returns true when the path is INCLUDED.
 */
export function matchesGitHubPaths(path, patterns = ECS_DEPLOY_PATHS) {
  let included = false;
  let matched = false;
  for (const raw of patterns) {
    const { negate, re } = globToRegExp(raw);
    if (re.test(path)) {
      matched = true;
      included = !negate;
    }
  }
  // A path no pattern mentions is included (the lone `**` normally catches it).
  return matched ? included : true;
}

/** True when a push whose changed files are exactly `files` deploys. */
export function pushTriggersDeploy(files, patterns = ECS_DEPLOY_PATHS) {
  return files.some((f) => matchesGitHubPaths(f, patterns));
}

/** `on.push.paths` of a workflow document, or null when absent. */
export function pushPathsFilter(text) {
  const doc = yaml.load(text);
  const triggers = doc.on !== undefined ? doc.on : doc[true];
  const push = triggers && typeof triggers === "object" ? triggers.push : undefined;
  const paths = push && typeof push === "object" ? push.paths : undefined;
  return Array.isArray(paths) ? paths : null;
}

/**
 * The policy check workflowLint runs on deploy-aws-ecs.yml.
 * @returns {{ok: boolean, errors: string[]}}
 */
export function checkDeployEcsWorkflow(text, label = ECS_WORKFLOW_FILE) {
  const errors = [];
  const fail = (m) => errors.push(`${label}: ${m}`);

  const paths = pushPathsFilter(text);
  if (paths === null) {
    fail(
      "has no `on.push.paths` filter — every push to main deploys, including docs-only " +
        "merges the C8 cadence gate treats as exempt (FD-34); it must equal ECS_DEPLOY_PATHS " +
        "(scripts/ci/deployEcsPaths.mjs)",
    );
    return { ok: false, errors };
  }
  if (paths.length !== ECS_DEPLOY_PATHS.length || paths.some((p, i) => p !== ECS_DEPLOY_PATHS[i])) {
    fail(
      "`on.push.paths` differs from ECS_DEPLOY_PATHS (scripts/ci/deployEcsPaths.mjs) — " +
        `workflow has [${paths.join(", ")}], policy is [${ECS_DEPLOY_PATHS.join(", ")}]`,
    );
  }
  // Behavioural pins, independent of the literal list: the gate must still say
  // what it was written to say if someone edits both lists "consistently".
  const MUST_SKIP = ["README.md", "docs/evidence/round1/x.md", "scripts/ci/deployCadence.mjs", "artifacts/phase6/x.json", ".github/workflows/ci.yml", "test/deployEcsPaths.test.ts"];
  const MUST_DEPLOY = ["app/page.tsx", "lib/lab/resilience.ts", "docs/methodology/charlie-munger.md", "Dockerfile"];
  for (const f of MUST_SKIP) if (pushTriggersDeploy([f], paths)) fail(`would deploy for a docs/CI-only change to ${f}`);
  for (const f of MUST_DEPLOY) if (!pushTriggersDeploy([f], paths)) fail(`would NOT deploy a production change to ${f}`);

  return { ok: errors.length === 0, errors };
}
