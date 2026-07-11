# Future Scope

AuthX is deliberately scoped as a **single-workstation prototype** — this
keeps the RFID authorisation list small and auditable while still
demonstrating every mechanism a larger deployment would need. This document
outlines the concrete next steps identified during development and testing
that would extend the prototype toward a hardened, production-oriented
system.

---

## ☁️ Cloud Deployment

The backend currently runs on a developer laptop with only a USB connection
to the ESP32. A cloud-hosted deployment would involve:

- Containerising the FastAPI backend (Docker) for deployment to a managed
  service (e.g. Render, Railway, AWS ECS, or Azure Container Apps).
- Separating the hardware bridge into its own lightweight edge process (still
  running on-premises near the ESP32) that forwards RFID events to the cloud
  backend over an authenticated API, rather than requiring the full backend
  to run on the same machine as the USB connection.
- Adding a reverse proxy (e.g. Nginx or a managed load balancer) with TLS
  termination — the current CORS configuration (`localhost:3000` only) and
  plain-HTTP default are appropriate only for local development; see
  [SECURITY.md](./SECURITY.md).

## 🗄️ PostgreSQL Migration

SQLite (WAL mode) comfortably serves a single-workstation prototype, but a
multi-workstation or cloud deployment would benefit from PostgreSQL:

- Native support for concurrent writers across multiple backend instances
  (SQLite's WAL mode handles one writer well, but doesn't scale to many
  processes writing simultaneously the way Postgres does).
- Row-level security policies to scope `images`/`audit_logs` access per
  workstation or department in a multi-site deployment.
- Migration path: the current schema (`images`, `rfid_cards`, `audit_logs`)
  translates directly to Postgres tables with minimal changes — `database.py`
  would move from `sqlite3` to an async driver (e.g. `asyncpg` or
  `SQLAlchemy` with an async engine).

## ☁️ Cloud Storage (Expansion)

The existing Supabase Storage adapter (`cloud_storage.py`) is a first step.
Future expansion includes:

- Support for additional providers (AWS S3, Azure Blob Storage, Google Cloud
  Storage) behind the same `upload_original()`/`upload_watermarked()`
  interface, selected via configuration.
- Signed, time-limited URLs instead of public bucket URLs, for images that
  should not be indefinitely publicly accessible.
- Automatic lifecycle policies (e.g. archiving watermarked images older than
  a configurable retention period).

## 🤖 AI-Based / Adaptive Watermarking

The current DCT/QIM scheme embeds at a fixed coefficient position and target
magnitude for every image. A learned, content-adaptive approach — noted in
the project's literature survey but not pursued in this implementation due to
its data and compute requirements — would:

- Use a neural network to decide **where** and **how strongly** to embed the
  watermark based on local image content (e.g. avoiding regions with fine
  diagnostic detail more aggressively than uniform background).
- Potentially improve robustness to mild, legitimate re-processing (e.g.
  contrast normalisation) while remaining imperceptible.
- Require a labelled training dataset of medical images and a defined
  robustness/imperceptibility trade-off curve to tune against.

## ⛓️ Blockchain Integration

For deployments requiring an immutable, third-party-verifiable audit trail
beyond a local SQLite `audit_logs` table:

- Anchor each image's SHA-256 hash (already computed at embed time) to a
  permissioned or public blockchain, creating a timestamped, tamper-evident
  record independent of the hospital's own database.
- This would complement, not replace, the existing watermark — the
  watermark proves *what* the image contains and *who* created it; a
  blockchain anchor would additionally prove *when* that hash was first
  recorded, without needing to trust the hospital's local clock or database.

## 🏥 DICOM Support

The current pipeline treats every image as a plain raster file (PNG/JPEG/BMP).
Native DICOM support would:

- Parse and preserve existing DICOM tags (patient ID, study UID, modality,
  acquisition parameters) rather than requiring metadata to be re-entered
  manually in the upload form.
- Embed the AuthX watermark into the DICOM pixel data specifically, while
  leaving the DICOM header/tag structure intact and cross-referenced.
- Integrate with a PACS (Picture Archiving and Communication System) via the
  DICOM network protocol (C-STORE, C-FIND) instead of a manual file upload.

## 📱 Mobile Application

A lightweight mobile companion app would let any clinician verify an image's
watermark directly from a phone camera or gallery, without needing access to
the full workstation:

- Camera-based capture of a displayed or printed image, with on-device or
  API-backed watermark extraction.
- Push notifications for audit events relevant to a specific physician.
- A simplified "scan to verify" flow reusing the existing `/verify` endpoint.

## 📡 IoT Cloud Communication

The ESP32 currently communicates with the backend exclusively over USB
serial. A cloud-connected variant would:

- Use the ESP32's built-in Wi-Fi (present in the WROOM-32D module but unused
  in the current design) to communicate with the backend over MQTT or HTTPS,
  removing the USB tether entirely.
- Enable the firmware to query the backend's authorised-card list **live**,
  rather than relying on a small compiled-in list with the software-side
  override described in [SOFTWARE.md](./SOFTWARE.md#serial-listener) — new
  registrations would take effect on the hardware itself immediately.
- Support multiple ESP32 units (one per workstation/imaging room) reporting
  to a shared backend, laying the groundwork for multi-workstation
  federation.

---

## Additional Items (from the Project Report's Conclusion)

- **Cryptographically-secure RFID** — migrate from basic Mifare Classic UIDs
  to cryptographic tags (e.g. DESFire, or challenge-response protocols) to
  remove the UID-cloning weakness documented in [SECURITY.md](./SECURITY.md).
- **Reversible / ROI-aware watermarking** — embed only in a Region of
  Non-Interest, or use a reversible scheme, so the original image can be
  exactly reconstructed after verification, and so certain legitimate
  re-encodings don't produce a false `TAMPERED` result.
- **Server-authoritative firmware** — described above under IoT Cloud
  Communication.
- **Multi-workstation federation** — extending the single-workstation design
  to a networked deployment across several imaging rooms sharing one central
  database and audit trail.
- **Formal cryptographic signing** — layering a digital signature (e.g.
  based on the SHA-256 fingerprint already computed for every image) on top
  of the watermark for an additional, independently-verifiable authenticity
  guarantee.

---

## Prioritisation

If continuing this project, the recommended order of investment — highest
security/robustness return relative to implementation effort first — is:

1. **Cryptographically-secure RFID** (removes the most cited security
   limitation with a comparatively contained hardware/firmware change)
2. **Server-authoritative firmware** (closes the current software-override
   dependency, and is a prerequisite for genuinely multi-workstation setups)
3. **ROI-aware / reversible watermarking** (directly addresses the false-
   `TAMPERED`-on-legitimate-re-encode limitation noted in testing)
4. **PostgreSQL migration + cloud deployment** (needed once more than one
   workstation is in play)
5. **DICOM support, blockchain anchoring, mobile app, AI-based watermarking**
   (valuable, but each is a substantial project in its own right)
