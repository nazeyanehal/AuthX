# Changelog

All notable changes to AuthX are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and
this project's internal component versions are noted per-subsystem since the
backend, firmware, and frontend evolved somewhat independently across semesters.

---

## [1.0.0] — 2026-07-09 — "Final Year Release"

The first complete, integrated release of AuthX, combining real RFID hardware
authentication with DCT/QIM invisible watermarking in a single full-stack
application. This corresponds to backend `v3.0.0`, firmware `v2.0`, and the
project as submitted for the final year B.Tech report.

### Added
- **RFID hardware authentication** — ESP32 + MFRC522 gate the workstation;
  only registered physician cards unlock the interface (firmware `v2.0`).
- **DS3231 real-time clock integration** — every authentication event and
  watermark now carries a hardware-sourced timestamp, independent of the host
  PC clock, with automatic `SET_TIME` synchronisation on every boot.
- **SSD1306 OLED status display** — boot splash, idle prompt, authorised/denied
  result, and watermark-complete notification.
- **DCT/QIM watermark engine v2** — replaced the earlier LSB approach with
  Quantization Index Modulation on DCT mid-frequency coefficients; images
  are auto-padded with mid-grey borders when payload capacity requires it.
- **FastAPI backend v3.0** — full REST API (`/upload`, `/verify`, `/status`,
  `/rfid/*`, `/history`, `/audit`, `/images/{id}`) with a background serial
  listener thread bridging the ESP32 over USB.
- **SQLite persistence** — three-table schema (`images`, `rfid_cards`,
  `audit_logs`) in WAL mode for concurrent read/write safety.
- **Optional Supabase cloud storage mirroring** — original and watermarked
  files are optionally mirrored to cloud object storage when credentials are
  present; the system silently falls back to local-only storage otherwise.
- **Next.js/React frontend** — single-page workstation application with six
  functional tabs: Workspace, Gallery, History, RFID Mgmt, Audit Log, System.
- **Fail-safe SYSTEM LOCKED overlay** — the entire UI is gated behind a
  full-screen lock screen until a successful RFID authentication event.
- **Software-side RFID override** — cards registered via the RFID Management
  UI are recognised immediately without needing the ESP32 firmware reflashed.
- **Full audit logging** — every upload, verification, card registration/
  removal, and deletion is recorded with a timestamp and (where applicable)
  RFID UID.
- **Tamper detection** — pixel-level diff comparison (`detect_tampering`) in
  addition to watermark-presence verification.

### Fixed
- **Embedding loop truncation bug** — the original embed loop only broke the
  inner column loop when the payload was exhausted, silently truncating
  payloads on images narrower than ~310px. Fixed with a `done` flag that
  breaks both loops (`watermark_engine.py` v2).
- **IDCT clipping from zero-padding** — padding undersized images with black
  (0) caused inverse-DCT rounding errors that corrupted the embedded
  coefficient on round-trip through `uint8`. Fixed by padding with mid-grey
  (128) instead.
- **Lossy re-encoding corruption** — `/upload` now always saves the
  watermarked output as PNG regardless of input format, since JPEG/WEBP
  re-quantize pixel values on save and silently corrupt DCT coefficients.
- **Serial reconnect resilience** — the serial listener now auto-retries
  every 3 seconds on disconnect without requiring a backend restart.
- **Newly-registered card recognition** — DENY events for UIDs registered in
  the database (but not yet known to the firmware's hard-coded list) are now
  re-checked and treated as a software-level AUTH override.

### Changed
- Migrated from FastAPI's deprecated `@app.on_event` startup/shutdown hooks
  to the `lifespan` context manager pattern.
- Hardware platform migrated from Arduino Uno (Semester 7 demo) to
  ESP32-WROOM-32D for native SPI/I²C support and higher clock speed.

---

## [0.2.0] — 2025 — "Project Stage-I (Semester 7)"

### Added
- Comparative analysis of watermarking techniques (LSB, DCT, DWT, SVD,
  hybrid DWT-SVD, ROI-based, reversible).
- First hardware demonstration: Arduino Uno + 16×2 LCD + two push buttons
  (verify/tamper simulation) + status LEDs.

### Known Limitations (carried forward and resolved in v1.0.0)
- Hardware demo was not connected to the actual watermarking pipeline.
- No access control or identity concept in the hardware demo.

---

## [0.1.0] — 2025 — "Mini Project (Semester 6)"

### Added
- Initial software-only LSB watermarking study in Python (Google Colab).
- PSNR/SSIM-based imperceptibility evaluation.
- Payload: physician name, patient ID, location, date, time embedded via
  least-significant-bit substitution.

### Known Limitations (carried forward and resolved in v1.0.0)
- LSB watermarking fragile to compression/resizing.
- No real authentication mechanism — metadata typed manually.

---

[1.0.0]: https://github.com/your-org/authx/releases/tag/v1.0.0
