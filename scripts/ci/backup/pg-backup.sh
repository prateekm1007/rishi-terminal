#!/usr/bin/env bash
# scripts/ci/backup/pg-backup.sh — encrypted export of the irreplaceable
# tables. The body of .github/workflows/db-backup.yml (every 6 h).
#
# What leaves this script: <out>/rishi-irreplaceable-<ts>.dump.age (one
# pg_dump custom-format archive of the listed tables, encrypted to the
# X25519 recipient) and <out>/backup-manifest.json (schema_version 1).
# The plaintext archive is shredded before exit 0 is possible. The
# manifest carries no host, user or URL.
#
# Why counts are counted twice: pg_dump reads ONE snapshot. Row counts are
# taken immediately before and immediately after the dump; if any table's
# count moved, the snapshot may have caught a half-finished batch, so the
# whole dump is redone — up to BACKUP_MAX_ATTEMPTS (3). A dump that never
# brackets fails (exit 3): the manifest's counts are thereby the dump's
# contents, which is what the restore drill verifies against.
#
# Connection: Supabase session pooler on port 5432 (NOT the transaction
# pooler on 6543 — pg_dump's session semantics need a session).
#
# Variables
#   PROD_DB_BACKUP_URL   required — session-pooler URL (secret)
#   BACKUP_AGE_RECIPIENT  required — age1… public key (secret)
#   BACKUP_EXTRA_TABLES  optional — comma-separated extra tables, e.g.
#                        auth.users. NOT in the default list on purpose:
#                        auth.users holds e-mails and password hashes and
#                        this repository is public — Actions artifacts are
#                        downloadable by anyone with read access; encryption
#                        is the only control over what they contain.
#   BACKUP_OUT_DIR       optional — default ./backup-out; must be empty
#   BACKUP_MAX_ATTEMPTS  optional — default 3
#   PG_IMAGE_PREFIX      optional — registry of the postgres:<major> image
#                        (default Docker Hub; mirror.gcr.io/library/ also works)
#   BACKUP_SOURCE_LABEL  optional — manifest `source` label (default
#                        "supabase session pooler"; a label, never a host/URL)
#   PG_TOOL_DIR          optional — local runs only (see common.sh)
#
# Exit codes: 0 = encrypted file + manifest written, plaintext gone;
#   1 = operational failure; 2 = refused (missing input, unknown table,
#   RLS would filter the export, no client image); 3 = never stable.
# Shell tracing is never enabled (C23).

set -euo pipefail
umask 077
export LC_ALL=C PGCONNECT_TIMEOUT=30
TOOL="pg-backup"

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source-path=SCRIPTDIR
# shellcheck source=common.sh
. "$here/common.sh"

# The irreplaceable tables (public schema). Append-only verdict ledgers
# (C22), the alerts family, users and their visit cursors. Quotes, caches
# and seed reference data are re-derivable and are not dumped.
DEFAULT_TABLES=(
  verdicts_produced
  verdicts_refused
  verdicts_meta
  verdict_outcomes
  alerts
  alerts_triggers
  alerts_events
  alerts_rate_limit
  alerts_preferences
  alert_runs
  users
  user_visit_state
)

require_cmd "$TOOL" psql sha256sum jq age awk date shred stat
if [ -z "${PG_TOOL_DIR:-}" ]; then require_cmd "$TOOL" docker; fi
require_var "$TOOL" PROD_DB_BACKUP_URL
require_var "$TOOL" BACKUP_AGE_RECIPIENT
# What the manifest records as its source — a label, never a host or URL.
# The default names the production path; the self-test job overrides it so
# a fixture manifest does not claim to be a Supabase export.
source_label="${BACKUP_SOURCE_LABEL:-supabase session pooler}"
recipient="$BACKUP_AGE_RECIPIENT"
[[ "$recipient" =~ ^age1[a-z0-9]{58}$ ]] ||
  refuse "$TOOL" "BACKUP_AGE_RECIPIENT is not an age X25519 public key (expected 'age1' + 58 lowercase alphanumerics)"

# Table list: defaults + validated, de-duplicated extras.
tables=("${DEFAULT_TABLES[@]}")
if [ -n "${BACKUP_EXTRA_TABLES:-}" ]; then
  IFS=', ' read -r -a extras <<<"$BACKUP_EXTRA_TABLES"
  for e in "${extras[@]}"; do
    [ -n "$e" ] || continue
    split_table "$e"
    key="$TBL_KEY"
    seen=0
    for t in "${tables[@]}"; do [ "$t" = "$key" ] && seen=1; done
    if [ "$seen" = 0 ]; then tables+=("$key"); fi
  done
  printf '%s: extra table(s) requested by BACKUP_EXTRA_TABLES: %s\n' "$TOOL" "${extras[*]}"
fi

out_dir="${BACKUP_OUT_DIR:-./backup-out}"
mkdir -p -- "$out_dir"
if compgen -G "$out_dir/*.age" >/dev/null || [ -e "$out_dir/backup-manifest.json" ]; then
  refuse "$TOOL" "$out_dir already holds a backup — use an empty BACKUP_OUT_DIR (a stale manifest must never travel with a new file)"
fi

work_root="${RUNNER_TEMP:-$(mktemp -d)}"
work="$(mktemp -d "$work_root/pg-backup.XXXXXX")"
err="$work/err.txt"
# Whatever happens from here on, no plaintext archive survives this process.
# Invoked by the EXIT trap below (shellcheck cannot see trap use).
# shellcheck disable=SC2329
cleanup() {
  local ec=$?
  rm -f -- "$work"/*.dump "$err" 2>/dev/null || true
  rm -rf -- "$work" 2>/dev/null || true
  exit "$ec"
}
trap cleanup EXIT

export PGURL="$PROD_DB_BACKUP_URL"
# Outside a command substitution: server_major exits on failure and that
# exit must end the script, not a subshell.
ver_line="$(server_major "$PGURL" "$err")" || exit 1
read -r major server_version_num <<<"$ver_line"
printf '%s: server_version_num %s (major %s)\n' "$TOOL" "$server_version_num" "$major"

missing="$(psql_scalar "$PGURL" "$(missing_tables_sql "${tables[@]}")" "$err")" ||
  fail "$TOOL" "cannot list relations in the source database"
[ "$missing" = "[]" ] ||
  refuse "$TOOL" "table(s) not found in the source: $missing — fix BACKUP_EXTRA_TABLES or apply the migration"

filtered="$(psql_scalar "$PGURL" "$(rls_filtered_sql "${tables[@]}")" "$err")" ||
  fail "$TOOL" "cannot read the role's row-security posture"
[ "$filtered" = "[]" ] ||
  refuse "$TOOL" "row-level security would hide rows of $filtered from the connecting role — the export would be silently incomplete; connect as a role with BYPASSRLS or as the table owner"

if [ -z "${PG_TOOL_DIR:-}" ]; then export IMAGE_REF; IMAGE_REF="$(image_for "$major" "$err")"; fi
pg_dump_version="$(tool_version pg_dump "$major" "$err")"
printf '%s: %s\n' "$TOOL" "$pg_dump_version"

table_args=""
for t in "${tables[@]}"; do split_table "$t"; table_args+=" -t ${TBL_SCHEMA}.${TBL_NAME}"; done
max_attempts="${BACKUP_MAX_ATTEMPTS:-3}"
[[ "$max_attempts" =~ ^[1-9][0-9]?$ ]] || refuse "$TOOL" "BACKUP_MAX_ATTEMPTS must be a small positive integer"
dump="$work/rishi-irreplaceable.dump"
counts=""
stable=0
for ((attempt = 1; attempt <= max_attempts; attempt++)); do
  before="$(psql_scalar "$PGURL" "$(counts_sql "${tables[@]}")" "$err")" ||
    fail "$TOOL" "cannot count rows before the dump"
  rm -f -- "$dump"
  # pg_dump writes the archive to stdout (no --file: `-f -` is NOT stdout
  # — it writes a file literally named "-", measured 2026-12-31, which in
  # docker mode would vanish with the container and leave a 0-byte "backup").
  if ! run_pg_tool pg_dump "$major" "exec pg_dump --format=custom --no-owner --no-privileges${table_args} --dbname=\"\$PGURL\"" \
    </dev/null >"$dump" 2>"$err"; then
    masked "$PGURL" "$err" >&2
    rm -f -- "$dump"
    if [ "$attempt" -lt "$max_attempts" ]; then
      printf '%s: pg_dump failed on attempt %s/%s — retrying\n' "$TOOL" "$attempt" "$max_attempts" >&2
      continue
    fi
    fail "$TOOL" "pg_dump failed on $max_attempts of $max_attempts attempts"
  fi
  after="$(psql_scalar "$PGURL" "$(counts_sql "${tables[@]}")" "$err")" ||
    fail "$TOOL" "cannot count rows after the dump"
  # The archive must be a custom-format archive, not an empty stream: check
  # the magic bytes pg_dump writes first ("PGDMP").
  if [ "$(stat -c %s -- "$dump")" -lt 5 ] || [ "$(head -c 5 -- "$dump")" != "PGDMP" ]; then
    fail "$TOOL" "pg_dump exited 0 but wrote no custom-format archive (got $(stat -c %s -- "$dump") bytes) — nothing is backed up"
  fi
  if [ "$(jq -n --argjson a "$before" --argjson b "$after" '$a == $b')" = "true" ]; then
    stable=1
    counts="$after"
    break
  fi
  moved="$(jq -rn --argjson a "$before" --argjson b "$after" \
    '[$a | to_entries[] | .key as $k | select($b[$k] != .value) | "\($k): \(.value) -> \($b[$k])"] | join(", ")')"
  printf '%s: attempt %s/%s — row counts moved during the dump (%s); discarding it and taking a fresh one\n' \
    "$TOOL" "$attempt" "$max_attempts" "$moved" >&2
  rm -f -- "$dump"
done
if [ "$stable" != 1 ]; then
  printf '%s: FAIL — row counts did not settle across %s attempts; no backup taken, no manifest written (exit 3)\n' "$TOOL" "$max_attempts" >&2
  exit 3
fi

# SHA-256 and size of the PLAINTEXT archive (the drill recomputes both
# after decryption), then the one encrypted file.
dump_sha="$(sha256sum -- "$dump" | awk '{print $1}')"
dump_bytes="$(stat -c %s -- "$dump")"
# One instant for both the manifest timestamp and the file name.
now_utc_s="$(date -u +%s)"
created_at_utc="$(date -u -d "@$now_utc_s" +%Y-%m-%dT%H:%M:%SZ)"
file_name="rishi-irreplaceable-$(date -u -d "@$now_utc_s" +%Y%m%dT%H%M%SZ).dump.age"
age -a -r "$recipient" -o "$out_dir/$file_name" -- "$dump" 2>"$err" ||
  { tail -n 3 "$err" >&2; fail "$TOOL" "age encryption failed — no encrypted file was kept"; }
[ -s "$out_dir/$file_name" ] || fail "$TOOL" "age wrote an empty file"
enc_sha="$(sha256sum -- "$out_dir/$file_name" | awk '{print $1}')"
enc_bytes="$(stat -c %s -- "$out_dir/$file_name")"

# Plaintext: overwritten then unlinked; exit 0 is impossible while it exists.
shred -u -- "$dump" 2>/dev/null || rm -f -- "$dump"
[ ! -e "$dump" ] || fail "$TOOL" "plaintext archive still exists after removal"

tables_json="$(printf '%s\n' "${tables[@]}" | jq -R . | jq -s .)"
jq -n \
  --argjson schema_version 1 \
  --arg created_at_utc "$created_at_utc" \
  --arg source "$source_label" \
  --argjson server_version_num "$server_version_num" \
  --arg pg_dump_version "$pg_dump_version" \
  --argjson tables "$tables_json" \
  --argjson row_counts "$counts" \
  --arg dump_sha256 "$dump_sha" \
  --argjson dump_bytes "$dump_bytes" \
  --arg encrypted_file "$file_name" \
  --arg encrypted_sha256 "$enc_sha" \
  --argjson encrypted_bytes "$enc_bytes" \
  --arg age_recipient_fingerprint "${recipient:0:16}" \
  '{schema_version: $schema_version, created_at_utc: $created_at_utc, source: $source,
    server_version_num: $server_version_num, pg_dump_version: $pg_dump_version,
    tables: $tables, row_counts: $row_counts,
    dump_sha256: $dump_sha256, dump_bytes: $dump_bytes,
    encrypted_file: $encrypted_file, encrypted_sha256: $encrypted_sha256, encrypted_bytes: $encrypted_bytes,
    age_recipient_fingerprint: $age_recipient_fingerprint}' \
  >"$out_dir/backup-manifest.json"

# Secret-free summary: names, counts and digests only.
printf '%s: OK — %s table(s), %s attempt(s), plaintext archive shredded\n' "$TOOL" "${#tables[@]}" "$attempt"
jq -r '.row_counts | to_entries[] | "  \(.key)  \(.value)"' "$out_dir/backup-manifest.json"
printf 'dump_sha256 (plaintext, deleted): %s\n' "$dump_sha"
printf 'dump_bytes: %s\n' "$dump_bytes"
printf 'encrypted_file: %s\n' "$file_name"
printf 'encrypted_sha256: %s\n' "$enc_sha"
printf 'encrypted_bytes: %s\n' "$enc_bytes"
printf 'age_recipient_fingerprint: %s\n' "${recipient:0:16}"
printf 'manifest: %s/backup-manifest.json\n' "$out_dir"
