"""
AuthX Database v3.0
Tables:
  images     – uploaded / watermarked image records
  rfid_cards – registered RFID cards (managed via UI)
  audit_logs – system-wide event log
"""

import sqlite3, json
from datetime import datetime

DB_PATH = "authx.db"

# ── connection ────────────────────────────────────────────────────────────────
def get_conn():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    return conn

# ── schema ────────────────────────────────────────────────────────────────────
def init_db():
    conn = get_conn()
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS images (
            id               INTEGER PRIMARY KEY AUTOINCREMENT,
            filename         TEXT NOT NULL,
            wm_filename      TEXT,
            timestamp        TEXT NOT NULL,
            status           TEXT NOT NULL,
            metadata         TEXT,
            image_hash       TEXT
        );

        CREATE TABLE IF NOT EXISTS rfid_cards (
            id           INTEGER PRIMARY KEY AUTOINCREMENT,
            uid          TEXT NOT NULL UNIQUE,
            doctor_name  TEXT NOT NULL,
            status       TEXT NOT NULL DEFAULT 'ACTIVE',
            registered   TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS audit_logs (
            id        INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp TEXT NOT NULL,
            event     TEXT NOT NULL,
            detail    TEXT,
            uid       TEXT
        );
    """)
    # Seed the blue keychain if table is fresh
    conn.execute("""
        INSERT OR IGNORE INTO rfid_cards (uid, doctor_name, status, registered)
        VALUES ('C2 28 8A 04', 'DR. BOB', 'ACTIVE', ?)
    """, (datetime.now().strftime("%Y-%m-%d %H:%M:%S"),))
    conn.commit()
    conn.close()

# ── images ────────────────────────────────────────────────────────────────────
def insert_image(filename: str, wm_filename: str, status: str,
                 metadata: str = "", image_hash: str = "") -> int:
    conn = get_conn()
    cur = conn.execute(
        """INSERT INTO images (filename, wm_filename, timestamp, status, metadata, image_hash)
           VALUES (?, ?, ?, ?, ?, ?)""",
        (filename, wm_filename,
         datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
         status, metadata, image_hash),
    )
    row_id = cur.lastrowid
    conn.commit(); conn.close()
    return row_id

def insert_record(filename: str, status: str, metadata: str = ""):
    """Backwards-compatible wrapper used by verify endpoint."""
    insert_image(filename, "", status, metadata, "")

def get_history():
    conn = get_conn()
    rows = conn.execute(
        """SELECT id, filename, wm_filename, timestamp, status, metadata, image_hash
           FROM images ORDER BY id DESC LIMIT 100"""
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]

def get_image_by_id(image_id: int):
    conn = get_conn()
    row = conn.execute("SELECT * FROM images WHERE id=?", (image_id,)).fetchone()
    conn.close()
    return dict(row) if row else None

def delete_image(image_id: int) -> dict:
    conn = get_conn()
    row = conn.execute("SELECT * FROM images WHERE id=?", (image_id,)).fetchone()
    if not row:
        conn.close()
        return {"deleted": False, "reason": "Record not found"}
    conn.execute("DELETE FROM images WHERE id=?", (image_id,))
    conn.commit(); conn.close()
    return {"deleted": True, "filename": row["filename"], "wm_filename": row["wm_filename"]}

# ── rfid_cards ────────────────────────────────────────────────────────────────
def get_rfid_cards():
    conn = get_conn()
    rows = conn.execute(
        "SELECT * FROM rfid_cards ORDER BY registered DESC"
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]

def add_rfid_card(uid: str, doctor_name: str) -> dict:
    uid = uid.upper().strip()
    conn = get_conn()
    try:
        conn.execute(
            "INSERT INTO rfid_cards (uid, doctor_name, status, registered) VALUES (?, ?, 'ACTIVE', ?)",
            (uid, doctor_name.upper(), datetime.now().strftime("%Y-%m-%d %H:%M:%S")),
        )
        conn.commit()
        return {"success": True, "uid": uid}
    except sqlite3.IntegrityError:
        return {"success": False, "reason": "UID already registered"}
    finally:
        conn.close()

def remove_rfid_card(uid: str) -> dict:
    uid = uid.upper().strip()
    if uid == "C2 28 8A 04":
        return {"success": False, "reason": "Cannot remove the primary card"}
    conn = get_conn()
    cur = conn.execute("DELETE FROM rfid_cards WHERE uid=?", (uid,))
    conn.commit(); conn.close()
    return {"success": cur.rowcount > 0}

def is_uid_authorized(uid: str) -> dict | None:
    """Return card dict if UID is in rfid_cards and ACTIVE, else None."""
    uid = uid.upper().strip()
    conn = get_conn()
    row = conn.execute(
        "SELECT * FROM rfid_cards WHERE uid=? AND status='ACTIVE'", (uid,)
    ).fetchone()
    conn.close()
    return dict(row) if row else None

# ── audit_logs ────────────────────────────────────────────────────────────────
def audit(event: str, detail: str = "", uid: str = ""):
    conn = get_conn()
    conn.execute(
        "INSERT INTO audit_logs (timestamp, event, detail, uid) VALUES (?, ?, ?, ?)",
        (datetime.now().strftime("%Y-%m-%d %H:%M:%S"), event, detail, uid),
    )
    conn.commit(); conn.close()

def get_audit_logs(limit: int = 200):
    conn = get_conn()
    rows = conn.execute(
        "SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?", (limit,)
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]
