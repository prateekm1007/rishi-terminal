#!/usr/bin/env bash
# scripts/ci/dockerMethodologySmoke.sh — Docker Space / ECS methodology smoke.
#
# The production runner copies .next, public, and next.config.ts.
# /methodology and /methodology/[framework] re-read docs/methodology/*.md
# at runtime. A fresh container can still answer HTTP 200 from the Next
# route-cache baked at build time; a cache miss then fails with
# ENOENT: scandir '/app/docs/methodology'.
#
# This smoke runs INSIDE the named container (default: space) and asserts:
#   1. /app/docs/methodology is readable and holds 21 public docs
#   2. the Next route-cache is cleared so the probes exercise runtime reads
#   3. GET /methodology returns HTTP 200
#   4. GET every one of the 21 /methodology/[framework] routes returns 200
#   5. the index HTML links /methodology/buffett (positive control)
#   6. the index HTML does not link /methodology/README
#
# Usage:
#   bash scripts/ci/dockerMethodologySmoke.sh [container-name]
#
# Exit codes: 0 = PASS, 1 = FAIL.

set -euo pipefail

CONTAINER="${1:-space}"

echo "=== dockerMethodologySmoke: container=${CONTAINER} ==="

echo "--- inside container: readdir /app/docs/methodology"
docker exec "$CONTAINER" node -e '
const fs = require("fs");
const dir = "/app/docs/methodology";
let files;
try {
  files = fs.readdirSync(dir).sort();
} catch (err) {
  console.error("FAIL: cannot scandir " + dir + ": " + err);
  process.exit(1);
}
console.log(files.join("\n"));
const docs = files.filter((f) => f.endsWith(".md") && f !== "README.md");
if (docs.length !== 21) {
  console.error("FAIL: expected 21 methodology docs, found " + docs.length);
  process.exit(1);
}
if (!files.includes("README.md")) {
  console.error("FAIL: README.md missing from docs/methodology (fixture for the not-linked check)");
  process.exit(1);
}
console.log("docs count: " + docs.length + " (+ README.md present, not a public route)");
'

echo "--- inside container: clear Next route-cache so probes read docs at runtime"
docker exec "$CONTAINER" node -e '
const fs = require("fs");
const path = require("path");
const root = "/app/.next/server/route-cache";
function rm(d) {
  if (!fs.existsSync(d)) return;
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) rm(p);
    else fs.unlinkSync(p);
  }
}
rm(root);
console.log("cleared " + root);
'

echo "--- restart container to drop the in-memory prerender cache"
docker restart "$CONTAINER" >/dev/null
# Caller maps 7860; wait until the server accepts connections again.
for i in $(seq 1 60); do
  if docker exec "$CONTAINER" node -e 'fetch("http://127.0.0.1:7860/").then(()=>process.exit(0)).catch(()=>process.exit(1))'; then
    echo "container ready after restart (try $i)"
    break
  fi
  if [ "$i" -eq 60 ]; then
    echo "FAIL: container did not become ready after route-cache clear"
    exit 1
  fi
  sleep 1
done

echo "--- inside container: HTTP probes on 127.0.0.1:7860"
docker exec "$CONTAINER" node -e '
const FRAMEWORKS = [
  "basant",
  "buffett",
  "damani",
  "dispersion",
  "graham",
  "greenblatt",
  "howard-marks",
  "jhunjhunwala",
  "john-templeton",
  "kacholia",
  "kedia",
  "lynch",
  "munger",
  "nemish",
  "pabrai",
  "philip-fisher",
  "porinju",
  "raamdeo",
  "seth-klarman",
  "soros",
  "walter-schloss",
];

if (FRAMEWORKS.length !== 21) {
  console.error("FAIL: FRAMEWORKS list length is " + FRAMEWORKS.length + ", expected 21");
  process.exit(1);
}

async function get(path) {
  const res = await fetch("http://127.0.0.1:7860" + path);
  const body = await res.text();
  return { status: res.status, body };
}

(async () => {
  let failed = false;

  const index = await get("/methodology");
  console.log("GET /methodology -> " + index.status);
  if (index.status !== 200) {
    console.error("FAIL: /methodology returned " + index.status + ", expected 200");
    failed = true;
  } else {
    if (!index.body.includes("/methodology/buffett")) {
      console.error("FAIL: positive control — /methodology HTML does not link /methodology/buffett");
      failed = true;
    } else {
      console.log("positive control: /methodology HTML links /methodology/buffett");
    }
    if (index.body.includes("/methodology/README") || index.body.includes("/methodology/readme")) {
      console.error("FAIL: /methodology HTML links /methodology/README");
      failed = true;
    } else {
      console.log("/methodology/README is not linked");
    }
    for (const slug of FRAMEWORKS) {
      if (!index.body.includes("/methodology/" + slug)) {
        console.error("FAIL: /methodology HTML does not link /methodology/" + slug);
        failed = true;
      }
    }
  }

  let ok = 0;
  for (const slug of FRAMEWORKS) {
    const route = "/methodology/" + slug;
    try {
      const page = await get(route);
      console.log("GET " + route + " -> " + page.status);
      if (page.status !== 200) {
        console.error("FAIL: " + route + " returned " + page.status + ", expected 200");
        failed = true;
      } else {
        ok += 1;
      }
    } catch (err) {
      console.error("FAIL: " + route + " probe error: " + err);
      failed = true;
    }
  }
  console.log("framework routes HTTP 200: " + ok + "/21");

  if (failed) process.exit(1);
  console.log("dockerMethodologySmoke: PASS (/methodology + 21/21 framework routes HTTP 200; README not linked)");
})().catch((err) => {
  console.error("FAIL: smoke probe crashed: " + err);
  process.exit(1);
});
'
