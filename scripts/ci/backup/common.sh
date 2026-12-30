#!/usr/bin/env bash
# scripts/ci/backup/common.sh — helpers shared by pg-backup.sh and
# pg-restore-verify.sh. SOURCED, never executed. No secret is ever printed
# by anything in this file, and shell tracing is never turned on (C23).
#
# Table keys. A key is the name a manifest uses: the bare table name for
# the public schema ("alerts") and "schema.name" for anything else
# ("auth.users"). Keys are validated against ^[a-z_][a-z0-9_]*$ before
# they are spliced into SQL, and then quoted — an operator-supplied
# BACKUP_EXTRA_TABLES value can never become SQL.
#
# Version rule. pg_dump / pg_restore must match the SERVER's major version
# (a newer server makes an older pg_dump abort; an older one dumps with
# differences). The tool comes from the official postgres:<major> image
# through `docker run --rm --network host` (GitHub-hosted runners preinstall
# psql but not every client major). PG_TOOL_DIR names a directory holding a
# matching client for local end-to-end runs without docker; the workflows
# never set it. Whichever way the tool is obtained, its reported version is
# checked against the major it must match — a mismatch refuses.

# refuse TOOL MSG — a missing/invalid input: exit 2, never a value.
refuse() {
  local tool="$1"
  shift
  printf '%s: REFUSED — %s\n' "$tool" "$*" >&2
  exit 2
}

# fail TOOL MSG — an operational failure: exit 1.
fail() {
  local tool="$1"
  shift
  printf '%s: FAIL — %s\n' "$tool" "$*" >&2
  exit 1
}

# require_cmd TOOL cmd... — every command must be installed.
require_cmd() {
  local tool="$1"
  shift
  local c
  for c in "$@"; do
    command -v "$c" >/dev/null 2>&1 || refuse "$tool" "required command '$c' is not installed"
  done
}

# require_var TOOL NAME — the named variable must be non-empty. Only the
# NAME is printed, never the value.
require_var() {
  local tool="$1" name="$2"
  if [ -z "${!name:-}" ]; then
    refuse "$tool" "required variable $name is empty or unset — nothing was done and nothing was written"
  fi
}

# split_table KEY → TBL_SCHEMA, TBL_NAME (bare), TBL_KEY (manifest key),
# TBL_IDENT (quoted "schema"."name").
split_table() {
  local key="$1"
  local ident_re='^[a-z_][a-z0-9_]*$'
  if [[ "$key" == *.* ]]; then
    TBL_SCHEMA="${key%%.*}"
    TBL_NAME="${key#*.}"
    TBL_KEY="$key"
  else
    TBL_SCHEMA="public"
    TBL_NAME="$key"
    TBL_KEY="$key"
  fi
  [[ "$TBL_SCHEMA" =~ $ident_re && "$TBL_NAME" =~ $ident_re ]] ||
    refuse "${TOOL:?}" "table '$key' is not a plain lowercase identifier (expected 'table' or 'schema.table')"
  TBL_IDENT="\"$TBL_SCHEMA\".\"$TBL_NAME\""
}

# counts_sql KEY... → ONE statement returning ONE jsonb object
# {key: count(*)}. One statement = one snapshot: the counts are mutually
# consistent. Runs as the connecting role, so RLS would filter it — the
# backup refuses to run under a role that RLS filters (rls_filtered_sql).
counts_sql() {
  local pairs="" sep="" k
  for k in "$@"; do
    split_table "$k"
    pairs+="${sep}'${TBL_KEY}', (select count(*) from ${TBL_IDENT})"
    sep=", "
  done
  printf 'select jsonb_build_object(%s);' "$pairs"
}

# missing_tables_sql KEY... → one statement returning a jsonb array of the
# keys that do not resolve to a relation in the target.
missing_tables_sql() {
  local values="" sep="" k
  for k in "$@"; do
    split_table "$k"
    values+="${sep}('${TBL_SCHEMA}.${TBL_NAME}'::text)"
    sep=", "
  done
  printf "select coalesce(jsonb_agg(v.t order by v.t), '[]'::jsonb) from (values %s) v(t) where to_regclass(v.t) is null;" "$values"
}

# rls_filtered_sql KEY... → one statement returning a jsonb array of the
# keys whose rows RLS would hide from the connecting role. Row security
# applies unless the role is superuser, has BYPASSRLS, or owns the table
# without FORCE ROW LEVEL SECURITY. An export under a filtered role would
# be silently EMPTY for that table while every check still "passes" — this
# is what refuses that run (C2: fail closed; a count of 0 is a real value
# only when the table really is empty).
rls_filtered_sql() {
  local selects="" sep="" k
  for k in "$@"; do
    split_table "$k"
    selects+="${sep}select '${TBL_KEY}' as t where exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace, pg_roles r where c.oid = '${TBL_SCHEMA}.${TBL_NAME}'::regclass and r.rolname = current_user and not (r.rolsuper or r.rolbypassrls) and ((c.relrowsecurity and c.relowner <> r.oid) or c.relforcerowsecurity))"
    sep=" union "
  done
  printf "select coalesce(jsonb_agg(x.t order by x.t), '[]'::jsonb) from (%s) x;" "$selects"
}

# masked URL FILE — print FILE with the connection URL and its password
# replaced by placeholders. libpq repeats a connection string back in some
# of its own error messages (an unparsable URI); those messages are only
# ever shown after passing through here.
masked() {
  local url="$1" file="$2" pw=""
  if [[ "$url" == *://*:*@* ]]; then
    local userinfo="${url#*://}"
    userinfo="${userinfo%%@*}"
    pw="${userinfo##*:}"
  fi
  MASK_URL="$url" MASK_PW="$pw" awk '
    {
      line = $0
      s = ENVIRON["MASK_URL"]
      while ((i = index(line, s)) > 0)
        line = substr(line, 1, i - 1) "<connection-url>" substr(line, i + length(s))
      p = ENVIRON["MASK_PW"]
      if (length(p) >= 6)
        while ((i = index(line, p)) > 0)
          line = substr(line, 1, i - 1) "<password>" substr(line, i + length(p))
      print line
    }' "$file"
}

# psql_scalar URL SQL ERRFILE → the single value of SQL through the host
# psql, or a masked error on stderr and a non-zero status.
psql_scalar() {
  local url="$1" sql="$2" err="$3" out
  if ! out="$(psql -X -w -A -t -q -v ON_ERROR_STOP=1 -d "$url" -c "$sql" 2>"$err")"; then
    masked "$url" "$err" >&2
    return 1
  fi
  printf '%s' "$out"
}

# psql_file URL FILE ERRFILE — apply a SQL file with ON_ERROR_STOP, the
# ci.yml mechanism (`psql -v ON_ERROR_STOP=1 -f`).
psql_file() {
  local url="$1" file="$2" err="$3"
  if ! psql -X -w -q -v ON_ERROR_STOP=1 -d "$url" -f "$file" >/dev/null 2>"$err"; then
    masked "$url" "$err" >&2
    return 1
  fi
}

# pull_quiet REF ERRFILE → docker pull without the progress noise.
pull_quiet() {
  docker pull --quiet "$1" >/dev/null 2>"$2"
}

# image_for MAJOR ERRFILE → the postgres:<major> image reference to use.
# Primary registry is PG_IMAGE_PREFIX (default: Docker Hub via docker.io);
# the configured reference is used if already present or pullable, and the
# other registry is tried once when it is not (Docker Hub has rate-limited
# the runner pool before — see the service comment in .github/workflows/ci.yml).
# Both failing refuses (exit 2): no client, no dump.
image_for() {
  local major="$1" err="$2"
  local primary="${PG_IMAGE_PREFIX:-docker.io/library/}postgres:${major}"
  local fallback="mirror.gcr.io/library/postgres:${major}"
  [ "$primary" != "$fallback" ] || fallback="postgres:${major}"
  if docker image inspect "$primary" >/dev/null 2>&1; then
    printf '%s' "$primary"
    return 0
  fi
  if pull_quiet "$primary" "$err"; then
    printf '%s' "$primary"
    return 0
  fi
  printf '%s: image pull failed for %s — trying %s\n' "${TOOL:?}" "$primary" "$fallback" >&2
  if pull_quiet "$fallback" "$err"; then
    printf '%s' "$fallback"
    return 0
  fi
  printf '%s: cannot pull a postgres:%s client image (tried %s and %s)\n' "${TOOL:?}" "$major" "$primary" "$fallback" >&2
  tail -n 5 "$err" >&2 2>/dev/null || true
  exit 2
}

# run_pg_tool TOOL MAJOR SCRIPT — run a client tool of MAJOR. SCRIPT is
# `sh -c` source executed with $PGURL in the environment (never in argv);
# stdin/stdout flow through. docker mode uses --network host so that
# localhost targets work in the drill.
run_pg_tool() {
  local tool="$1" major="$2" script="$3"
  if [ -n "${PG_TOOL_DIR:-}" ]; then
    [ -x "$PG_TOOL_DIR/$tool" ] || refuse "${TOOL:?}" "PG_TOOL_DIR has no executable '$tool'"
    PGURL="$PGURL" PATH="$PG_TOOL_DIR:$PATH" sh -c "$script"
  else
    [ -n "${IMAGE_REF:-}" ] || refuse "${TOOL:?}" "internal: IMAGE_REF is not set"
    docker run --rm -i --network host --pull=never -e PGURL "$IMAGE_REF" sh -c "$script"
  fi
}

# tool_version TOOL MAJOR ERRFILE → the tool's version line, after proving
# it is of MAJOR. Printed version is also what the manifest records.
tool_version() {
  local tool="$1" major="$2" err="$3" v
  if ! v="$(run_pg_tool "$tool" "$major" "exec $tool --version" </dev/null 2>"$err")"; then
    tail -n 3 "$err" >&2 2>/dev/null || true
    fail "${TOOL:?}" "cannot run $tool from the postgres:${major} image"
  fi
  case "$v" in
    *"(PostgreSQL) ${major}."*) printf '%s' "$v" ;;
    *) fail "${TOOL:?}" "$tool reports '$v' — the server's major is $major and they must match" ;;
  esac
}

# server_major URL ERRFILE → the server's major version number (15, 16, 17…).
server_major() {
  local url="$1" err="$2" num major
  num="$(psql_scalar "$url" "show server_version_num" "$err")" ||
    fail "${TOOL:?}" "cannot read the server version — is the connection URL a session-pooler (port 5432) URL for a role that can connect?"
  [[ "$num" =~ ^[0-9]{5,6}$ ]] || fail "${TOOL:?}" "server_version_num '$num' is not a numeric version"
  major=$((10#$num / 10000))
  printf '%s %s' "$major" "$num"
}

# now_s / now_ms — UTC clock for timestamps and durations.
now_s() { date -u +%s; }
now_ms() { date -u +%s%3N; }
