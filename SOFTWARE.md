# Software Documentation

This document explains the frontend, backend, database, REST API surface, and
watermark engine in detail.

---

## 1. Frontend — Next.js / React / TypeScript

The frontend is a **single Next.js page** (`frontend/src/app/page.tsx`), written
in TypeScript with Tailwind CSS. It is deliberately built as one page with many
components rather than multiple routes, because the whole application is really
one continuous workstation session that should never require a full page reload.

The page polls the backend every few seconds for RFID and system status, and
renders one of six tabs once authenticated.

| Component | Responsibility |
|---|---|
| `LockedOverlay` | Full-screen `SYSTEM LOCKED` gate shown until RFID authentication succeeds; also surfaces `DENY` events live |
| `HardwarePanel` | Live ESP32 / RFID / active-session status card shown at the top of every authenticated tab |
| `UploadPanel` | Drag-and-drop image upload and patient metadata form; calls `POST /upload` |
| `WatermarkResultPanel` | Side-by-side original vs. watermarked comparison, embedded payload table, download and "verify this image" actions |
| `VerifyPanel` | Upload-to-verify workflow; calls `POST /verify` and renders `AUTHENTIC`/`TAMPERED` result |
| `GalleryContent` | Thumbnail grid of watermarked images with per-item download/delete |
| `HistoryContent` / `AuditContent` | Tabular views over `/history` and `/audit` records with delete/refresh actions |
| `RfidContent` | Registered card table plus a form to register a new UID/physician pair, backed by `/rfid/cards` |
| `SystemContent` | Renders the six-panel system status grid returned by `/status` |

### Polling Strategy

The frontend polls two endpoints on an interval:
- `GET /rfid/status` — live authentication state (drives the lock overlay)
- `GET /status` — subsystem health (drives the System tab)

This keeps the UI synced to hardware state changes (a card scan, a USB
disconnect) without requiring WebSockets for this prototype's scale.

---

## 2. Backend — FastAPI

The backend (`backend/app.py`) is a single FastAPI application. On startup, its
`lifespan` handler:

1. Initialises the SQLite database (`db.init_db()`).
2. Loads registered RFID cards into the in-memory authorised set used by the
   serial listener (`sl.reload_authorized_cards(...)`).
3. Starts the background serial-listener thread (`sl.start(...)`).
4. Writes a `SYSTEM_START` audit entry.

A notable design decision in `/upload`: the watermarked output is **always
saved as PNG** regardless of the uploaded format, because JPEG and WEBP
re-quantize pixel values on save, silently corrupting the DCT coefficients the
watermark depends on. A lossless format is not optional for this scheme.

See [API_DOCUMENTATION.md](./API_DOCUMENTATION.md) for the full endpoint
reference with request/response examples.

---

## 3. Serial Listener

`backend/serial_listener.py` runs as a daemon thread started from the FastAPI
`lifespan` hook.

- **Auto-detection:** matches common USB-UART chip descriptors (`CH340`,
  `CP210`, `USB`, `UART`, `ttyUSB`, `ttyACM`, `COM`) to find the ESP32's port
  without manual configuration.
- **Auto-reconnect:** if the serial connection drops, the loop retries every
  3 seconds indefinitely, without requiring a backend restart.
- **Shared state:** maintains a lock-protected `rfid_state` dict that every
  REST call reads from — `esp32_connected`, `authenticated`, `doctor`, `uid`,
  `scan_date`, `scan_time`, `scan_epoch`, `last_event`, `deny_uid`, `deny_time`.

### Software-Side Authorisation Override

A subtlety in `_parse_line()`: a `DENY` line from the firmware (which only
knows its own hard-coded UID) is **re-checked against the database-backed
authorised set**. A card registered later through the RFID Management UI, but
not yet known to the firmware, is treated as a software-level `AUTH` override
— so newly registered doctors don't need the ESP32 reflashed.

```python
# Simplified logic from _parse_line()
if tag == "DENY":
    scanned_uid = parts[1].strip().upper()
    db_name = _authorized.get(scanned_uid)   # looked up from SQLite-backed cache
    if db_name:
        # Card is registered in DB but not in firmware → software AUTH override
        rfid_state["authenticated"] = True
        rfid_state["doctor"] = db_name
    else:
        rfid_state["authenticated"] = False
        rfid_state["deny_uid"] = scanned_uid
```

### RTC Synchronisation

Every time the ESP32 reports `READY` (i.e. on every boot), the listener sends
`SET_TIME,<date>,<time>` back to the firmware, synchronising the DS3231 to the
host PC clock. This self-corrects the RTC if its CR2032 backup battery has
ever run flat.

---

## 4. Database

Persistence is handled by a single SQLite database file (`backend/authx.db`),
opened in **WAL (write-ahead log) mode** for concurrent read/write safety
between FastAPI request handlers and the background serial thread.

### Schema

```sql
CREATE TABLE images (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    filename    TEXT NOT NULL,
    wm_filename TEXT,
    timestamp   TEXT NOT NULL,
    status      TEXT NOT NULL,     -- WATERMARKED | AUTHENTIC | TAMPERED
    metadata    TEXT,              -- JSON-encoded payload
    image_hash  TEXT               -- truncated SHA-256 (16 hex chars)
);

CREATE TABLE rfid_cards (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    uid         TEXT NOT NULL UNIQUE,
    doctor_name TEXT NOT NULL,
    status      TEXT NOT NULL DEFAULT 'ACTIVE',
    registered  TEXT NOT NULL
);

CREATE TABLE audit_logs (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT NOT NULL,
    event     TEXT NOT NULL,
    detail    TEXT,
    uid       TEXT
);
```

| Table | Purpose |
|---|---|
| `images` | One row per uploaded or verified image: filenames, timestamp, status, JSON metadata, and a truncated SHA-256 hash used as a quick integrity fingerprint in the UI |
| `rfid_cards` | Registered card UIDs and associated physician names. The primary demonstration card (`C2 28 8A 04`, `DR. BOB`) is seeded automatically on first run and protected from deletion at the API layer |
| `audit_logs` | Append-only event log: system starts, authentications, denials, uploads, verifications, card changes, and deletions |

See [docs/architecture.md](./docs/architecture.md) for the entity-relationship
diagram.

---

## 5. Watermark Engine

`backend/watermark_engine.py` implements **Quantization Index Modulation (QIM)
on a single mid-frequency Discrete Cosine Transform coefficient** of each 8×8
pixel block.

### Configuration

```python
BLOCK_SIZE  = 8
BIT0_TARGET = 100.0   # DCT [4][4] magnitude → bit 0
BIT1_TARGET = 150.0   # DCT [4][4] magnitude → bit 1
MAGIC       = "AUTHX"
```

### Embedding (`embed_watermark`)

1. Load the image as grayscale.
2. Build the payload string: `AUTHX|<JSON metadata>`.
3. Convert the payload to a bitstream.
4. **Ensure capacity:** if the image doesn't have enough 8×8 blocks to carry
   every payload bit, pad it with **mid-grey (128)**, not black — a
   zero-value border interacts badly with the IDCT's rounding and corrupts
   the very coefficient the scheme depends on.
5. For each 8×8 block, in raster order:
   - Apply 2D DCT.
   - Force coefficient `[4][4]` to one of the two QIM targets (sign preserved).
   - Apply inverse DCT, clip to `[0, 255]`.
6. Save as PNG (lossless) and compute a truncated SHA-256 hash.

### Extraction (`extract_watermark`)

Reverses the embedding process without needing the original image:
1. For every 8×8 block, apply DCT and classify coefficient `[4][4]` as bit 0
   or 1 by proximity to the two known QIM targets.
2. Reassemble the bitstream into an ASCII string.
3. Look for the `AUTHX` marker; if found, attempt to parse the trailing text
   as JSON — trying progressively shorter substrings from the end, to
   tolerate trailing garbage bits at the tail of the image.

### Verification (`verify_watermark`)

```python
def verify_watermark(image_path):
    result = extract_watermark(image_path)
    if result["success"] and result["metadata"]:
        return {"status": "AUTHENTIC", "metadata": result["metadata"], ...}
    return {"status": "TAMPERED", "metadata": {}, ...}
```

### Direct Tamper Detection (`detect_tampering`)

For cases where both the original and a candidate image are available, a
direct pixel-level comparison is offered as an alternative/additional check:

```python
def detect_tampering(original_path, test_path):
    if orig.shape != test.shape:
        return {"tampered": True, "reason": "Image dimensions differ."}
    mean_diff = float(np.mean(cv2.absdiff(orig, test)))
    return {"tampered": mean_diff > 5.0, "mean_diff": mean_diff, ...}
```

### Known Implementation Pitfalls (Fixed)

Documented directly in the module's docstring, since both were real bugs
found and fixed during development:

1. **Loop truncation:** an earlier version's embed loop used a single
   `break`, which only exited the inner column loop — the outer row loop
   kept running, meaning bits beyond the first row were silently dropped on
   images narrower than ~310px. Fixed with a `done` flag that breaks both
   loops.
2. **Zero-padding IDCT corruption:** padding with black (0) instead of
   mid-grey (128) caused inverse-DCT rounding errors that corrupted the
   embedded coefficient on round-trip through `uint8`.

### Why DCT/QIM Over LSB

The Semester 6 mini-project used Least Significant Bit (LSB) substitution —
simple, but fragile: any lossy compression, resizing, or common image
processing destroys the embedded bits, with no real resistance to a
deliberate attacker. DCT/QIM embeds in the frequency domain instead of raw
pixel values, making the mark considerably harder to remove without visibly
degrading the image, while remaining imperceptible under normal viewing. See
the project report (Chapter 2, Table 2.1) for the full comparative analysis
against DWT, SVD, hybrid, ROI-based, and AI-based alternatives.

---

## 6. Cloud Storage (Optional)

`backend/cloud_storage.py` implements an optional Supabase Storage adapter.

```python
SUPABASE_URL = os.getenv("SUPABASE_URL", "")
SUPABASE_KEY = os.getenv("SUPABASE_KEY", "")
ENABLED = bool(SUPABASE_URL and SUPABASE_KEY)
```

If both environment variables are present, every uploaded original and
watermarked file is also `PUT` to a Supabase Storage bucket over HTTPS, and
its public URL is returned to the frontend. If credentials are absent, the
module silently no-ops and the system continues working purely on local
storage — cloud storage is a genuinely optional deployment choice, never a
hard dependency.

---

## 7. Configuration Reference

| Environment Variable | Required | Purpose |
|---|---|---|
| `SUPABASE_URL` | No | Supabase project URL for optional cloud mirroring |
| `SUPABASE_KEY` | No | Supabase anon/public API key |
| `SERIAL_PORT` | No | Override auto-detection (e.g. `COM3`, `/dev/ttyUSB0`) |

See `backend/.env.example` for the template.
