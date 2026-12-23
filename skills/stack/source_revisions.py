"""Records which migrations a seeded version holds, and picks the version a checkout can use.
Run by source.sh in an app checkout's backend/."""

import importlib.util
import json
import sys
from pathlib import Path

from alembic.config import Config
from alembic.script import ScriptDirectory


def load_local_db():
    spec = importlib.util.spec_from_file_location("local_db", "scripts/local_db.py")
    local_db = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(local_db)
    return local_db


def write_manifest(container, credentials_db, databases, path):
    local_db = load_local_db()
    local_db.CONTAINER = container
    revisions = {}
    for ini in local_db.discover_alembic_inis():
        db = local_db.ini_database_name(ini)
        if db == credentials_db:
            continue
        script = ScriptDirectory.from_config(Config(str(ini)))
        applied = local_db._psql("-d", db, "-tAc", "SELECT version_num FROM alembic_version ORDER BY 1").split()
        if not applied:
            sys.exit(f"stack: {db} has no migration applied")
        # The file name tells apart two branches' migrations that share a bare number.
        revisions[db] = [{"revision": rev, "file": Path(script.get_revision(rev).path).name} for rev in applied]
    Path(path).write_text(json.dumps({"databases": databases.split("\n"), "revisions": revisions}, indent=2) + "\n")


def pick_version(versions):
    """Prints the newest version whose migrations this checkout all has, or nothing."""
    local_db = load_local_db()
    known = {}
    for ini in local_db.discover_alembic_inis():
        scripts = ScriptDirectory.from_config(Config(str(ini))).walk_revisions()
        known[local_db.ini_database_name(ini)] = {(s.revision, Path(s.path).name) for s in scripts}
    for manifest in sorted(Path(versions).glob("*/manifest.json"), reverse=True):
        revisions = json.loads(manifest.read_text())["revisions"]
        if all((r["revision"], r["file"]) in known[db] for db in revisions.keys() & known.keys() for r in revisions[db]):
            print(manifest.parent.name)
            return


if __name__ == "__main__":
    command, *args = sys.argv[1:]
    {"manifest": write_manifest, "pick": pick_version}[command](*args)
