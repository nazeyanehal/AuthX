# Project Structure

This document explains every folder and important file in the AuthX repository.

```
AuthX/
├── hardware/
├── backend/
├── frontend/
├── assets/
├── docs/
├── README.md
├── LICENSE
├── CONTRIBUTING.md
├── CODE_OF_CONDUCT.md
├── SECURITY.md
├── CHANGELOG.md
├── RELEASE_NOTES.md
├── PROJECT_STRUCTURE.md   ← you are here
├── HARDWARE.md
├── SOFTWARE.md
├── API_DOCUMENTATION.md
├── ARCHITECTURE.md
├── INSTALLATION.md
├── DEMO.md
├── TROUBLESHOOTING.md
├── FUTURE_SCOPE.md
├── CREDITS.md
└── .gitignore
```

---

## `hardware/`

Contains the ESP32 firmware source.

```
hardware/
└── authx/
    └── authx.ino
```

| File | Purpose |
|---|---|
| `authx/authx.ino` | Complete Arduino sketch for the ESP32. Handles RFID polling (MFRC522 over SPI), OLED display (SSD1306 over I²C), DS3231 RTC reads/writes, LED and buzzer feedback, and the serial protocol to/from the FastAPI backend. See [HARDWARE.md](./HARDWARE.md) for the full firmware event-loop description. |

The `.ino` filename must match its containing folder name (`authx/authx.ino`) —
this is a requirement of the Arduino IDE's sketch format.

---

## `backend/`

The FastAPI application — the system's centre of gravity, bridging the hardware
layer to the frontend and hosting the watermark engine and database.

```
backend/
├── app.py                 # FastAPI app: REST routes, lifespan startup/shutdown
├── database.py             # SQLite schema + CRUD helpers
├── watermark_engine.py     # DCT/QIM embed / extract / tamper-detect
├── serial_listener.py      # Background thread: ESP32 ↔ backend serial bridge
├── cloud_storage.py         # Optional Supabase Storage adapter
├── requirements.txt         # Python dependencies (pinned versions)
├── .env.example              # Template for optional environment variables
├── uploads/                  # Original uploaded images (runtime, git-ignored)
├── watermarked/               # Watermarked PNG output (runtime, git-ignored)
└── extracted/                  # Images submitted for verification (runtime, git-ignored)
```

| File | Purpose |
|---|---|
| `app.py` | Defines all REST endpoints (`/upload`, `/verify`, `/status`, `/rfid/*`, `/history`, `/audit`, `/images/{id}`), mounts static file directories for serving images, and manages the FastAPI `lifespan` startup (DB init, RFID card reload, serial listener start). See [API_DOCUMENTATION.md](./API_DOCUMENTATION.md). |
| `database.py` | SQLite connection helper (WAL mode) and all CRUD functions for the three tables: `images`, `rfid_cards`, `audit_logs`. Seeds the primary demonstration card on first run. |
| `watermark_engine.py` | The core algorithmic module: `embed_watermark()`, `extract_watermark()`, `verify_watermark()`, and `detect_tampering()`. Implements DCT/QIM embedding on 8×8 pixel blocks. See [SOFTWARE.md](./SOFTWARE.md). |
| `serial_listener.py` | Runs as a daemon thread; auto-detects the ESP32's serial port, parses `AUTH`/`DENY`/`READY` lines into a shared `rfid_state` dict, and exposes `send_command()` for backend→firmware messages (`SET_TIME`, `WM_NOTIFY`). |
| `cloud_storage.py` | Thin wrapper around the Supabase Storage REST API. No-ops silently if `SUPABASE_URL`/`SUPABASE_KEY` are not set — local storage always works standalone. |
| `requirements.txt` | Pinned Python dependencies, verified against Python 3.14 with pre-built wheels (no compiler required). |
| `.env.example` | Documents the optional environment variables (`SUPABASE_URL`, `SUPABASE_KEY`, `SERIAL_PORT`). Copy to `.env` to use. |
| `uploads/`, `watermarked/`, `extracted/` | Created automatically on backend startup if missing. Populated at runtime; excluded from version control via `.gitignore` (only `.gitkeep` placeholders are tracked). |

---

## `frontend/`

The Next.js single-page workstation application.

```
frontend/
├── src/app/
│   ├── page.tsx        # The entire application UI (all 6 tabs + lock overlay)
│   ├── layout.tsx       # Root layout, global metadata
│   └── globals.css      # Tailwind base styles + custom CSS variables
├── package.json
├── next.config.js
├── tailwind.config.js
├── postcss.config.js
└── tsconfig.json
```

| File | Purpose |
|---|---|
| `src/app/page.tsx` | The complete workstation UI as one component tree: the `SYSTEM LOCKED` overlay, hardware status panel, and six tabs (Workspace, Gallery, History, RFID Mgmt, Audit Log, System). Polls `/rfid/status` and `/status` on an interval to stay live-synced with the hardware and backend. |
| `src/app/layout.tsx` | Next.js root layout — page metadata, font loading, global providers. |
| `src/app/globals.css` | Tailwind directives plus the dark "clinical cyberpunk" color palette used throughout the UI. |
| `package.json` | Frontend dependencies: Next.js 14, React 18, TypeScript 5, Tailwind CSS 3. |

---

## `assets/`

Static images used by the documentation (README, docs/*.md). Not part of the
running application — purely for GitHub presentation.

```
assets/
├── architecture/   # System architecture, DFD, ER diagram, sequence & activity diagrams
├── hardware/        # Circuit diagram + assembled prototype + OLED state photos
├── screenshots/       # UI screenshots, one per module/tab
└── diagrams/           # Reserved for additional exported diagrams
```

---

## `docs/`

Extended documentation, organised by concern, complementing the top-level
`*.md` files with a more narrative/tutorial style.

```
docs/
├── architecture.md   # Deep dive into the 3-layer architecture
├── workflow.md         # End-to-end system and user workflows
├── hardware.md           # Hardware design rationale and assembly notes
├── software.md             # Software module breakdown
└── images.md                 # Full screenshot/diagram catalogue with captions
```

---

## Top-Level Documentation Files

| File | Purpose |
|---|---|
| `README.md` | Main entry point — project overview, features, architecture, install/usage guides, screenshots. |
| `LICENSE` | All Rights Reserved license text and copyright registration reference. |
| `CONTRIBUTING.md` | How to report bugs, suggest features, and submit pull requests. |
| `CODE_OF_CONDUCT.md` | Community behaviour standards (Contributor Covenant-based). |
| `SECURITY.md` | Vulnerability disclosure process and known security limitations. |
| `CHANGELOG.md` | Itemised version history across all three project semesters. |
| `RELEASE_NOTES.md` | Human-readable release summary for v1.0.0. |
| `PROJECT_STRUCTURE.md` | This file. |
| `HARDWARE.md` | Full hardware component list, wiring, and firmware behaviour. |
| `SOFTWARE.md` | Full software module breakdown: frontend, backend, database, watermark engine. |
| `API_DOCUMENTATION.md` | Every REST endpoint with request/response examples. |
| `ARCHITECTURE.md` | Complete system architecture (hardware + software) with diagrams. |
| `INSTALLATION.md` | Step-by-step Windows installation walkthrough. |
| `DEMO.md` | How to demonstrate AuthX live (e.g. during a presentation or interview). |
| `TROUBLESHOOTING.md` | Common issues and their fixes. |
| `FUTURE_SCOPE.md` | Planned extensions: cloud deployment, PostgreSQL, AI watermarking, blockchain, DICOM, mobile app, IoT cloud comms. |
| `CREDITS.md` | Team members, supervisor, and acknowledgements. |
| `.gitignore` | Ignore rules for Python, Node.js/Next.js, and Arduino build artifacts. |
