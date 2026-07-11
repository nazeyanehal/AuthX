<div align="center">

# 🔐 AuthX

### Intelligent Medical Image Authentication & Copyright Protection System
**Invisible Watermarking (DCT/QIM) + RFID/IoT Hardware Authentication**

[![Python](https://img.shields.io/badge/Python-3.14-3776AB?style=flat-square&logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.139-009688?style=flat-square&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![Next.js](https://img.shields.io/badge/Next.js-14-000000?style=flat-square&logo=next.js&logoColor=white)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![ESP32](https://img.shields.io/badge/ESP32-WROOM--32D-E7352C?style=flat-square&logo=espressif&logoColor=white)](https://www.espressif.com/)
[![OpenCV](https://img.shields.io/badge/OpenCV-5.0-5C3EE8?style=flat-square&logo=opencv&logoColor=white)](https://opencv.org/)
[![SQLite](https://img.shields.io/badge/SQLite-WAL_mode-003B57?style=flat-square&logo=sqlite&logoColor=white)](https://www.sqlite.org/)
[![License: Proprietary](https://img.shields.io/badge/License-All_Rights_Reserved-red?style=flat-square)](./LICENSE)
[![Copyright Filed](https://img.shields.io/badge/Copyright-Diary_No._SW--31967%2F2026--CO-blueviolet?style=flat-square)](#-copyright--intellectual-property)

**A single-workstation prototype that ties a physical RFID authentication event directly into an invisible image watermark — so the proof of who captured a medical image travels inside the file itself.**

[Overview](#-overview) • [Features](#-key-features) • [Architecture](#-software-architecture) • [Installation](#-installation-guide) • [Usage](#-usage-guide) • [Screenshots](#-screenshots) • [Docs](./docs)

</div>

---

## 📖 Overview

Medical images routinely leave the acquisition workstation as plain, unauthenticated raster files — no embedded proof of who captured them, which patient they belong to, or whether the pixels have been altered since capture.

**AuthX** closes this gap at the exact moment it matters: an ESP32-based RFID reader gates the imaging workstation itself, and the instant a registered physician is authenticated, their identity — together with patient metadata and a hardware-sourced real-time-clock timestamp — is embedded **invisibly** inside the uploaded image using a **DCT/QIM (Discrete Cosine Transform / Quantization Index Modulation)** watermarking scheme. A companion extraction module later recovers this payload from any submitted image and classifies it as **`AUTHENTIC`** or **`TAMPERED`**, with every action logged to a persistent audit trail.

> Built as a final year B.Tech (Electronics & Communication Engineering) project at **RCC Institute of Information Technology** (MAKAUT), evolving over three semesters from a software-only watermarking study into a fully integrated hardware + full-stack web application.

---

## 💡 Motivation

Hospitals and diagnostic centres routinely face three problems that ordinary file management does not solve:

| Problem | AuthX's Answer |
|---|---|
| **Unrestricted access** — anyone at an idle workstation can upload/forward patient images | RFID hardware gate (ESP32 + MFRC522) — no registered card, no access |
| **No embedded proof of origin** — filenames and folders are trivially editable | Physician identity + patient metadata embedded invisibly *inside the pixel data itself* |
| **No tamper evidence** — no way to tell if a file was edited after capture | Watermark extraction classifies any submitted image as `AUTHENTIC` or `TAMPERED` |

---

## ✨ Key Features

- 🪪 **RFID-gated workstation access** — ESP32 + MFRC522 reader; only registered physician cards unlock the interface
- 🕒 **Hardware-sourced timestamps** — a battery-backed DS3231 RTC timestamps every authentication event, independent of the host PC clock
- 🖼️ **Invisible DCT/QIM watermarking** — physician, patient metadata, and timestamp embedded into mid-frequency DCT coefficients with zero visible distortion
- 🔍 **One-click verification** — any image can be checked and classified as `AUTHENTIC` (with full recovered metadata) or `TAMPERED`
- 🧾 **Full audit trail** — every upload, verification, card registration, and deletion is logged with timestamp and RFID UID
- 🖥️ **Six-tab workstation UI** — Workspace, Gallery, History, RFID Management, Audit Log, System Status
- 🔌 **Resilient serial bridge** — auto-detects the ESP32's USB port and auto-reconnects on disconnection, no backend restart needed
- ☁️ **Optional cloud mirroring** — Supabase Storage integration that no-ops gracefully when not configured
- 🔒 **Fail-safe by design** — the entire UI is gated behind a `SYSTEM LOCKED` overlay until hardware authentication succeeds

---

## 🔧 Hardware Overview

| Component | Role |
|---|---|
| **ESP32-WROOM-32D** | Main microcontroller — SPI, I²C, serial bridge to backend |
| **MFRC522 (RC522)** | 13.56 MHz RFID reader — reads physician card UID over SPI |
| **DS3231** | Battery-backed I²C real-time clock — hardware-sourced timestamps |
| **SSD1306 OLED (128×64)** | Live status display — boot splash, idle prompt, auth/deny result |
| **Green / Red LEDs + Active Buzzer** | Immediate authorised / denied feedback, glanceable from across a room |
| **13.56 MHz Mifare tags** | One authorised card (blue keychain) + one unregistered card (white, for negative testing) |

Full pin mapping, wiring, and assembly photos are in **[HARDWARE.md](./HARDWARE.md)**.

<p align="center">
  <img src="./assets/hardware/fig6.1_circuit_diagram.png" width="640" alt="AuthX circuit diagram — ESP32, RC522, DS3231, OLED, LEDs, buzzer"/>
  <br><em>Circuit diagram — ESP32, RC522, DS3231, OLED, LEDs and buzzer</em>
</p>

---

## 🏗️ Software Architecture

AuthX follows a **three-layer architecture** — hardware, application, presentation — connected by a USB serial link (ESP32 ↔ backend) and an HTTP/REST link (backend ↔ frontend).

```mermaid
graph LR
    subgraph HW["🔩 HARDWARE LAYER"]
        A1[ESP32 + RC522 RFID]
        A2[DS3231 RTC]
        A3[SSD1306 OLED]
        A4[LEDs / Buzzer]
    end

    subgraph APP["⚙️ APPLICATION LAYER — FastAPI"]
        B1[Serial Listener Thread]
        B2[DCT/QIM Watermark Engine]
        B3[REST API]
    end

    subgraph DATA["🗄️ DATA LAYER"]
        C1[(SQLite<br/>images / rfid_cards / audit_logs)]
        C2[(Supabase<br/>optional cloud mirror)]
    end

    subgraph UI["🖥️ PRESENTATION LAYER — Next.js"]
        D1[Workspace / Gallery / History]
        D2[RFID Mgmt / Audit / System]
    end

    HW <-->|USB Serial 115200 baud| B1
    B1 --> B3
    B2 --> B3
    B3 <-->|CRUD| C1
    B3 -.->|async mirror| C2
    B3 <-->|REST / JSON| UI
```

See **[ARCHITECTURE.md](./ARCHITECTURE.md)** and **[docs/architecture.md](./docs/architecture.md)** for the full breakdown.

---

## 🛠️ Technologies Used

| Layer | Stack |
|---|---|
| **Firmware** | C++ (Arduino core for ESP32), MFRC522, Adafruit SSD1306/GFX, RTClib |
| **Backend** | Python 3.14, FastAPI, Uvicorn, OpenCV (`cv2`), NumPy, Pillow, PySerial |
| **Database** | SQLite3 (WAL mode) |
| **Cloud (optional)** | Supabase Storage (REST via `httpx`) |
| **Frontend** | Next.js 14, React 18, TypeScript 5, Tailwind CSS |
| **Tooling** | Node.js/npm, Arduino IDE, Git |

---

## 🔄 System Workflow

```mermaid
flowchart TD
    START([Doctor approaches workstation]) --> SCAN[Scan RFID card on MFRC522]
    SCAN --> CHECK{UID authorised?}
    CHECK -->|No| DENY[🔴 ACCESS DENIED<br/>Red LED + buzzer + OLED]
    CHECK -->|Yes| GRANT[🟢 ACCESS GRANTED<br/>Green LED + OLED]
    DENY --> LOCK[Frontend stays SYSTEM LOCKED]
    GRANT --> UNLOCK[Backend unlocks Workspace tab]
    UNLOCK --> UPLOAD[Doctor uploads image + patient metadata]
    UPLOAD --> EMBED[DCT/QIM engine embeds invisible watermark]
    EMBED --> SAVE[(Save PNG + SQLite record + optional cloud)]
    SAVE --> VERIFY[Verifier later uploads image to check authenticity]
    VERIFY --> DECODE{Watermark decodes successfully?}
    DECODE -->|Yes| AUTH[✅ AUTHENTIC — metadata displayed]
    DECODE -->|No| TAMP[❌ TAMPERED / INVALID]
    AUTH --> LOG[Event written to Audit Log]
    TAMP --> LOG
    LOCK --> LOG
```

---

## 📁 Project Structure

```
AuthX/
├── hardware/
│   └── authx/
│       └── authx.ino              # ESP32 firmware (RFID + OLED + RTC + LEDs + buzzer)
├── backend/
│   ├── app.py                     # FastAPI application & REST routes
│   ├── database.py                # SQLite schema + CRUD helpers
│   ├── watermark_engine.py        # DCT/QIM embed / extract / tamper-detect
│   ├── serial_listener.py         # Background thread bridging ESP32 ↔ backend
│   ├── cloud_storage.py           # Optional Supabase Storage adapter
│   ├── requirements.txt
│   ├── .env.example
│   ├── uploads/                   # Original images (runtime, git-ignored)
│   ├── watermarked/               # Watermarked PNGs (runtime, git-ignored)
│   └── extracted/                 # Verification uploads (runtime, git-ignored)
├── frontend/
│   ├── src/app/
│   │   ├── page.tsx               # Single-page workstation UI (6 tabs)
│   │   ├── layout.tsx
│   │   └── globals.css
│   ├── package.json
│   ├── next.config.js
│   ├── tailwind.config.js
│   └── tsconfig.json
├── assets/
│   ├── architecture/              # System/DFD/ER/sequence/activity diagrams
│   ├── hardware/                  # Circuit diagram & assembled prototype photos
│   └── screenshots/               # UI screenshots, module by module
├── docs/
│   ├── architecture.md
│   ├── workflow.md
│   ├── hardware.md
│   ├── software.md
│   └── images.md
├── README.md
├── LICENSE
├── CONTRIBUTING.md
├── CODE_OF_CONDUCT.md
├── SECURITY.md
├── CHANGELOG.md
├── RELEASE_NOTES.md
├── PROJECT_STRUCTURE.md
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

Full folder-by-folder explanation: **[PROJECT_STRUCTURE.md](./PROJECT_STRUCTURE.md)**.

---

## 🚀 Installation Guide

> Full step-by-step Windows walkthrough: **[INSTALLATION.md](./INSTALLATION.md)**

### 1️⃣ Hardware (ESP32 Firmware)

```text
1. Open Arduino IDE → File → Open → hardware/authx/authx.ino
2. Tools → Manage Libraries → install:
     MFRC522 (GithubCommunity), Adafruit SSD1306, Adafruit GFX, RTClib (Adafruit)
3. Tools → Board → ESP32 Dev Module
4. Tools → Port → select the ESP32's COM/tty port
5. Click Upload
6. Open Serial Monitor @ 115200 baud to confirm "READY"
```

### 2️⃣ Backend (FastAPI)

```bash
cd backend
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
uvicorn app:app --reload --host 0.0.0.0 --port 8000
```

Backend: `http://localhost:8000` · Interactive API docs: `http://localhost:8000/docs`

### 3️⃣ Frontend (Next.js)

```bash
cd frontend
npm install
npm run dev
```

Frontend: `http://localhost:3000`

---

## 📘 Usage Guide

1. **Scan an authorised RFID card** on the RC522 reader → workstation unlocks
2. **Upload a medical image** (X-ray/MRI/CT/any raster image) in the **Workspace** tab
3. **Fill patient metadata** — patient ID, name, age, gender, diagnosis, notes (physician auto-filled from the RFID session)
4. Click **Upload & Embed Watermark** → original vs. watermarked comparison appears, visually identical
5. **Download** the watermarked PNG, or send it straight to **Verification**
6. Any file can be dropped into **Verify Watermark** → returns `AUTHENTIC` (with recovered metadata) or `TAMPERED`
7. Browse **Gallery** / **History** for past images, **RFID Mgmt** to register new cards, **Audit Log** for the full event trail, and **System** for live subsystem health

---

## ⚡ Hardware Setup

```
RC522 RFID   →  SDA→GPIO5   SCK→GPIO18  MOSI→GPIO23  MISO→GPIO19  RST→GPIO4
OLED SSD1306 →  SDA→GPIO21  SCL→GPIO22   (I²C, shared with RTC)
DS3231 RTC   →  SDA→GPIO21  SCL→GPIO22
Green LED    →  GPIO26 (+220Ω)     Red LED   →  GPIO27 (+220Ω)
Active Buzzer→  GPIO25
```

<p align="center">
  <img src="./assets/hardware/fig6.2_assembled_prototype.png" width="420" alt="Assembled AuthX prototype on breadboard"/>
  <img src="./assets/hardware/fig6.3_rfid_tags.png" width="420" alt="RC522 with authorised and unregistered RFID tags"/>
</p>

Full wiring table, component rationale, and firmware event loop: **[HARDWARE.md](./HARDWARE.md)**

---

## 🖼️ Watermarking Process

AuthX embeds the payload `AUTHX|<JSON metadata>` into a single **mid-frequency DCT coefficient** (`[4][4]`) of every 8×8 pixel block, using **Quantization Index Modulation** — the coefficient is forced to one of two fixed target magnitudes (`100.0` → bit `0`, `150.0` → bit `1`), then reconstructed via inverse DCT. The result is saved as a lossless PNG (JPEG/WEBP re-quantize on save and would corrupt the coefficients).

```mermaid
flowchart LR
    A[Load image, convert grayscale] --> B["Build payload:<br/>AUTHX| + JSON metadata"]
    B --> C{Enough 8×8 blocks<br/>for payload?}
    C -->|No| D[Pad with mid-grey 128 border]
    C -->|Yes| E[Divide into 8×8 blocks]
    D --> E
    E --> F[Apply DCT to each block]
    F --> G["Quantize coeff [4][4]<br/>to QIM target (100 / 150)"]
    G --> H[Inverse DCT, clip 0–255]
    H --> I{All bits embedded?}
    I -->|No| F
    I -->|Yes| J[Save watermarked PNG + SHA-256 hash]
```

Full algorithm, pseudocode, and known implementation pitfalls: **[SOFTWARE.md](./SOFTWARE.md)**

---

## 📡 RFID Authentication Workflow

```mermaid
sequenceDiagram
    participant D as Doctor
    participant E as ESP32 Firmware
    participant B as FastAPI Backend
    participant F as Next.js Frontend

    D->>E: Scan RFID card
    E->>E: Read UID via SPI, fetch DS3231 timestamp
    alt UID authorised
        E->>B: AUTH,<uid>,<name>,<date>,<time>
        B->>F: authenticated = true (poll /rfid/status)
        F->>D: Workspace unlocked
    else UID not recognised
        E->>B: DENY,<uid>,<date>,<time>
        B->>B: Re-check UID against DB (software override)
        B->>F: authenticated = false / deny_uid set
        F->>D: ACCESS DENIED overlay
    end
```

---

## 📸 Screenshots

### Authentication & Workstation

<p align="center">
  <img src="./assets/screenshots/fig9.1_system_locked.png" width="410" alt="System Locked overlay"/>
  <img src="./assets/screenshots/fig9.2_access_denied.png" width="410" alt="Access Denied overlay"/>
</p>
<p align="center"><em>Left: fail-safe SYSTEM LOCKED gate · Right: ACCESS DENIED for an unregistered card</em></p>

<p align="center">
  <img src="./assets/screenshots/fig9.3_hardware_status_upload.png" width="410" alt="Authenticated workspace with hardware status"/>
  <img src="./assets/screenshots/fig9.5_upload_xray_loaded.png" width="410" alt="Upload panel with wrist X-ray loaded"/>
</p>
<p align="center"><em>Left: live hardware status after successful RFID auth · Right: image upload with patient metadata form</em></p>

### Watermarking & Verification

<p align="center">
  <img src="./assets/screenshots/fig9.6_watermark_result.png" width="410" alt="Watermark result panel"/>
  <img src="./assets/screenshots/fig9.7_verification_authentic.png" width="410" alt="AUTHENTIC verification result"/>
</p>
<p align="center"><em>Left: original vs. watermarked comparison and embedded payload · Right: AUTHENTIC verdict with recovered metadata</em></p>

### Data & Audit Modules

<p align="center">
  <img src="./assets/screenshots/fig9.8_gallery.png" width="270" alt="Gallery tab"/>
  <img src="./assets/screenshots/fig9.9_history.png" width="270" alt="History tab"/>
  <img src="./assets/screenshots/fig9.10_rfid_management.png" width="270" alt="RFID Management tab"/>
</p>
<p align="center">
  <img src="./assets/screenshots/fig9.11_audit_log.png" width="410" alt="Audit Log tab"/>
  <img src="./assets/screenshots/fig9.12_system_status.png" width="410" alt="System Status tab"/>
</p>

### Hardware in Action

<p align="center">
  <img src="./assets/hardware/fig6.4_oled_boot_splash.png" width="270" alt="OLED boot splash"/>
  <img src="./assets/hardware/fig6.6_oled_authorised.png" width="270" alt="OLED authorised scan result"/>
  <img src="./assets/hardware/fig6.7_oled_denied.png" width="270" alt="OLED denied scan result"/>
</p>

More screenshots, organised by module, are catalogued in **[docs/images.md](./docs/images.md)**.

---

## 🔮 Future Scope

- 🔐 Migrate to cryptographically-secure RFID tags (e.g. DESFire) to remove UID-cloning risk
- ♻️ Reversible / ROI-aware watermarking so legitimate re-encodes don't produce a false `TAMPERED` verdict
- 🏥 Native DICOM tag/metadata integration
- 📡 Server-authoritative firmware — ESP32 queries the backend's authorised list live over Wi-Fi
- 🌐 Multi-workstation federation across a shared central database
- ✍️ Formal cryptographic signing layered on top of the existing SHA-256 fingerprint
- 📱 Lightweight mobile verification app for on-the-spot authenticity checks

Full detail: **[FUTURE_SCOPE.md](./FUTURE_SCOPE.md)**

---

## 👥 Contributors

| Name | Role |
|---|---|
| **Nazeya Nehal** | Project Lead — Backend, Watermark Engine, Frontend, Hardware Integration |
| **Sohini Kundu** | Hardware Design, Testing & Validation |
| **Nisha Vidyarthi** | Documentation, Literature Survey, Testing |

**Supervisor:** Dr. Abhishek Basu, Assistant Professor, Dept. of ECE, RCC Institute of Information Technology
**Department Head:** Dr. Pampa Debnath, HOD, Dept. of ECE

Contribution guidelines: **[CONTRIBUTING.md](./CONTRIBUTING.md)**

---

## 📄 License

This project is released under an **All Rights Reserved** license — see **[LICENSE](./LICENSE)** for full terms. It is shared publicly for portfolio, academic reference, and demonstration purposes; reuse, modification, and redistribution require prior written permission from the authors.

---

## © Copyright & Intellectual Property

**AuthX — Intelligent Medical Image Authentication and Copyright Protection System using Invisible Watermarking and IoT** is an original work of the authors listed above.

> **Copyright Application Filed:** 09 July 2026
> **Diary Number:** SW-31967/2026-CO
> **Office:** Copyright Office, Government of India

All rights in the source code, documentation, hardware design, and associated creative works are reserved to the authors pending registration. See [LICENSE](./LICENSE) for details.

---

<div align="center">

**AuthX** — *tying identity to the image, at the moment it's created.*

</div>
