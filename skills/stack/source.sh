# Sourced by stack.sh: builds and picks the seeded database versions new stacks start from. Everything lives
# under the reserved slot key `source`, which is never in SLOTS.

SOURCE_LOCK_WAIT=900
FETCH_RETRY=120
VERSION_DAYS=30
STALE_AFTER=129600

# Set only while this process holds the source lock and is building. The EXIT trap removes the
# container and writes the failed record on its strength, so a waiting caller must leave it empty.
source_step=""

source_repo() { echo "$(slot_dir source)/repo"; }
source_versions() { echo "$(slot_dir source)/versions"; }
source_tmp() { echo "$(slot_dir source)/tmp"; }
source_log() { log_file source refresh; }

source_begin() {
  source_step="$1"
  echo "== $1 ==" >>"$(source_log)"
  echo "stack: refresh: $2..."
}

# The current step's last error line in the log, or its last line when none looks like an error.
source_error() {
  awk -v step="== $source_step ==" '
    $0 == step { err = last = ""; next }
    tolower($0) ~ /(error|fatal|exception):|^stack:/ { err = $0 }
    NF { last = $0 }
    END { print (err != "" ? err : last) }' "$(source_log)" | sed 's/^stack: //'
}

source_clean() {
  remove_slot_docker source
  rm -rf "$(source_tmp)"
}

# Run by the EXIT trap. The failed record is three lines: step, error, epoch seconds.
source_abort() {
  local status="$1" error
  case "$status" in
    130 | 143) error=interrupted ;;
    *) error="$(source_error)" ;;
  esac
  [ -n "$error" ] || error="exited with status $status"
  registry_set source failed "$source_step"$'\n'"$error"$'\n'"$(date +%s)"
  source_clean
  echo "stack: refresh failed at $source_step: $error; saved versions are unchanged, see $(source_log)" >&3
}

# Runs a command in the clone's backend with nothing inherited but PATH and HOME, so the app's
# code gets no secrets and no address but the source's own Postgres.
source_run() {
  local l vars=()
  while IFS= read -r l; do
    l="${l#"${l%%[![:space:]]*}"}"
    if [ -n "$l" ]; then vars+=("$l"); fi
  done <<<"$SOURCE_ENV"
  (cd "$(source_repo)/backend" && exec env -i ${vars[@]+"${vars[@]}"} "PATH=$PATH" "HOME=$HOME" \
    DB_HOST=127.0.0.1 "DB_PORT=$(db_port source)" "$@")
}

source_fetch() {
  local repo tmp url deadline
  repo="$(source_repo)"
  if [ ! -d "$repo" ]; then
    tmp="$(source_tmp)/repo"
    url="$(git -C "$MAIN" remote get-url origin)"
    git clone --quiet --local --no-checkout "$MAIN" "$tmp"
    git -C "$tmp" remote set-url origin "$url"
    # A detached gc would outlive the build and could own a lock file the next build deletes.
    git -C "$tmp" config gc.autoDetach false
    mv "$tmp" "$repo"
  fi
  # A killed build leaves git's lock files behind, and they would fail every later one.
  find "$repo/.git" -name '*.lock' -delete
  deadline=$((SECONDS + FETCH_RETRY))
  until GIT_TERMINAL_PROMPT=0 git -C "$repo" -c http.lowSpeedLimit=1000 -c http.lowSpeedTime=30 \
    fetch --quiet --no-tags origin +refs/heads/main:refs/remotes/origin/main; do
    [ "$SECONDS" -lt "$deadline" ] || die "could not fetch the app's main: $(source_error)"
    sleep 5
  done
  git -C "$repo" checkout --quiet --force --detach origin/main
  git -C "$repo" clean -fdq
}

source_check_seed() {
  local f db dbs
  [ -n "$SEED_OWNER" ] || die "SEED_OWNER is not set in $CONFIG"
  dbs="$(app_databases "$(source_repo)")"
  for f in "$SEED_DIR"/*.sql; do
    [ -f "$f" ] || die "no .sql files in $SEED_DIR"
    db="$(basename "$f" .sql)"
    [ "$db" != "$CREDENTIALS_DB" ] || die "$f: the shared $CREDENTIALS_DB database cannot be seeded"
    grep -qxF -- "$db" <<<"$dbs" || die "$f: the app migrates no database named $db"
  done
}

source_postgres() {
  local port dbs
  port="$(db_port source)"
  if port_listening "$port"; then die "port $port is already in use"; fi
  compose_db source "$(source_repo)" up -d --wait --wait-timeout "$DB_WAIT" >&2
  dbs="$(slot_psql source postgres "SELECT string_agg(datname, ' ' ORDER BY datname) FROM pg_database")"
  [ "$dbs" = "postgres template0 template1" ] || die "the source Postgres is not empty (databases: $dbs)"
}

# CONTAINER only steers local_db.py's docker exec; migrations connect by URL, so every URL is
# checked before anything is written.
source_migrate() {
  source_run uv run --frozen python - "$(container_name source)" "$(db_port source)" "$CREDENTIALS_DB" >&2 <<'PY'
import importlib.util
import subprocess
import sys

from sqlalchemy.engine import make_url

container, port, credentials_db = sys.argv[1:4]
spec = importlib.util.spec_from_file_location("local_db", "scripts/local_db.py")
local_db = importlib.util.module_from_spec(spec)
spec.loader.exec_module(local_db)
local_db.CONTAINER = container

from src.db.config import ALL_DB_CONFIGS, build_database_url

for config in ALL_DB_CONFIGS:
    url = make_url(build_database_url(config))
    if (url.host, url.port) != ("127.0.0.1", int(port)):
        sys.exit(f"stack: {config.name} would connect to {url.host}:{url.port}, not the source Postgres on 127.0.0.1:{port}")

local_db.wait_for_postgres()
local_db.provision()
inis = local_db.discover_alembic_inis()
try:
    local_db.migrate([i for i in inis if local_db.ini_database_name(i) != credentials_db])
except subprocess.CalledProcessError as e:
    sys.exit(f"command failed: {' '.join(e.cmd)}")
PY
}

source_seed() {
  local f owner
  owner="$(printf '%s' "$SEED_OWNER" | tr '[:upper:]' '[:lower:]')"
  for f in "$SEED_DIR"/*.sql; do
    docker exec -i "$(container_name source)" psql -U postgres -X -q -v ON_ERROR_STOP=1 -v owner="$owner" \
      --single-transaction -d "$(basename "$f" .sql)" -f - <"$f" >&2 || die "$f: $(source_error)"
  done
}

# Sets $version to the saved version's name. A version enters versions/ only by rename, complete.
source_save() {
  local dir dbs
  dir="$(source_tmp)/version"
  mkdir -p "$dir" "$(source_versions)"
  dbs="$(slot_psql source postgres "$DATABASE_LIST_SQL")"
  docker exec "$(container_name source)" pg_dumpall -U postgres |
    awk -v trailer="$DUMP_TRAILER" 'index($0, trailer) { seen = 1 } { print } END { exit !seen }' |
    gzip >"$dir/dump.sql.gz" || die "the dump is incomplete: $(source_error)"
  source_run uv run --frozen python "$SCRIPT_DIR/source_revisions.py" manifest \
    "$(container_name source)" "$CREDENTIALS_DB" "$dbs" "$dir/manifest.json" >&2
  version="$(date -u +%Y%m%dT%H%M%SZ)"
  mv "$dir" "$(source_versions)/$version"
}

source_prune() {
  local cutoff v name
  cutoff="$(date -u -v-"$VERSION_DAYS"d +%Y%m%dT%H%M%SZ)"
  for v in "$(source_versions)"/*; do
    name="$(basename "$v")"
    if [[ "$name" < "$cutoff" ]]; then mv "$v" "$(source_tmp)/"; fi
  done
}

job_file() { echo "$HOME/Library/LaunchAgents/$(job_label source nightly).plist"; }

# Resolved and sorted, so the job file does not change with the PATH order of the session that writes it.
job_path() {
  local tool
  {
    printf '%s\n' /usr/bin /bin /usr/sbin /sbin
    for tool in docker git uv gh; do
      tool="$(command -v "$tool")" || continue
      real_dir "$(dirname "$tool")"
    done
  } | LC_ALL=C sort -u | paste -sd : -
}

job_plist() {
  print_plist source nightly "$REGISTRY" "PATH=$(job_path)" "HOME=$HOME" -- \
    /bin/bash "$SCRIPT_DIR/stack.sh" refresh --scheduled
}

# Also checks that the job is loaded, which repairs an install killed before its bootstrap.
job_current() {
  cmp -s <(job_plist) "$(job_file)" &&
    launchctl print "$GUI_DOMAIN/$(job_label source nightly)" >/dev/null 2>&1
}

# Caller holds the source lock, since replacing the job kills a scheduled refresh.
install_job() {
  if job_current; then return 0; fi
  # /land deletes a linked worktree, and the script the job points to with it.
  if [ "$(git -C "$SCRIPT_DIR" rev-parse --path-format=absolute --git-dir 2>/dev/null)" != \
    "$(git -C "$SCRIPT_DIR" rev-parse --path-format=absolute --git-common-dir 2>/dev/null)" ]; then
    echo "stack: warning: the nightly refresh job was not installed or updated, because $SCRIPT_DIR is in a linked git worktree" >&2
    return 0
  fi
  mkdir -p "$(slot_dir source)/logs" "$(dirname "$(job_file)")"
  job_plist >"$(plist_file source nightly)"
  bootout_job source nightly
  mv "$(plist_file source nightly)" "$(job_file)"
  launchctl bootstrap "$GUI_DOMAIN" "$(job_file)" >>"$(log_file source nightly)" 2>&1 ||
    echo "stack: warning: the nightly refresh job did not load (see $(log_file source nightly)); the next /stack up or /stack refresh tries again" >&2
}

# Set when up's first build has already run install_job.
job_checked=""

# For up: skips when a refresh holds the source lock, rather than wait for it or kill it.
ensure_job() {
  if [ -z "$SEED_DIR" ] || [ -n "$job_checked" ] || job_current; then return 0; fi
  lock_acquire "$(slot_lock source)" 0 2>/dev/null || return 0
  install_job
  lock_release "$(slot_lock source)"
}

# Booting out our own job signals this process, so its file goes first.
remove_job() {
  rm -f "$(job_file)"
  exec launchctl bootout "$GUI_DOMAIN/$(job_label source nightly)"
}

# The source_* steps rely on set -e, so neither they nor cmd_refresh may be called from an if, || or &&.
# --scheduled is the nightly job's run, with no worktree as cwd.
cmd_refresh() {
  local version lock scheduled=""
  lock="$(slot_lock source)"
  if [ "${1:-}" = --scheduled ]; then
    scheduled=1
    [ -n "$SEED_DIR" ] || remove_job
    lock_acquire "$lock" 0 2>/dev/null || return 0
    version="$(newest_version)"
    if [ -n "$version" ] && [ "$(date -r "$(version_time "$version")" +%F)" = "$(date +%F)" ]; then return 0; fi
  else
    require_worktree_or_main
    [ -n "$SEED_DIR" ] || die "no seeded database configured (set SEED_DIR in $CONFIG)"
    if ! lock_acquire "$lock" 0; then
      echo "stack: another refresh is running; waiting up to $((SOURCE_LOCK_WAIT / 60)) minutes for it..."
      lock_acquire "$lock" "$SOURCE_LOCK_WAIT" || die "the other refresh is still running; nothing was changed"
    fi
    install_job
  fi
  mkdir -p "$(slot_dir source)/logs"
  : >"$(source_log)"
  # Every error goes to the log, where source_abort finds the line to record and print.
  exec 3>&2 2>>"$(source_log)"
  source_begin Docker "checking Docker"
  if [ -n "$scheduled" ]; then await_docker; else start_docker; fi
  source_clean
  mkdir -p "$(source_tmp)"
  source_begin fetch "fetching the app's main"
  source_fetch
  source_begin seed "checking seed files"
  source_check_seed
  source_begin packages "installing Python packages"
  source_run uv sync --frozen
  source_begin Postgres "starting an empty Postgres on port $(db_port source)"
  source_postgres
  source_begin migrate "creating and migrating databases"
  source_migrate
  source_begin seed "loading seed files"
  source_seed
  source_begin safety "neutralizing background work"
  neutralize_work source || die "a NEUTRALIZE_SQL statement failed: $(source_error)"
  assert_no_live_work source "adjust NEUTRALIZE_SQL or the seed files"
  source_begin save "saving the version"
  source_save
  source_prune
  source_clean
  rm -f "$(slot_dir source)/failed"
  source_step=""
  exec 2>&3 3>&-
  echo "stack: saved seeded version $version"
}

newest_version() { ls "$(source_versions)" 2>/dev/null | tail -n 1 || true; }

version_time() { date -j -u -f %Y%m%dT%H%M%SZ "$1" +%s; }

# Version $1's local date and age.
version_label() {
  local at hours age
  at="$(version_time "$1")"
  hours=$((($(date +%s) - at) / 3600))
  age="$hours hours"
  if [ "$hours" -ge 48 ]; then age="$((hours / 24)) days"; fi
  echo "$(date -r "$at" '+%Y-%m-%d %H:%M'), $age old"
}

# Prints the last failed refresh, or a newest version too old for a job that still runs. Silent when all is well.
refresh_health() {
  local newest label=none failed step error at
  [ -n "$SEED_DIR" ] || return 0
  newest="$(newest_version)"
  if [ -n "$newest" ]; then label="$(version_label "$newest")"; fi
  failed="$(registry_get source failed)"
  if [ -n "$failed" ]; then
    { read -r step && read -r error && read -r at; } <<<"$failed"
    echo "stack: warning: the last database refresh failed at $step on $(date -r "$at" '+%Y-%m-%d %H:%M'): $error" >&2
    echo "  newest seeded version: $label; run /stack refresh once the cause is fixed" >&2
  elif [ -n "$newest" ] && [ $(($(date +%s) - $(version_time "$newest"))) -gt "$STALE_AFTER" ]; then
    echo "stack: warning: the nightly database refresh has not run lately; newest seeded version: $label; run /stack refresh" >&2
  fi
}

# Sets $version to the newest version whose migrations worktree $1 has, building one when none is
# saved. $2 is the worktree's env file, whose packages must already be installed.
pick_version() {
  local wt="$1" env_file="$2"
  if [ -z "$(newest_version)" ]; then
    echo "stack: no seeded database version yet; building the first one..."
    # Bash ignores set -e under ||, so only a separate process keeps the build strict.
    (cd "$wt" && /bin/bash "$SCRIPT_DIR/stack.sh" refresh) ||
      die "the first seeded version could not be built (see above); fix the cause and retry /stack up, or unset SEED_DIR in $CONFIG to copy main's database instead"
    job_checked=1
  fi
  version="$(cd "$wt/backend" && uv run --frozen --env-file "$env_file" python "$SCRIPT_DIR/source_revisions.py" pick "$(source_versions)")" ||
    die "could not compare the seeded versions with this branch's migrations (see above)"
  if [ -z "$version" ]; then
    refresh_health
    die "every seeded version has a migration this branch lacks; rebase, then /stack up"
  fi
}

restore_from_version() {
  local n="$1" dir dbs
  dir="$(source_versions)/$2"
  dbs="$(jq -r '.databases[]' "$dir/manifest.json")" || return 1
  restore_dump "$n" "$dbs" gunzip -c "$dir/dump.sql.gz"
}
