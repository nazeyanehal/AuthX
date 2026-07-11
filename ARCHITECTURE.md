# Architecture

AuthX follows a **three-layer architecture** — hardware, application, and
presentation — connected by two distinct channels: a USB serial link between
the ESP32 hardware layer and the Python backend, and an HTTP/REST link between
the backend and the browser frontend.

---

## 1. System Architecture

```mermaid
graph TB
    subgraph "HARDWARE LAYER"
        ESP32[ESP32 + RC522 RFID]
        RTC[DS3231 RTC]
        OLED[SSD1306 OLED]
        LED[LED / Buzzer Feedback]
    end

    subgraph "APPLICATION LAYER — FastAPI Backend Python"
        SL[Serial Listener Thread]
        WM[DCT/QIM Watermark Engine<br/>OpenCV + Pillow]
        API[REST API — FastAPI]
    end

    subgraph "DATA LAYER"
        DB[(SQLite Database<br/>images · rfid_cards · audit_logs)]
        CLOUD[(Cloud Storage<br/>Supabase — optional)]
    end

    subgraph "PRESENTATION LAYER — Next.js + React + TypeScript"
        UI1[Workspace / Gallery / History]
        UI2[RFID Mgmt / Audit / System]
    end

    ESP32 -->|RFID scan events| SL
    RTC -->|timestamp| ESP32
    OLED -.->|status feedback| ESP32
    LED -.->|status feedback| ESP32

    SL -->|shared rfid_state| API
    WM -->|embed/extract| API
    API <-->|CRUD| DB
    API -.->|async upload| CLOUD

    API <-->|REST / JSON over HTTPS| UI1
    API <-->|REST / JSON over HTTPS| UI2
```

The hardware layer is solely responsible for the physical authentication
gesture: reading an RFID UID, checking it locally against a small hard-coded
list for immediate LED/OLED/buzzer feedback, and reporting the raw scan event
upstream over serial. The application layer is the system's centre of
gravity: a background serial-listener thread keeps a shared, thread-safe
`rfid_state` dictionary up to date, while REST endpoints expose that state,
the watermark engine, and the SQLite database to the frontend. The
presentation layer is a single-page Next.js application that polls the
authentication state, gates the workspace behind a lock screen, and provides
six functional tabs.

---

## 2. Data Flow Diagram (Level 1)

```mermaid
flowchart TD
    DOCTOR([Doctor — External Entity])
    VERIFIER([Verifier — External Entity])

    P1((1.0<br/>RFID Authentication))
    P2((2.0<br/>Watermark Embedding))
    P3((3.0<br/>Storage & Logging))
    P4((4.0<br/>Watermark Verification))
    P5((5.0<br/>Audit & Reporting))

    D1[(D1: rfid_cards)]
    D2[(D2: images)]
    D3[(D3: audit_logs)]
    D4[(D4: cloud storage — optional)]

    DOCTOR -->|RFID UID| P1
    P1 -->|lookup| D1
    P1 -->|session OK| P2
    DOCTOR -->|image + metadata| P2
    P2 -->|watermarked file| P3
    P3 -->|insert record| D2
    P3 -->|log event| D3
    P3 -.->|upload| D4

    VERIFIER -->|uploaded image| P4
    P4 -->|cross-check| D2
    P4 -->|result| VERIFIER
    P4 -->|log event| D3

    P5 -->|read logs| D3
    P5 -->|status / metadata| VERIFIER
```

---

## 3. Database Entity-Relationship Diagram

```mermaid
erDiagram
    IMAGES {
        int id PK
        text filename
        text wm_filename
        text timestamp
        text status
        text metadata "JSON"
        text image_hash
    }
    RFID_CARDS {
        int id PK
        text uid UK
        text doctor_name
        text status
        text registered
    }
    AUDIT_LOGS {
        int id PK
        text timestamp
        text event
        text detail
        text uid FK
    }

    RFID_CARDS ||--o{ IMAGES : "authenticated session creates"
    RFID_CARDS ||--o{ AUDIT_LOGS : "session generates"
```

`uid` in `audit_logs` is a soft reference (string match) to `rfid_cards.uid`,
not a formal foreign key constraint — this keeps audit records intact even if
a card is later removed.

---

## 4. Sequence Diagram — End-to-End Session

```mermaid
sequenceDiagram
    participant Doctor
    participant ESP32 as ESP32 Firmware
    participant Backend as FastAPI Backend
    participant DB as SQLite DB
    participant Frontend as Next.js Frontend

    Doctor->>ESP32: Scan RFID card
    ESP32->>Backend: AUTH,<uid>,<name>,<date>,<time>
    Backend->>Frontend: authenticated = true (poll /rfid/status)
    Doctor->>Frontend: Upload image + patient metadata
    Frontend->>Backend: POST /upload (multipart)
    Backend->>Backend: embed_watermark() [DCT/QIM]
    Backend->>DB: INSERT INTO images
    Backend->>Frontend: watermarked_url + metadata
    Doctor->>Frontend: Download / re-upload watermarked file
    Frontend->>Backend: POST /verify
    Backend->>Backend: verify_watermark() [extract + decode]
    Backend->>Frontend: status: AUTHENTIC / TAMPERED
```

---

## 5. Activity Diagram — Doctor Workstation Session (Swim-lane)

```mermaid
flowchart TD
    subgraph Doctor
        A1[Approach workstation]
        A2[Scan RFID card]
        A5[Select image, fill patient form]
        A6[Download watermarked image]
        A7[Upload image to Verify panel]
        A8[Review result: Authentic / Tampered]
    end

    subgraph "Hardware (ESP32)"
        H1[Read UID, cross-check list]
        H2[Drive OLED / LED / buzzer feedback]
    end

    subgraph "Software (Backend/Frontend)"
        S1[Unlock Workspace tab — session state]
        S2[Embed watermark, save + hash + log]
        S3[Extract & decode watermark, classify]
    end

    A1 --> A2 --> H1 --> H2 --> S1 --> A5 --> A6 --> A7 --> S3 --> A8
    A5 -.->|POST /upload| S2
    S2 -.-> A6
    A7 -.->|POST /verify| S3
```

---

## 6. Overall System Flowchart

```mermaid
flowchart TD
    START([START]) --> SCAN[Doctor scans RFID card on MFRC522 reader]
    SCAN --> CHECK{ESP32 verifies UID against<br/>locally stored authorised list}
    CHECK -->|No| DENIED[ACCESS DENIED<br/>Red LED + Buzzer]
    CHECK -->|Yes| GRANTED[ACCESS GRANTED<br/>Green LED + OLED]
    DENIED --> BACKEND
    GRANTED --> BACKEND[Backend receives AUTH event<br/>over Serial, unlocks Workspace tab]
    BACKEND --> UPLOAD[Doctor uploads medical image<br/>+ patient metadata]
    UPLOAD --> EMBED[DCT/QIM engine embeds invisible<br/>watermark payload into image]
    EMBED --> STORE[Watermarked image + record<br/>stored — SQLite + optional cloud]
    STORE --> VERIFY[Verifier uploads image<br/>for authenticity check]
    VERIFY --> DECODE{Watermark extracted &<br/>decoded successfully?}
    DECODE -->|No| TAMPERED[TAMPERED / INVALID]
    DECODE -->|Yes| AUTHENTIC[AUTHENTIC<br/>Metadata displayed]
    TAMPERED --> LOG[Event logged to Audit Log]
    AUTHENTIC --> LOG
    LOG --> END([END])
```

---

## 7. RFID Authentication Flowchart

```mermaid
flowchart TD
    START([START]) --> POLL[ESP32 polls MFRC522<br/>for new card presence]
    POLL --> DETECT{New card<br/>detected?}
    DETECT -->|No| POLL
    DETECT -->|Yes| READ[Read UID via SPI<br/>PICC_ReadCardSerial]
    READ --> TS[Fetch current DS3231<br/>timestamp — date, time]
    TS --> MATCH{UID matches<br/>AUTH_UID array?}
    MATCH -->|No| SENDDENY[Send DENY,uid,date,time over Serial<br/>Red LED ×5 + buzzer<br/>OLED: ACCESS DENIED]
    MATCH -->|Yes| SENDAUTH[Send AUTH,uid,name,date,time over Serial<br/>Green LED ×3 + beep<br/>OLED: AUTHORIZED]
    SENDDENY --> LOCKED[Backend keeps session<br/>locked — Workspace hidden]
    SENDAUTH --> MARKED[Backend marks session<br/>authenticated — rfid_state]
    LOCKED --> HALT[Halt card / stop crypto,<br/>return to idle after 2.5s]
    MARKED --> HALT
    HALT --> END([END])
```

---

## 8. Watermark Embedding Flowchart (DCT/QIM)

```mermaid
flowchart TD
    START([START]) --> LOAD[Load uploaded image,<br/>convert to grayscale]
    LOAD --> BUILD["Build payload:<br/>AUTHX| + JSON(metadata)"]
    BUILD --> CAP{Enough 8×8 blocks<br/>for payload bits?}
    CAP -->|No| PAD[Pad image with mid-grey<br/>128 border to fit capacity]
    CAP -->|Yes| DIVIDE[Divide image into<br/>8×8 pixel blocks]
    PAD --> DIVIDE
    DIVIDE --> DCT[Apply 2D DCT to<br/>each block]
    DCT --> QUANT["Quantize coefficient [4][4]<br/>to QIM target:<br/>bit 0 → 100.0  bit 1 → 150.0"]
    QUANT --> IDCT[Apply inverse DCT IDCT,<br/>clip to 0, 255]
    IDCT --> ALL{All payload<br/>bits embedded?}
    ALL -->|No, next block| DCT
    ALL -->|Yes| SAVE[Save watermarked PNG,<br/>compute SHA-256 hash]
    SAVE --> INSERT[Insert DB record<br/>images table + audit log]
    INSERT --> END([END])
```

---

## 9. Watermark Verification & Tamper-Detection Flowchart

```mermaid
flowchart TD
    START([START]) --> LOAD[Load image for<br/>verification, grayscale]
    LOAD --> SLIDE[Slide over every 8×8 block,<br/>apply DCT, read coeff 4,4]
    SLIDE --> DECODE[Decode bit = nearest<br/>QIM target 100 or 150]
    DECODE --> REASSEMBLE[Reassemble bitstream<br/>into ASCII string]
    REASSEMBLE --> MARKER{'AUTHX' marker<br/>found in decoded text?}
    MARKER -->|No| TAMPERED[STATUS = TAMPERED<br/>No valid watermark / image modified]
    MARKER -->|Yes| PARSE[Parse trailing JSON<br/>longest valid parse<br/>STATUS = AUTHENTIC]
    TAMPERED --> LOG[Log result to audit_logs<br/>IMAGE_VERIFIED]
    PARSE --> LOG
    LOG --> DISPLAY[Display result +<br/>metadata in Verify panel]
    DISPLAY --> END([END])
```

---

## 10. API Request Flow

```mermaid
sequenceDiagram
    participant FE as Frontend
    participant API as FastAPI Router
    participant AUTH as Auth Check
    participant WM as Watermark Engine
    participant DB as SQLite
    participant CLOUD as Cloud Storage (optional)

    FE->>API: POST /upload (file + metadata)
    API->>AUTH: sl.get_state()
    alt not authenticated
        AUTH-->>FE: 403 RFID authentication required
    else authenticated
        API->>API: save original to /uploads
        API->>WM: embed_watermark(path, metadata)
        WM-->>API: {image_hash, bits_embedded}
        API->>CLOUD: upload_original() / upload_watermarked() [best-effort]
        API->>DB: insert_image(...)
        API->>DB: audit("IMAGE_UPLOADED", ...)
        API-->>FE: 200 {watermarked_url, metadata, image_hash}
    end
```

---

## 11. Overall Project Workflow (Three-Semester Evolution)

```mermaid
timeline
    title AuthX — Project Evolution
    Semester 6 (Mini Project) : LSB watermarking (software only) : Python / Google Colab
    Semester 7 (Project Stage-I) : Comparative watermarking study : Arduino Uno + LCD push-button demo (disconnected)
    Semester 8 (Final Year) : Real RFID + ESP32 + DS3231 : DCT/QIM watermarking : FastAPI + Next.js full-stack app : SQLite persistence + audit trail
```

---

## Architectural Principles

1. **Fail-safe by default** — the frontend cannot reach any authenticated tab
   without a genuine hardware authentication event; the firmware defaults to
   a locked/idle state on power loss or ambiguous input.
2. **Hardware-sourced trust anchor** — timestamps come from the DS3231, not
   the possibly-unsynchronised host clock, so the RTC event and the embedded
   watermark timestamp always agree.
3. **Loose coupling between hardware and database authority** — the firmware
   holds a minimal compiled-in card list for immediate local feedback, but
   the database is the ultimate source of truth, reconciled by the backend's
   software-override logic (see [SOFTWARE.md](./SOFTWARE.md)).
4. **Graceful degradation** — cloud storage, and even the ESP32 connection
   itself, are optional; the system continues operating (with reduced
   functionality) when either is unavailable.
5. **Lossless-only watermark storage** — enforced at the API layer (`/upload`
   always writes PNG) rather than relying on the caller to choose correctly.
