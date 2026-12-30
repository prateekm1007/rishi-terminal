#!/usr/bin/env bash
# scripts/ci/backup/install-age.sh — install age v1.2.1 from the pinned
# release tarball and prove its SHA-256 before executing a single byte.
#
# age encrypts the database export (pg-backup.sh) and opens it again in
# the restore drill (pg-restore-verify.sh). The binary that handles those
# secrets is itself verified: a tarball whose digest differs from
# AGE_SHA256 is deleted and the script exits non-zero (Constitution C2 —
# fail closed; C1 — the digest was verified over HTTPS by the task reviewer
# on 2026-12-30 and re-downloaded and re-hashed in the implementation sandbox
# on 2026-12-31, both matching AGE_SHA256).
#
# Installs `age` and `age-keygen` into $RUNNER_TEMP/bin and prepends that
# directory to $GITHUB_PATH when it is defined (GitHub Actions). Without
# RUNNER_TEMP (a local run) a private mktemp directory is used and its
# path is printed, so the caller can add it to PATH.
#
# Shell tracing is never enabled here: no secret passes through this
# script today, and the directory's rule is that no shell trace is ever on.
#
# Usage:
#   bash scripts/ci/backup/install-age.sh
# Exit codes: 0 = installed and verified, 1 = download/digest/install failure.

set -euo pipefail
umask 022

AGE_VERSION="1.2.1"
AGE_SHA256="7df45a6cc87d4da11cc03a539a7470c15b1041ab2b396af088fe9990f7c79d50"
AGE_URL="https://github.com/FiloSottile/age/releases/download/v${AGE_VERSION}/age-v${AGE_VERSION}-linux-amd64.tar.gz"

fail() {
  printf 'install-age: FAIL — %s\n' "$*" >&2
  exit 1
}

command -v curl >/dev/null 2>&1 || fail "curl is required to download the release"
command -v sha256sum >/dev/null 2>&1 || fail "sha256sum is required to verify the release"

base="${RUNNER_TEMP:-}"
if [ -z "$base" ]; then
  base="$(mktemp -d)"
  printf 'install-age: RUNNER_TEMP is not set — using %s (add %s/bin to PATH)\n' "$base" "$base"
fi
work="$base/age-v${AGE_VERSION}"
mkdir -p "$work"
tarball="$work/age-v${AGE_VERSION}-linux-amd64.tar.gz"

printf 'install-age: downloading age v%s\n' "$AGE_VERSION"
curl --fail --silent --show-error --location --retry 3 --output "$tarball" "$AGE_URL" \
  || fail "download failed from the release URL"

# Digest check: `--check` exits non-zero on a mismatch and prints FAILED;
# `--warn` keeps it quiet only when the file is missing (which cannot be
# here — curl just wrote it under set -e). A mismatch deletes the tarball.
if ! printf '%s  %s\n' "$AGE_SHA256" "$tarball" | sha256sum --check --strict - >/dev/null; then
  rm -f -- "$tarball"
  fail "SHA-256 of the downloaded tarball differs from the pinned ${AGE_SHA256} — tarball deleted, nothing installed"
fi
printf 'install-age: SHA-256 verified (%s)\n' "$AGE_SHA256"

# Extract only the two members this repo needs; anything else in the
# archive stays out.
mkdir -p "$work/extract"
tar -xzf "$tarball" -C "$work/extract" age/age age/age-keygen \
  || fail "cannot extract age/age and age/age-keygen from the verified tarball"

bindir="$base/bin"
mkdir -p "$bindir"
install -m 0755 "$work/extract/age/age" "$bindir/age" || fail "cannot install age"
install -m 0755 "$work/extract/age/age-keygen" "$bindir/age-keygen" || fail "cannot install age-keygen"

# The installed binary says the version the tarball promised.
got="$("$bindir/age" --version)"
[ "$got" = "v${AGE_VERSION}" ] || fail "installed age reports '$got', expected v${AGE_VERSION}"

if [ -n "${GITHUB_PATH:-}" ]; then
  printf '%s\n' "$bindir" >>"$GITHUB_PATH"
fi
printf 'install-age: installed age v%s and age-keygen to %s\n' "$AGE_VERSION" "$bindir"
