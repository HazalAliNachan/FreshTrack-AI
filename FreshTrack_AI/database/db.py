"""
FreshTrack AI - Dual-Backend Database Layer (PostgreSQL / Supabase + Local SQLite Fallback)
Uses PostgreSQL when DATABASE_URL is configured (recommended for multi-user cloud deployment),
and automatically falls back to persistent local SQLite when DATABASE_URL is not set.
"""

from __future__ import annotations

import os
import re
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator, Sequence

try:
    import psycopg
    from psycopg.rows import dict_row

    PSYCOPG_AVAILABLE = True
except ImportError:
    PSYCOPG_AVAILABLE = False

BASE_DIR = Path(__file__).resolve().parent.parent
DEFAULT_DB_PATH = BASE_DIR / "database" / "freshtrack.db"
SQLITE_SCHEMA_PATH = Path(__file__).resolve().parent / "schema.sql"
POSTGRES_SCHEMA_PATH = Path(__file__).resolve().parent / "schema_postgres.sql"


def get_database_url() -> str:
    """Read DATABASE_URL from environment or Streamlit secrets if available."""
    env_url = os.environ.get("DATABASE_URL", "").strip()
    if env_url:
        return env_url
    try:
        import streamlit as st

        if "DATABASE_URL" in st.secrets:
            return str(st.secrets["DATABASE_URL"]).strip()
    except Exception:
        pass
    return ""


def is_postgres_mode(db_path: Path | str | None = None) -> bool:
    """Use PostgreSQL whenever DATABASE_URL is configured and no explicit SQLite test path is passed."""
    if db_path is not None:
        return False
    return bool(get_database_url())


def get_db_path() -> Path:
    """Resolve local SQLite fallback path, allowing override via FRESHTRACK_DB_PATH."""
    env_path = os.environ.get("FRESHTRACK_DB_PATH")
    if env_path:
        return Path(env_path)
    return DEFAULT_DB_PATH


def _translate_sql_for_postgres(sql: str) -> str:
    """Adapt SQLite-style SQL statements cleanly to PostgreSQL syntax."""
    translated = sql.replace("?", "%s")
    translated = translated.replace("datetime('now')", "CURRENT_TIMESTAMP")
    translated = translated.replace("date('now')", "CURRENT_DATE::TEXT")
    translated = re.sub(
        r"strftime\('%Y-%m',\s*([a-zA-Z0-9_\.]+)\)",
        r"SUBSTRING(\1, 1, 7)",
        translated,
    )
    if re.search(r"INSERT\s+OR\s+IGNORE\s+INTO", translated, flags=re.IGNORECASE):
        translated = re.sub(
            r"INSERT\s+OR\s+IGNORE\s+INTO",
            "INSERT INTO",
            translated,
            flags=re.IGNORECASE,
        )
        translated = translated.rstrip().rstrip(";") + " ON CONFLICT DO NOTHING"
    return translated


class PostgresCursorProxy:
    """Provides a SQLite-compatible cursor interface (fetchone/fetchall/lastrowid/rowcount)."""

    def __init__(self, cursor: Any, lastrowid: int | None = None):
        self._cursor = cursor
        self.lastrowid = lastrowid
        self.rowcount = getattr(cursor, "rowcount", 0)

    def fetchone(self):
        return self._cursor.fetchone()

    def fetchall(self):
        return self._cursor.fetchall()


class PostgresConnectionProxy:
    """Wraps a psycopg connection so existing parameterized queries work identically."""

    def __init__(self, conn: Any):
        self._conn = conn

    def execute(self, sql: str, params: Sequence[Any] = ()) -> PostgresCursorProxy:
        pg_sql = _translate_sql_for_postgres(sql)
        is_insert = bool(re.match(r"^\s*INSERT\b", pg_sql, flags=re.IGNORECASE))
        has_conflict = "ON CONFLICT" in pg_sql.upper()
        has_returning = "RETURNING" in pg_sql.upper()

        # Append RETURNING id for standard table inserts that have an id column
        lastrowid = None
        if is_insert and not has_conflict and not has_returning and "user_preferences" not in pg_sql.lower():
            cur = self._conn.execute(pg_sql.rstrip().rstrip(";") + " RETURNING id", params)
            row = cur.fetchone()
            if row and "id" in row:
                lastrowid = row["id"]
            return PostgresCursorProxy(cur, lastrowid=lastrowid)

        cur = self._conn.execute(pg_sql, params)
        return PostgresCursorProxy(cur, lastrowid=None)

    def executescript(self, script_sql: str) -> None:
        self._conn.execute(script_sql)

    def commit(self) -> None:
        self._conn.commit()

    def rollback(self) -> None:
        self._conn.rollback()

    def close(self) -> None:
        self._conn.close()


def get_connection(db_path: Path | str | None = None):
    """Return a PostgreSQL connection proxy (when DATABASE_URL is set) or SQLite connection."""
    if is_postgres_mode(db_path):
        if not PSYCOPG_AVAILABLE:
            raise RuntimeError(
                "DATABASE_URL is set for PostgreSQL/Supabase, but 'psycopg' is not installed. "
                "Install dependencies via: pip install -r requirements.txt"
            )
        conn = psycopg.connect(get_database_url(), row_factory=dict_row)
        return PostgresConnectionProxy(conn)

    target = Path(db_path) if db_path else get_db_path()
    target.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(target), detect_types=sqlite3.PARSE_DECLTYPES, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA journal_mode = WAL;")
    return conn


@contextmanager
def db_session(db_path: Path | str | None = None) -> Iterator[Any]:
    """Context manager that commits on success, rolls back on error, and closes cleanly."""
    conn = get_connection(db_path)
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db(db_path: Path | str | None = None) -> None:
    """Initialize all database tables and indexes for PostgreSQL or SQLite."""
    if is_postgres_mode(db_path):
        schema_sql = POSTGRES_SCHEMA_PATH.read_text(encoding="utf-8")
        with db_session(db_path) as conn:
            for stmt in [s.strip() for s in schema_sql.split(";") if s.strip()]:
                conn.execute(stmt)
        return

    schema_sql = SQLITE_SCHEMA_PATH.read_text(encoding="utf-8")
    with db_session(db_path) as conn:
        conn.executescript(schema_sql)
