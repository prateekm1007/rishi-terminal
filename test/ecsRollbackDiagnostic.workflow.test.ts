/**
 * ECS-ROLLBACK-DIAGNOSTIC WORKFLOW CONTRACT (task ecs-rollback-diagnostic)
 *
 * Why: on 2026-12-31 the release 41b83eec rolled out at 04:01:49Z and had
 * reverted to e6e8aff6 by 04:14:29Z with no workflow, revert or second deploy
 * in this repo. The cause is not visible from outside AWS. The workflow this
 * spec pins is a READ-ONLY, dispatchable diagnostic that collects the AWS
 * evidence (service status/deployments/events, 5XX alarm history, ALB 5XX).
 * It holds an OIDC role reference, so it is production code that holds
 * secrets (C23) and gets a mechanical contract.
 *
 * Dispatch only (no pull_request trigger): a pull_request trigger was tried
 * and removed after run 52909175292 (2026-12-31T05:32Z, branch
 * fix/ecs-rollback-diagnostic) failed at the OIDC step with "Could not assume
 * role with OIDC: Not authorized to perform sts:AssumeRoleWithWebIdentity": the
 * role does not admit the pull_request subject, so a PR run is a permanently
 * red check that can never collect evidence. The evidence is produced by a
 * dispatch on main after merge.
 *
 * Fail-first (C5): this spec was written before the workflow existed and
 * failed with "workflow file does not exist" on every case; the workflow was
 * then written to make it pass. The dispatch-only change was made the same
 * way: the spec demanded workflow_dispatch alone while the file still carried
 * pull_request, and failed, before the trigger was removed. It reads the real
 * checked-in YAML (no network) and runs it through the shared workflow linter.
 *
 * C32: collectProblems is the gate. The "mutants" block feeds it deliberately
 * broken copies of the REAL workflow and asserts each one is refused - a gate
 * that cannot fail is not a gate.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { lintWorkflow } from "../scripts/ci/workflowLint.mjs";
import { expressions, parseWorkflow } from "../scripts/ci/backup/workflowSecretAudit.mjs";

const WF_REL = ".github/workflows/ecs-rollback-diagnostic.yml";
const WF_DIR = join(process.cwd(), ".github", "workflows");
const WF_PATH = join(WF_DIR, "ecs-rollback-diagnostic.yml");
const DEPLOY_PATH = join(WF_DIR, "deploy-aws-ecs.yml");

/** The brief's window: 04:01Z (rollout) to 04:14Z (revert) of 2026-12-31. */
const WINDOW = { since: "2026-12-31T04:01:00Z", until: "2026-12-31T04:14:00Z" } as const;
/** The only secret the workflow may name: the deploy role, mirrored from deploy-aws-ecs.yml. */
const ROLE_SECRET = "AWS_ECS_DEPLOY_ROLE_ARN";
const SERVICE_ARN = "arn:aws:ecs:ap-southeast-2:182056672179:service/rishi-terminal/rishi-terminal";
const OIDC_ACTION = "aws-actions/configure-aws-credentials@v4";

const READ_ONLY_RE = /^(describe|list|get|search)-/;
/** AWS services the diagnostic is allowed to read. Anything else is a contract change. */
const AWS_SERVICES = new Set(["sts", "ecs", "cloudwatch", "elbv2"]);
const TRACE_RE = /\bset\s+-[a-z]*x|set\s+-o\s+xtrace|\b(bash|sh)\s+-[a-z]*x\b|\bprintenv\b|\benv\s+\|/g;
/**
 * Every `aws <token>` occurrence in the workflow must be one of these, each exactly
 * once: the wrapper's single invocation, the CLI's own version banner, and the two
 * places a command is echoed as TEXT (the step summary and a REFUSALS line). There is
 * no "command position" heuristic, so `sudo aws x`, `time aws x` or a second `aws $*`
 * cannot slip past: any other occurrence, or a repeated one, is a stray invocation.
 */
const AWS_OCCURRENCES: { needle: string; token: RegExp }[] = [
  { needle: 'aws "$@"', token: /^"\$@"$/ },
  { needle: "aws --version", token: /^--version$/ },
  { needle: "aws $*", token: /^\$\*$/ },
  { needle: "aws %s\\n'", token: /^%s\\n'$/ },
];

type Rec = Record<string, unknown>;
const asRec = (v: unknown): Rec => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : {});
const asList = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
/** js-yaml is YAML 1.1: `on:` resolves to the boolean key `true` (the string "true" at runtime). */
const triggersOf = (doc: Rec): Rec => asRec(doc.on ?? doc["true"]);
const sameRecord = (a: unknown, b: unknown): boolean => {
  const ra = asRec(a);
  const rb = asRec(b);
  const ka = Object.keys(ra).sort();
  const kb = Object.keys(rb).sort();
  return (
    JSON.stringify(ka) === JSON.stringify(kb) && ka.every((k) => JSON.stringify(ra[k]) === JSON.stringify(rb[k]))
  );
};
const stripComments = (s: string): string =>
  s
    .split("\n")
    .filter((l) => !/^\s*#/.test(l))
    .join("\n");

/** Every `aws <token>` outside the pinned forms, and any pinned form that does not occur exactly once. */
function strayAws(text: string): string[] {
  const seen = new Map<string, number>();
  const stray: string[] = [];
  for (const m of text.matchAll(/\baws\s+(\S+)/g)) {
    const pinned = AWS_OCCURRENCES.find((o) => o.token.test(m[1]));
    if (pinned) seen.set(pinned.needle, (seen.get(pinned.needle) ?? 0) + 1);
    else stray.push(`'aws ${m[1]}' is a stray invocation of the aws binary`);
  }
  for (const o of AWS_OCCURRENCES) {
    const n = seen.get(o.needle) ?? 0;
    if (n !== 1) stray.push(`'${o.needle}' occurs ${n} time(s), expected exactly 1`);
  }
  return stray;
}

function loadWorkflow(): string {
  if (!existsSync(WF_PATH)) throw new Error(`workflow file does not exist: ${WF_REL}`);
  return readFileSync(WF_PATH, "utf8");
}

interface CallSite {
  fn: string;
  service: string;
  sub: string;
  line: string;
}

function runBlocks(doc: Rec): { step: string; run: string }[] {
  return Object.values(asRec(doc.jobs)).flatMap((job) =>
    asList(asRec(job).steps)
      .map((s) => asRec(s))
      .filter((s) => typeof s.run === "string")
      .map((s) => ({ step: String(s.name ?? "?"), run: s.run as string })),
  );
}

const oidcStep = (doc: Rec): Rec =>
  Object.values(asRec(doc.jobs))
    .flatMap((job) => asList(asRec(job).steps).map((s) => asRec(s)))
    .find((s) => s.uses === OIDC_ACTION) ?? {};

/** The contract, as a list of problems. Empty = the workflow is what the brief asked for. */
function collectProblems(text: string, deployText: string): string[] {
  const problems: string[] = [];
  const fail = (m: string) => problems.push(m);
  problems.push(...lintWorkflow(text, WF_REL).errors);

  let doc: Rec;
  let deploy: Rec;
  try {
    doc = asRec(parseWorkflow(text));
    deploy = asRec(parseWorkflow(deployText));
  } catch (e) {
    fail(`does not parse as YAML - ${(e as Error).message.split("\n")[0]}`);
    return problems;
  }

  // - identity ---------------------------------------------------------------
  if (doc.name !== "ecs-rollback-diagnostic") fail(`name is ${JSON.stringify(doc.name)}`);

  // - trigger set: workflow_dispatch ONLY. A pull_request run was refused by the
  //   role (run 52909175292) and would be a permanently red check that can
  //   never collect evidence.
  const triggers = triggersOf(doc);
  const keys = Object.keys(triggers).sort();
  if (JSON.stringify(keys) !== JSON.stringify(["workflow_dispatch"]))
    fail(
      `trigger set is [${keys}], expected exactly [workflow_dispatch]: no pull_request trigger (the role refused the pull_request subject in run 52909175292)`,
    );

  // - dispatch inputs = the brief's window, and the same values when an input is cleared
  const inputs = asRec(asRec(triggers.workflow_dispatch).inputs);
  if (JSON.stringify(Object.keys(inputs).sort()) !== JSON.stringify(["since", "until"]))
    fail(`workflow_dispatch inputs are [${Object.keys(inputs)}], expected exactly [since, until]`);
  for (const k of ["since", "until"] as const) {
    const input = asRec(inputs[k]);
    if (input.type !== "string") fail(`inputs.${k}.type is ${JSON.stringify(input.type)}, expected string`);
    if (input.default !== WINDOW[k]) fail(`inputs.${k} default is ${JSON.stringify(input.default)}, expected ${WINDOW[k]}`);
    // A dispatch that clears an input must not produce an empty window: the read
    // step falls back to the same constant.
    const m = new RegExp(`\\$\\{\\{ inputs\\.${k} \\|\\| '([^']+)' \\}\\}`).exec(text);
    if (!m) fail(`no shell fallback for inputs.${k}: a cleared input must fall back to the default window`);
    else if (m[1] !== WINDOW[k]) fail(`inputs.${k} fallback ${m[1]} differs from its default ${WINDOW[k]}`);
  }

  // - least privilege, one job, bounded time -----------------------------------
  if (!sameRecord(doc.permissions, { "id-token": "write", "contents": "read" }))
    fail(`permissions are ${JSON.stringify(doc.permissions)}, expected exactly {id-token: write, contents: read}`);
  if (!sameRecord(doc.concurrency, { group: "ecs-rollback-diagnostic", "cancel-in-progress": false }))
    fail(`concurrency is ${JSON.stringify(doc.concurrency)}, expected a non-cancelling group ecs-rollback-diagnostic`);
  const jobs = asRec(doc.jobs);
  if (Object.keys(jobs).length !== 1) fail(`declares ${Object.keys(jobs).length} jobs, expected exactly one`);
  for (const [name, job0] of Object.entries(jobs)) {
    const job = asRec(job0);
    if (job.permissions !== undefined) fail(`job ${name} carries its own permissions block; only the workflow-level block is allowed`);
    if (job["timeout-minutes"] !== 15) fail(`job ${name} timeout-minutes is ${JSON.stringify(job["timeout-minutes"])}, expected 15`);
  }

  // - the OIDC step mirrors deploy-aws-ecs.yml EXACTLY (same role, same region) -
  const mine = oidcStep(doc);
  const ref = oidcStep(deploy);
  if (Object.keys(mine).length === 0) fail(`no ${OIDC_ACTION} step`);
  if (Object.keys(ref).length === 0) fail("deploy-aws-ecs.yml no longer has an OIDC step to mirror: re-decide the reference with evidence");
  if (!sameRecord(mine.with, ref.with))
    fail(`OIDC step with: is ${JSON.stringify(mine.with)}; deploy-aws-ecs.yml has ${JSON.stringify(ref.with)} - mirror it exactly`);
  const env = asRec(doc.env);
  if (env.AWS_REGION !== "ap-southeast-2") fail(`AWS_REGION is ${JSON.stringify(env.AWS_REGION)}, expected ap-southeast-2`);
  if (env.ECS_SERVICE_ARN !== SERVICE_ARN) fail(`ECS_SERVICE_ARN is ${JSON.stringify(env.ECS_SERVICE_ARN)}`);
  if (asRec(deploy.env).ECS_SERVICE_ARN !== SERVICE_ARN) fail("deploy-aws-ecs.yml ECS_SERVICE_ARN moved: re-decide the service ARN with evidence");

  // - secrets: one named reference, never the context, never serialized, no trace
  for (const expr of expressions(text)) {
    if (/\btoJSON\s*\(/.test(expr)) fail(`expression '${expr}' serializes a context`);
    for (const m of expr.matchAll(/\bsecrets\s*(\.\s*([A-Za-z0-9_]+)|\[[^\]]*\])?/g)) {
      if (m[2] === undefined) fail(`expression '${expr}' reaches the whole secrets context`);
      else if (m[2] !== ROLE_SECRET) fail(`expression '${expr}' names secret '${m[2]}'; only ${ROLE_SECRET} is allowed`);
    }
  }
  const secretRefs = [...text.matchAll(/\bsecrets\.[A-Za-z0-9_]+/g)].map((m) => m[0]);
  if (secretRefs.length !== 1 || secretRefs[0] !== `secrets.${ROLE_SECRET}`)
    fail(`secrets.<NAME> appears ${secretRefs.length} time(s) [${secretRefs.join(", ")}]; expected exactly one reference to secrets.${ROLE_SECRET}`);
  for (const t of new Set([...text.matchAll(TRACE_RE)].map((m) => m[0])))
    fail(`shell trace / environment dump pattern '${t}' is present`);

  // - every aws subcommand is read-only, and the binary appears only in pinned places
  problems.push(
    ...strayAws(stripComments(text)).map((p) => `aws binary: ${p} (the only invocation must be 'aws "$@" "\${extra[@]}"' inside the wrapper)`),
  );
  const callSites: CallSite[] = [];
  for (const b of runBlocks(doc)) {
    const run = stripComments(b.run);
    const lineOf = (i: number) => run.slice(0, i).split("\n").length;
    const lines = run.split("\n");
    for (const m of run.matchAll(/\b(aws_api|aws_doc)\s+"[^"\n]*"\s+(\S+)\s+([a-z0-9]+)\s+(\S+)/g)) {
      const [fn, , service, sub] = [m[1], m[2], m[3], m[4]];
      const where = `${b.step}: ${fn} ${service} ${sub}`;
      const line = lines[lineOf(m.index) - 1] ?? "";
      if (!AWS_SERVICES.has(service)) fail(`${where}: service is not one of [${[...AWS_SERVICES].join(", ")}]`);
      const variable = sub.startsWith('"') || sub.startsWith("$");
      if (fn === "aws_doc") {
        if (sub !== "help") fail(`${where}: documentation reads may only ask for help`);
      } else if (variable) {
        if (sub !== '"$c"') fail(`${where}: a variable subcommand is only allowed as the harvested "$c" form`);
      } else if (!READ_ONLY_RE.test(sub)) {
        fail(`${where}: subcommand is not read-only (describe-/list-/get-/search-)`);
      }
      callSites.push({ fn, service, sub, line });
    }
  }
  for (const req of [
    ["aws_api", "sts", "get-caller-identity"],
    ["aws_api", "ecs", "describe-express-gateway-service"],
    ["aws_api", "ecs", "describe-services"],
    ["aws_doc", "ecs", "help"],
    ["aws_api", "cloudwatch", "describe-alarms"],
    ["aws_api", "cloudwatch", "describe-alarm-history"],
    ["aws_api", "elbv2", "describe-load-balancers"],
    ["aws_api", "cloudwatch", "get-metric-statistics"],
  ]) {
    if (!callSites.some((c) => c.fn === req[0] && c.service === req[1] && c.sub === req[2]))
      fail(`missing required read: ${req.join(" ")}`);
  }
  if (callSites.filter((c) => c.sub === '"$c"').length > 1) fail("more than one variable-subcommand call site");
  // Two guards back the one dynamic call site: the wrapper refuses anything
  // that is not help/describe-/list-/get-/search-, and the harvested-name
  // loop only ever passes list-* names.
  if (!/case "\$sub" in\s*\n\s*help\|describe-\*\|list-\*\|get-\*\|search-\*\) ;;/.test(text))
    fail("the wrapper's runtime allow-list (case on $sub: help|describe-*|list-*|get-*|search-*) is missing or altered");
  if (!/case "\$c" in\s*\n\s*list-\*\) aws_api "[^"]*" \S+ ecs "\$c" --region "\$AWS_REGION" ;;/.test(text))
    fail("the harvested-name loop must sit under a literal 'case \"$c\" in list-*)' guard");

  // - the brief's refusal wrapper shape ----------------------------------------
  for (const needle of ["set +e", 'aws "$@" "${extra[@]}" 2>&1', "rc=$?", "head -c 600", "::error title=AWS refused rc=$rc::", "--no-cli-pager"])
    if (!text.includes(needle)) fail(`read wrapper is missing: ${needle}`);

  // - alarms: every state (the StateValue enum is OK|ALARM|INSUFFICIENT_DATA), StateUpdate history
  const alarms = callSites.find((c) => c.sub === "describe-alarms")?.line ?? "";
  if (!alarms.includes("--max-records 100")) fail("describe-alarms must pass --max-records 100");
  if (/--state-value/.test(alarms)) fail("describe-alarms must not filter by --state-value: a filter hides alarms");
  const history = callSites.find((c) => c.sub === "describe-alarm-history")?.line ?? "";
  for (const needle of ["--alarm-name", "--start-date", "--end-date", "--history-item-type StateUpdate"])
    if (!history.includes(needle)) fail(`describe-alarm-history is missing ${needle}`);

  // - ALB 5XX at 60-second Sum over the window -------------------------------
  if (!text.includes("for m in HTTPCode_ELB_5XX_Count HTTPCode_Target_5XX_Count RequestCount; do"))
    fail("metric loop must be exactly HTTPCode_ELB_5XX_Count HTTPCode_Target_5XX_Count RequestCount");
  for (const needle of ["--namespace AWS/ApplicationELB", "Name=LoadBalancer,Value=", "--period 60", "--statistics Sum"])
    if (!text.includes(needle)) fail(`get-metric-statistics is missing ${needle}`);

  // - the conclusion rule: fail ONLY when every counted read was refused -------
  if (!text.includes("$GITHUB_STEP_SUMMARY")) fail("no step summary is written");
  const steps = Object.values(asRec(doc.jobs)).flatMap((job) => asList(asRec(job).steps).map((s) => asRec(s)));
  const last = steps[steps.length - 1] ?? {};
  if (last.name !== "REFUSALS" || last.if !== "always()") fail("the last step must be the always()-run REFUSALS step");
  else if (!/if \[ "\$reads" -gt 0 \] && \[ "\$refused" -eq "\$reads" \]; then\s*\n\s*echo "::error/.test(String(last.run)))
    fail("job conclusion must fail only when every counted read was refused");
  else if (!String(last.run).includes("## REFUSALS")) fail("the REFUSALS step must write the ## REFUSALS heading");

  return problems;
}

/** Apply one deliberate defect; a source string that is absent makes the mutant fail loudly. */
const mutate = (text: string, from: string, to: string): string => {
  if (!text.includes(from)) throw new Error(`mutant source is missing from the workflow: ${from}`);
  return text.replace(from, to);
};

const MUTANTS: [string, (t: string) => string, RegExp][] = [
  ["a write verb in the wrapper", (t) => mutate(t, "ecs describe-services --cluster", "ecs update-services --cluster"), /not read-only/],
  ["a bare aws call outside the wrapper", (t) => mutate(t, "aws --version", "aws ecs update-express-gateway-service --service-arn x"), /stray invocation of the aws binary/],
  ["a bare aws call hidden behind sudo (no command-position heuristic)", (t) => mutate(t, "aws --version", "sudo aws ecs update-express-gateway-service --service-arn x"), /stray invocation of the aws binary/],
  ["a second variable-driven invocation dressed as a display string", (t) => mutate(t, 'code "\\$ aws $*', 'code "\\$ aws $*" "$(aws $* /dev/null)"'), /stray invocation of the aws binary|'aws \$\*' occurs 2/],
  ["a second secret", (t) => mutate(t, "aws-region: ${{ env.AWS_REGION }}", "aws-region: ${{ secrets.AWS_REGION_SECRET }}"), /names secret/],
  ["the whole secrets context serialized", (t) => mutate(t, "role-to-assume: ${{ secrets.AWS_ECS_DEPLOY_ROLE_ARN }}", "role-to-assume: ${{ toJSON(secrets) }}"), /whole secrets context/],
  ["contents widened to write", (t) => mutate(t, "  contents: read", "  contents: write"), /permissions are .*contents.*write|expected exactly/],
  ["a pull_request trigger re-added", (t) => mutate(t, '        default: "2026-12-31T04:14:00Z"\n', '        default: "2026-12-31T04:14:00Z"\n  pull_request:\n    paths:\n      - ".github/workflows/ecs-rollback-diagnostic.yml"\n'), /trigger set is/],
  ["the runtime allow-list removed", (t) => mutate(t, "help|describe-*|list-*|get-*|search-*) ;;", "*) ;;"), /runtime allow-list/],
  ["the harvested loop without its list guard", (t) => mutate(t, 'list-*) aws_api "4a.', '*) aws_api "4a.'), /literal 'case "\$c" in list-\*\)' guard/],
  ["an invalid alarm state filter", (t) => mutate(t, "describe-alarms --max-records 100 --region", "describe-alarms --max-records 100 --state-value ANY --region"), /--state-value/],
  ["a shell trace", (t) => mutate(t, "aws --version", "aws --version\n          printenv"), /shell trace/],
  ["the window default drifted", (t) => mutate(t, 'default: "2026-12-31T04:01:00Z"', 'default: "2026-12-30T04:01:00Z"'), /inputs\.since default/],
  ["the all-refused rule removed", (t) => mutate(t, 'if [ "$reads" -gt 0 ] && [ "$refused" -eq "$reads" ]; then', "if false; then"), /fail only when every counted read was refused/],
];

describe("ecs-rollback-diagnostic workflow contract", () => {
  it("is a checked-in workflow that parses under the shared linter", () => {
    const res = lintWorkflow(loadWorkflow(), "ecs-rollback-diagnostic.yml");
    expect(res.errors).toEqual([]);
    expect(res.ok).toBe(true);
  });

  it("satisfies the whole contract against the real file", () => {
    expect(collectProblems(loadWorkflow(), readFileSync(DEPLOY_PATH, "utf8"))).toEqual([]);
  });

  it("only ever invokes read-only aws subcommands (describe-/list-/get-/search- plus help)", () => {
    const text = stripComments(loadWorkflow());
    // Positive control for the absence check: the pinned occurrences do exist.
    for (const o of AWS_OCCURRENCES) expect(text).toContain(o.needle);
    expect(strayAws(text)).toEqual([]);
    const subs = [...text.matchAll(/\b(aws_api|aws_doc)\s+"[^"\n]*"\s+(\S+)\s+([a-z0-9]+)\s+(\S+)/g)].map((m) => m[4]);
    expect(subs.length).toBeGreaterThanOrEqual(9);
    for (const sub of subs) expect(sub === "help" || sub === '"$c"' || READ_ONLY_RE.test(sub)).toBe(true);
  });

  it("refuses each deliberate defect of the real workflow (the gate bites)", () => {
    const text = loadWorkflow();
    const deployText = readFileSync(DEPLOY_PATH, "utf8");
    for (const [label, mutateFn, expected] of MUTANTS) {
      const mutant = mutateFn(text);
      expect(mutant, `mutant '${label}' did not change the workflow`).not.toBe(text);
      const problems = collectProblems(mutant, deployText);
      expect(problems.some((p) => expected.test(p)), `mutant '${label}' was accepted: ${JSON.stringify(problems)}`).toBe(true);
    }
  });
});
