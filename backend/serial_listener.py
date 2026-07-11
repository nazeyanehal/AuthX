"""
AuthX Serial Listener v2
Runs as a background thread inside the FastAPI process.
Reads USB Serial from the ESP32 and updates shared rfid_state dict.

Message format from ESP32:
  READY                                         → boot complete
  AUTH,C2 28 8A 04,DR_BOB,2026-06-22,08:45:31  → authorised scan
  DENY,15 BA D6 05,2026-06-22,08:47:05         → denied scan

Message format to ESP32:
  WM_NOTIFY,<patient_id>,<time>\n              → watermark done notification

Changes in v2:
  - Added scan_epoch (Python wall-clock at moment of scan) so the frontend
    can compute session age and show "authenticated X minutes ago".
  - Added deny_uid and deny_time so the lock screen can show a DENY warning
    immediately when an unauthorized card is scanned.
  - _parse_line now sets last_event correctly for both AUTH and DENY paths.
"""

import serial
import serial.tools.list_ports
import threading
import time
import logging

logger = logging.getLogger("authx.serial")

# ── Shared state (read by FastAPI endpoints) ──────────────────────────────────
rfid_state = {
    "esp32_connected": False,
    "authenticated":   False,
    "doctor":          "",
    "uid":             "",
    "scan_date":       "",   # DS3231 date string from ESP32 e.g. "2026-06-22"
    "scan_time":       "",   # DS3231 time string from ESP32 e.g. "09:15:00"
    "scan_epoch":      0,    # Python time.time() at moment of successful AUTH scan
    "last_event":      "",   # "AUTH" | "DENY" | "READY" | ""
    "deny_uid":        "",   # UID of the most recently DENIED card
    "deny_time":       "",   # DS3231 time string of the most recent DENY event
}

# In-memory authorized card lookup: { "C2 28 8A 04": "DR. BOB", ... }
_authorized: dict = {}

_lock   = threading.Lock()
_thread = None
_port   = None


# ── Public helpers ────────────────────────────────────────────────────────────
def get_state() -> dict:
    with _lock:
        return dict(rfid_state)


def reload_authorized_cards(cards: list):
    """Refresh in-memory authorized card set from DB rows."""
    global _authorized
    with _lock:
        _authorized = {
            c["uid"].upper(): c["doctor_name"]
            for c in cards
            if c.get("status") == "ACTIVE"
        }
    logger.info(f"Authorized cards reloaded: {list(_authorized.keys())}")


def send_command(cmd: str):
    """Send a command string to the ESP32 over Serial (appends newline)."""
    global _port
    if _port and _port.is_open:
        try:
            _port.write((cmd.strip() + "\n").encode())
        except Exception as e:
            logger.warning(f"Serial write failed: {e}")


def start(port_name: str = "AUTO", baud: int = 115200):
    """Start the serial listener background thread (idempotent)."""
    global _thread
    if _thread and _thread.is_alive():
        return
    _thread = threading.Thread(
        target=_run, args=(port_name, baud), daemon=True, name="serial-listener"
    )
    _thread.start()
    logger.info(f"Serial listener started (port={port_name}, baud={baud})")


# ── Internal ──────────────────────────────────────────────────────────────────
def _detect_port() -> str | None:
    """Return first serial port that looks like an ESP32 / CH340 / CP210x."""
    keywords = ["USB", "CH340", "CP210", "UART", "ttyUSB", "ttyACM", "COM"]
    for p in serial.tools.list_ports.comports():
        desc = (p.description or "") + (p.hwid or "")
        if any(k.lower() in desc.lower() for k in keywords):
            logger.info(f"Auto-detected port: {p.device} [{p.description}]")
            return p.device
    return None



def _sync_rtc_now():
    """
    Send the current PC date and time to the ESP32 so it can update
    the DS3231 RTC.  Called once every time the ESP32 sends READY.
    Called while _lock is held, so we use the module-level _port directly.
    """
    from datetime import datetime as _dt
    now = _dt.now()
    cmd = f"SET_TIME,{now.strftime('%Y-%m-%d')},{now.strftime('%H:%M:%S')}"
    logger.info(f"Syncing RTC: {cmd}")
    global _port
    if _port and _port.is_open:
        try:
            _port.write((cmd + "\n").encode())
        except Exception as e:
            logger.warning(f"RTC sync write failed: {e}")


def _parse_line(line: str):
    """
    Parse one line received from the ESP32 and update rfid_state.

    AUTH line: AUTH,<UID>,<DOCTOR_CSV>,<DATE>,<TIME>
      - UID is cross-checked against _authorized dict (DB-sourced).
      - scan_date / scan_time come directly from the DS3231 via the firmware.
      - scan_epoch is set to Python's current wall-clock for session-age display.
      - deny_uid / deny_time are cleared on successful auth.

    DENY line: DENY,<UID>,<DATE>,<TIME>
      - UID may still be in _authorized (registered via UI but not in firmware).
      - If it IS authorized in DB → treat as AUTH (software override).
      - If NOT authorized → set deny_uid + deny_time for the lock screen warning.
    """
    line = line.strip()
    if not line:
        return

    logger.debug(f"Serial ← {line!r}")
    parts = line.split(",")
    tag   = parts[0].upper()

    with _lock:
        if tag == "READY":
            rfid_state["last_event"]      = "READY"
            rfid_state["esp32_connected"] = True
            # Synchronize the DS3231 RTC with the PC clock immediately.
            # This corrects stale compile-time initialization when the
            # RTC battery is flat or the module is newly powered on.
            # Format: SET_TIME,YYYY-MM-DD,HH:MM:SS
            # The firmware only applies it, so it is safe to send every boot.
            _sync_rtc_now()

        elif tag == "AUTH" and len(parts) >= 5:
            scanned_uid = parts[1].strip().upper()
            db_name     = _authorized.get(scanned_uid)
            # Always store the live DS3231 timestamp from the firmware
            rtc_date    = parts[3].strip()
            rtc_time    = parts[4].strip()

            rfid_state["esp32_connected"] = True
            rfid_state["uid"]             = scanned_uid

            if db_name:
                # Fully authorized — store RTC timestamp and epoch
                rfid_state["authenticated"] = True
                rfid_state["doctor"]        = db_name
                rfid_state["scan_date"]     = rtc_date   # live DS3231 date
                rfid_state["scan_time"]     = rtc_time   # live DS3231 time
                rfid_state["scan_epoch"]    = time.time()
                rfid_state["last_event"]    = "AUTH"
                rfid_state["deny_uid"]      = ""         # clear any previous deny
                rfid_state["deny_time"]     = ""
            else:
                # ESP32 hardcode says AUTH but DB does not recognise it
                rfid_state["authenticated"] = False
                rfid_state["doctor"]        = ""
                rfid_state["last_event"]    = "DENY"
                rfid_state["deny_uid"]      = scanned_uid
                rfid_state["deny_time"]     = rtc_time

        elif tag == "DENY" and len(parts) >= 2:
            scanned_uid = parts[1].strip().upper()
            db_name     = _authorized.get(scanned_uid)
            rtc_date    = parts[2].strip() if len(parts) > 2 else ""
            rtc_time    = parts[3].strip() if len(parts) > 3 else ""

            rfid_state["esp32_connected"] = True
            rfid_state["uid"]             = scanned_uid

            if db_name:
                # Card registered in DB but not in firmware → software AUTH override
                rfid_state["authenticated"] = True
                rfid_state["doctor"]        = db_name
                rfid_state["scan_date"]     = rtc_date
                rfid_state["scan_time"]     = rtc_time
                rfid_state["scan_epoch"]    = time.time()
                rfid_state["last_event"]    = "AUTH"
                rfid_state["deny_uid"]      = ""
                rfid_state["deny_time"]     = ""
            else:
                rfid_state["authenticated"] = False
                rfid_state["doctor"]        = ""
                rfid_state["last_event"]    = "DENY"
                rfid_state["deny_uid"]      = scanned_uid
                rfid_state["deny_time"]     = rtc_time


def _run(port_name: str, baud: int):
    """Main reconnect + read loop (runs in background thread forever)."""
    global _port
    while True:
        # ── Find port ──────────────────────────────────────────────────────
        target = port_name if port_name != "AUTO" else _detect_port()
        if not target:
            logger.debug("No serial port found, retrying in 3 s…")
            time.sleep(3)
            continue

        # ── Open port ──────────────────────────────────────────────────────
        try:
            ser   = serial.Serial(target, baud, timeout=2)
            _port = ser
            with _lock:
                rfid_state["esp32_connected"] = True
            logger.info(f"Serial port opened: {target} @ {baud}")
        except Exception as e:
            logger.warning(f"Cannot open {target}: {e}. Retry in 3 s…")
            with _lock:
                rfid_state["esp32_connected"] = False
            time.sleep(3)
            continue

        # ── Read loop ──────────────────────────────────────────────────────
        try:
            while True:
                raw = ser.readline()
                if raw:
                    try:
                        _parse_line(raw.decode("utf-8", errors="replace"))
                    except Exception as e:
                        logger.warning(f"Parse error: {e}")
        except Exception as e:
            logger.warning(f"Serial read error: {e}. Reconnecting…")
        finally:
            try:
                ser.close()
            except Exception:
                pass
            _port = None
            with _lock:
                rfid_state["esp32_connected"] = False
            time.sleep(3)
