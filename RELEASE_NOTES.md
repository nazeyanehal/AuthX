# Release Notes

## 🚀 AuthX v1.0.0 — "Final Year Release"
**Release Date:** July 9, 2026

---

### Overview

This is the first complete, publicly-shared release of AuthX — the culmination of
a three-semester project that began as a software-only watermarking study and
evolved into a fully integrated hardware + full-stack web application. v1.0.0
represents backend `v3.0.0`, ESP32 firmware `v2.0`, and the system as documented
in the accompanying final year project report.

### Highlights

🪪 **Real hardware authentication** — no more push-button simulation. An actual
ESP32 + MFRC522 RFID reader gates the workstation, with a DS3231 hardware clock
timestamping every event.

🖼️ **Imperceptible, more robust watermarking** — the DCT/QIM scheme replaces the
original LSB approach, embedding physician identity and patient metadata into
DCT coefficients with zero perceptible change to diagnostic image content.

🖥️ **A real workstation, not a notebook** — the whole flow (upload → watermark →
verify → audit) now lives in a six-tab Next.js application talking to a FastAPI
backend, instead of a series of disconnected Colab cells.

🧾 **Full accountability** — every meaningful action (upload, verify, card
registration/removal, deletion) is written to a persistent audit trail.

### What's Inside

| Layer | Version | Notes |
|---|---|---|
| ESP32 Firmware | v2.0 | RFID + OLED + RTC + LEDs + buzzer, full serial protocol |
| Backend (FastAPI) | v3.0.0 | 11 REST endpoints, background serial listener, DCT/QIM engine |
| Frontend (Next.js) | v1.0.0 | 6-tab single-page workstation UI |
| Database Schema | v1 | `images`, `rfid_cards`, `audit_logs` (SQLite, WAL mode) |

### Testing Summary

Verified across unit, functional, hardware, integration, and end-to-end test
levels (see the project report, Chapter 10, for full detail):

- ✅ Authorised card accepted / unregistered card rejected — 100% pass rate
  across repeated trials
- ✅ Watermark imperceptible under normal viewing on hand/wrist/chest X-ray
  test images
- ✅ Full metadata round-trip (doctor, patient ID, name, age, gender,
  diagnosis, notes, date, time) recovered exactly on extraction
- ✅ Re-compressed / re-saved copies correctly classified as `TAMPERED`
- ✅ Serial auto-reconnect verified after USB disconnect/reconnect

### Known Limitations

- Single-workstation prototype; not evaluated under multi-user concurrent load
- Basic (non-cryptographic) RFID UIDs — see [SECURITY.md](./SECURITY.md)
- Watermark does not survive lossy re-compression or geometric transforms
  **by design** — this is treated as a correct `TAMPERED` classification, not
  a defect
- Firmware's authorised-card list is small and compiled-in; newly-registered
  cards work via a software-side override in the backend rather than being
  known to the firmware directly

See [FUTURE_SCOPE.md](./FUTURE_SCOPE.md) for the roadmap addressing these points.

### Upgrade Notes

This is the initial public release — no upgrade path applies. If migrating from
an internal Semester 6/7 prototype build, note that the watermark payload format
and database schema are **not** compatible with earlier LSB-based builds;
images watermarked with the Semester 6 mini-project code cannot be verified by
this release's extraction module, and vice versa.

### Acknowledgements

Built by Nazeya Nehal, Sohini Kundu, and Nisha Vidyarthi under the supervision
of Dr. Abhishek Basu, Department of Electronics & Communication Engineering,
RCC Institute of Information Technology (MAKAUT). See [CREDITS.md](./CREDITS.md)
for full acknowledgements.

---

For the complete, itemised list of changes, see [CHANGELOG.md](./CHANGELOG.md).
