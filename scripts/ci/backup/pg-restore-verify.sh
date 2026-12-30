#!/usr/bin/env bash
# scripts/ci/backup/pg-restore-verify.sh — open an encrypted backup,
# restore it into a target database and verify that what came back is what
# was recorded. The body of .github/workflows/db-restore-drill.yml.
#
# In order, each step refusing on its own failure (drill-report.json is
# written on every exit path with the verdicts reached so far):
#   1. encrypted file: SHA-256 and size must equal the manifest (exit 4)
#   2. decrypt with the identity — a wrong identity fails here (exit 5)
#   3. plaintext archive: SHA-256 must equal the manifest (exit 6)
#   4. target server major; optional schema application (exit 9); restore
#      with pg_restore --data-only --disable-triggers from the client image
#      of the archive's major (exit 7)
#   5. count the restored tables; verifyManifest.mjs compares them with the
#      manifest, tolerance 0 (exit 8)
# exit 0 only when every verdict is true; shell tracing is never on (C23).
#
# --disable-triggers emits ALTER TABLE ... DISABLE TRIGGER ALL, which needs
# a superuser (or -S <superuser>) on the target — the drill's service role
# `postgres` is one. A restore into production is an owner-run event with
# its own runbook (docs/DR.md), not this script's concern.
#
# Variables
#   DRILL_TARGET_URL    required — target database URL (the drill's: an
#                       isolated postgres service, never production)
#   BACKUP_AGE_IDENTITY required — the age X25519 secret key (secret)
#   MANIFEST            required — path to backup-manifest.json
#   ENCRYPTED           required — path to the .dump.age the manifest names
#   DRILL_APPLY_SCHEMA  optional — "1": apply scripts/ci/pg_harness.sql and
#                       lib/db/migrations/*.sql in sorted order to the
#                       target first (the fresh-environment path)
#   DRILL_EXPECTED_MAJOR optional — refuse when the target's major differs
#   DRILL_REPORT       optional — default ./drill-report.json
#   REPO_ROOT          optional — default: three levels above this script
#   PG_IMAGE_PREFIX, PG_TOOL_DIR — see common.sh
#
# drill-report.json: { restored_at_utc, manifest_created_at_utc,
#   data_age_hours, durations_ms: { decrypt, restore, verify, schema_apply,
#   total }, counts_ok, dump_sha256_ok, encrypted_sha256_ok, server_major,
#   rows_restored, pg_restore_version }  (schema_apply and rows_restored
#   are extra to the contract; null when not reached).
#
# Exit codes: 0 = every check true; 1 = other failure; 2 = refused input;
#   4 encrypted checksum mismatch; 5 decrypt failed; 6 dump checksum
#   mismatch; 7 restore failed; 8 counts mismatch; 9 schema failed.

set -euo pipefail
umask 077
export LC_ALL=C PGCONNECT_TIMEOUT=30
TOOL="pg-restore-verify"

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source-path=SCRIPTDIR
# shellcheck source=common.sh
. "$here/common.sh"
# scripts/ci/backup/ is three levels below the repository root.
repo_root="${REPO_ROOT:-$(cd "$here/../../.." && pwd)}"

require_cmd "$TOOL" psql sha256sum jq node age awk date tr shred
if [ -z "${PG_TOOL_DIR:-}" ]; then require_cmd "$TOOL" docker; fi
require_var "$TOOL" DRILL_TARGET_URL
require_var "$TOOL" BACKUP_AGE_IDENTITY
require_var "$TOOL" MANIFEST
require_var "$TOOL" ENCRYPTED
[ -r "$MANIFEST" ] || refuse "$TOOL" "MANIFEST is not a readable file: $MANIFEST"
[ -r "$ENCRYPTED" ] || refuse "$TOOL" "ENCRYPTED is not a readable file: $ENCRYPTED"

work_root="${RUNNER_TEMP:-$(mktemp -d)}"
work="$(mktemp -d "$work_root/pg-restore.XXXXXX")"
err="$work/err.txt"
identity="$work/identity.txt"
plain="$work/restored.dump"
# Whatever happens from here on, neither the identity nor the plaintext
# archive survives this process.
# Invoked by the EXIT trap below (shellcheck cannot see trap use).
# shellcheck disable=SC2329
cleanup() {
  local ec=$?
  shred -u -- "$identity" "$plain" 2>/dev/null || rm -f -- "$identity" "$plain" 2>/dev/null || true
  rm -f -- "$err" 2>/dev/null || true
  rm -rf -- "$work" 2>/dev/null || true
  exit "$ec"
}
trap cleanup EXIT

# The secret key: the whole age-keygen file or its bare key line, with or
# without CRLF. At least one line must BE an X25519 secret key.
identity_text="$(tr -d '\r' <<<"$BACKUP_AGE_IDENTITY")"
if ! printf '%s\n' "$identity_text" | grep -Eq '^AGE-SECRET-KEY-1[0-9A-Z]{58}$'; then
  refuse "$TOOL" "BACKUP_AGE_IDENTITY carries no age X25519 secret key line (expected AGE-SECRET-KEY-1…)"
fi
printf '%s\n' "$identity_text" >"$identity"
chmod 600 "$identity"

# ── manifest: schema, required fields, internal consistency ──────
schema_version="$(jq -r '.schema_version // empty' "$MANIFEST" 2>/dev/null)" ||
  refuse "$TOOL" "MANIFEST is not JSON: $MANIFEST"
[ "$schema_version" = "1" ] ||
  refuse "$TOOL" "MANIFEST schema_version is '${schema_version:-none}' — this script verifies schema_version 1 only"
for f in created_at_utc server_version_num tables row_counts dump_sha256 encrypted_sha256; do
  jq -e --arg f "$f" 'has($f)' "$MANIFEST" >/dev/null || refuse "$TOOL" "MANIFEST lacks the field $f"
done
created_at="$(jq -r '.created_at_utc' "$MANIFEST")"
[[ "$created_at" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$ ]] ||
  refuse "$TOOL" "MANIFEST created_at_utc is not an ISO-8601 UTC timestamp"
enc_sha_manifest="$(jq -r '.encrypted_sha256' "$MANIFEST" | tr '[:upper:]' '[:lower:]')"
dump_sha_manifest="$(jq -r '.dump_sha256' "$MANIFEST" | tr '[:upper:]' '[:lower:]')"
[[ "$enc_sha_manifest" =~ ^[0-9a-f]{64}$ && "$dump_sha_manifest" =~ ^[0-9a-f]{64}$ ]] ||
  refuse "$TOOL" "MANIFEST checksums are not 64 hex digits"
mapfile -t tables < <(jq -r '.tables[]' "$MANIFEST")
[ "${#tables[@]}" -gt 0 ] || refuse "$TOOL" "MANIFEST lists no tables"
for t in "${tables[@]}"; do split_table "$t"; done
mapfile -t count_keys < <(jq -r '.row_counts | keys[]' "$MANIFEST")
if [ "$(printf '%s\n' "${tables[@]}" | sort)" != "$(printf '%s\n' "${count_keys[@]}" | sort)" ]; then
  refuse "$TOOL" "MANIFEST tables and row_counts keys differ — the manifest is internally inconsistent"
fi
mapfile -t count_lines < <(jq -r '.row_counts | to_entries[] | "\(.value)"' "$MANIFEST")
for v in "${count_lines[@]}"; do
  [[ "$v" =~ ^[0-9]+$ ]] || refuse "$TOOL" "MANIFEST row_counts carry a non-integer"
done
server_version_num="$(jq -r '.server_version_num' "$MANIFEST")"
[[ "$server_version_num" =~ ^[0-9]{5,6}$ ]] || refuse "$TOOL" "MANIFEST server_version_num is not numeric"
manifest_major=$((10#$server_version_num / 10000))

# ── state the report records ──────────────────────────────────────
report="${DRILL_REPORT:-./drill-report.json}"
enc_ok=false
dump_ok=false
counts_ok=false
d_decrypt_ms=null
d_restore_ms=null
d_verify_ms=null
d_schema_ms=null
rows_restored=null
target_major=null
pg_restore_version=null
t_total0="$(now_ms)"

write_report() {
  local restored_at d_total
  restored_at="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  if [ "$t_total0" = null ]; then d_total=null; else d_total=$(( $(now_ms) - t_total0 )); fi
  jq -n \
    --arg restored_at_utc "$restored_at" \
    --arg manifest_created_at_utc "$created_at" \
    --argjson data_age_hours "$(jq -n --arg c "$created_at" \
      '([(now - ($c | fromdateiso8601)) / 3600 * 1000 | round / 1000, 0] | max)')" \
    --argjson decrypt "$d_decrypt_ms" --argjson restore "$d_restore_ms" \
    --argjson verify "$d_verify_ms" --argjson schema_apply "$d_schema_ms" \
    --argjson total "$d_total" \
    --argjson counts_ok "$counts_ok" --argjson dump_sha256_ok "$dump_ok" \
    --argjson encrypted_sha256_ok "$enc_ok" --argjson server_major "${target_major:-null}" \
    --argjson rows_restored "$rows_restored" \
    --arg pg_restore_version "$pg_restore_version" \
    '{restored_at_utc: $restored_at_utc, manifest_created_at_utc: $manifest_created_at_utc,
      data_age_hours: $data_age_hours,
      durations_ms: {decrypt: $decrypt, restore: $restore, verify: $verify,
                     schema_apply: $schema_apply, total: $total},
      counts_ok: $counts_ok, dump_sha256_ok: $dump_sha256_ok,
      encrypted_sha256_ok: $encrypted_sha256_ok, server_major: $server_major,
      rows_restored: $rows_restored, pg_restore_version: $pg_restore_version}' >"$report"
  DATA_AGE="$(jq -r '.data_age_hours' "$report")"
  D_TOTAL="$d_total"
}

# finish CODE MSG — write the report, print MSG, exit with CODE.
finish() {
  local code="$1"
  shift
  # A report that cannot be written must not mask the verdict's exit code.
  write_report || printf '%s: could not write the report to %s\n' "$TOOL" "$report" >&2
  printf '%s: %s\n' "$TOOL" "$*" >&2
  exit "$code"
}

# ── 1. encrypted file integrity ─────────────────────────────────
enc_sha="$(sha256sum -- "$ENCRYPTED" | awk '{print $1}')"
enc_bytes="$(stat -c %s -- "$ENCRYPTED")"
manifest_enc_bytes="$(jq -r '.encrypted_bytes // empty' "$MANIFEST")"
if [ "$enc_sha" != "$enc_sha_manifest" ] || { [ -n "$manifest_enc_bytes" ] && [ "$enc_bytes" != "$manifest_enc_bytes" ]; }; then
  finish 4 "FAIL — encrypted file does not match the manifest (sha256 $enc_sha, $enc_bytes bytes); refusing to decrypt (exit 4)"
fi
enc_ok=true
printf '%s: encrypted file matches the manifest (%s bytes)\n' "$TOOL" "$enc_bytes"

# ── 2. decrypt ────────────────────────────────────────────────────
t0="$(now_ms)"
if ! age -d -i "$identity" -o "$plain" -- "$ENCRYPTED" 2>"$err"; then
  tail -n 3 "$err" >&2
  rm -f -- "$plain"
  d_decrypt_ms=$(( $(now_ms) - t0 ))
  finish 5 "FAIL — decryption failed (wrong identity or unreadable file); nothing restored (exit 5)"
fi
d_decrypt_ms=$(( $(now_ms) - t0 ))

# ── 3. plaintext archive integrity ───────────────────────────────
dump_sha="$(sha256sum -- "$plain" | awk '{print $1}')"
if [ "$dump_sha" != "$dump_sha_manifest" ]; then
  finish 6 "FAIL — decrypted archive does not match the manifest (sha256 $dump_sha); nothing restored (exit 6)"
fi
if [ "$(head -c 5 -- "$plain")" != "PGDMP" ]; then
  finish 6 "FAIL — decrypted data is not a custom-format archive (no PGDMP header); nothing restored (exit 6)"
fi
dump_ok=true
printf '%s: decrypted archive matches the manifest (%s bytes)\n' "$TOOL" "$(stat -c %s -- "$plain")"

# ── 4. target, schema, restore ────────────────────────────────────
export PGURL="$DRILL_TARGET_URL"
ver_line="$(server_major "$PGURL" "$err")" || exit 1
read -r target_major target_version <<<"$ver_line"
if [ -n "${DRILL_EXPECTED_MAJOR:-}" ] && [ "$DRILL_EXPECTED_MAJOR" != "$target_major" ]; then
  finish 2 "REFUSED — target major is $target_major but DRILL_EXPECTED_MAJOR is $DRILL_EXPECTED_MAJOR (exit 2)"
fi
if [ -z "${PG_TOOL_DIR:-}" ]; then export IMAGE_REF; IMAGE_REF="$(image_for "$manifest_major" "$err")"; fi
pg_restore_version="$(tool_version pg_restore "$manifest_major" "$err")"
printf '%s: target server_version_num %s; %s\n' "$TOOL" "$target_version" "$pg_restore_version"

if [ "${DRILL_APPLY_SCHEMA:-0}" = "1" ]; then
  t0="$(now_ms)"
  harness="$repo_root/scripts/ci/pg_harness.sql"
  if ! psql_file "$PGURL" "$harness" "$err"; then
    d_schema_ms=$(( $(now_ms) - t0 ))
    finish 9 "FAIL — pg_harness.sql did not apply to the target (exit 9)"
  fi
  for f in $(printf '%s\n' "$repo_root"/lib/db/migrations/*.sql | sort); do
    printf '── applying %s\n' "$(basename "$f")"
    if ! psql_file "$PGURL" "$f" "$err"; then
      d_schema_ms=$(( $(now_ms) - t0 ))
      finish 9 "FAIL — migration %s did not apply to the target (exit 9)" "$(basename "$f")"
    fi
  done
  d_schema_ms=$(( $(now_ms) - t0 ))
else
  missing="$(psql_scalar "$PGURL" "$(missing_tables_sql "${tables[@]}")" "$err")" ||
    fail "$TOOL" "cannot list relations in the target"
  [ "$missing" = "[]" ] ||
    refuse "$TOOL" "DRILL_APPLY_SCHEMA is unset and the target lacks table(s) $missing"
fi

printf '%s: restoring %s table(s) (data only, triggers disabled)\n' "$TOOL" "${#tables[@]}"
t0="$(now_ms)"
if ! run_pg_tool pg_restore "$manifest_major" "exec pg_restore --data-only --disable-triggers --no-owner --no-privileges --exit-on-error --dbname=\"\$PGURL\"" \
  <"$plain" 2>"$err"; then
  masked "$PGURL" "$err" >&2
  d_restore_ms=$(( $(now_ms) - t0 ))
  finish 7 "FAIL — pg_restore reported an error (exit 7)"
fi
d_restore_ms=$(( $(now_ms) - t0 ))

# ── 5. count and verify ───────────────────────────────────────────
t0="$(now_ms)"
counts="$(psql_scalar "$PGURL" "$(counts_sql "${tables[@]}")" "$err")" ||
  fail "$TOOL" "cannot count the restored tables"
printf '%s' "$counts" >"$work/counts.json"
verify_status=0
node "$here/verifyManifest.mjs" "$MANIFEST" "$work/counts.json" \
  --dump-sha256 "$dump_sha" --encrypted-sha256 "$enc_sha" || verify_status=$?
d_verify_ms=$(( $(now_ms) - t0 ))
rows_restored="$(jq '[.[]] | add // 0' "$work/counts.json")"
if [ "$verify_status" = 0 ]; then counts_ok=true; fi

write_report
printf '%s: decrypt %s ms · schema_apply %s ms · restore %s ms · verify %s ms · total %s ms\n' \
  "$TOOL" "$d_decrypt_ms" "$d_schema_ms" "$d_restore_ms" "$d_verify_ms" "$D_TOTAL"
printf '%s: %s table(s), %s row(s); data age %s h (manifest created %s)\n' \
  "$TOOL" "${#tables[@]}" "$rows_restored" "$DATA_AGE" "$created_at"
printf '%s: report written to %s\n' "$TOOL" "$report"
if [ "$counts_ok" = true ] && [ "$dump_ok" = true ] && [ "$enc_ok" = true ]; then
  printf '%s: PASS — encrypted checksum, dump checksum and every row count verified\n' "$TOOL"
  exit 0
fi
printf '%s: FAIL — restored counts do not match the manifest (tolerance 0, exit 8)\n' "$TOOL" >&2
exit 8
