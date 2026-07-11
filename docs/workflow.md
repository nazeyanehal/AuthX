# System & User Workflows

This document walks through AuthX's workflows from both a system-behaviour
perspective and a user-journey perspective.

---

## End-to-End System Workflow

```mermaid
flowchart TD
    A[Doctor scans RFID card] --> B{Authorised?}
    B -->|No| C[Access Denied<br/>Red LED + Buzzer + OLED]
    B -->|Yes| D[Access Granted<br/>Green LED + OLED]
    D --> E[Backend session authenticated]
    E --> F[Doctor uploads image + metadata]
    F --> G[DCT/QIM watermark embedded]
    G --> H[(Saved: SQLite + optional cloud)]
    H --> I[Doctor downloads watermarked file]
    I --> J[File shared / stored / printed]
    J --> K[Someone later verifies the file]
    K --> L{Watermark decodes?}
    L -->|Yes| M[AUTHENTIC — metadata shown]
    L -->|No| N[TAMPERED]
    M --> O[Logged to Audit]
    N --> O
    C --> O
```

---

## User Journey — The Physician's Perspective

1. **Arrive at the workstation.** The screen shows `SYSTEM LOCKED`.
2. **Tap the registered RFID card** on the reader.
3. **See immediate hardware feedback** — green LED, single beep, OLED shows
   name + timestamp — and within a couple of seconds, the browser unlocks.
4. **Upload the image** they just captured (or are reviewing), fill in
   patient details (their own name is already pre-filled from the session).
5. **Get the watermarked file back** — visually identical to the original,
   ready to save into the hospital's normal filing system, PACS, or send
   onward.
6. **Move on.** The watermark travels invisibly with the file from this point
   forward — no further action needed from the physician.

## User Journey — The Verifier's Perspective

A verifier might be a second physician, a records auditor, or an automated
downstream system:

1. **Receive an image file** from any source (email, shared drive, printed
   and re-scanned, etc.).
2. **Open the AuthX Verification module** (no RFID card or workstation
   access needed).
3. **Upload the file.**
4. **Read the result:**
   - **`AUTHENTIC`** — full metadata is shown: which physician embedded it,
     which patient it belongs to, and when. The verifier can trust this
     information came from the original AuthX session, since it survived
     unmodified from embed to verify.
   - **`TAMPERED`** — either the file was never watermarked by AuthX, or it
     has been modified (even non-maliciously, e.g. re-saved through a lossy
     format) since it was embedded.

## User Journey — The RFID Administrator's Perspective

1. **Open the RFID Mgmt tab** (requires an already-authenticated session —
   typically the primary/admin card).
2. **View all registered cards** — UID, physician name, status, registration
   date.
3. **Register a new card** by entering its UID (read from a scan, or via the
   firmware's Serial Monitor output) and the physician's name.
4. **The card works immediately** — no firmware reflash required, thanks to
   the backend's software-override logic (see
   [software.md](./software.md#serial-listener-design)).

---

## Watermark Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Unwatermarked: Image captured
    Unwatermarked --> Watermarked: /upload (RFID session required)
    Watermarked --> Verified_Authentic: /verify (unmodified file)
    Watermarked --> Verified_Tampered: /verify (re-encoded / edited file)
    Verified_Authentic --> [*]
    Verified_Tampered --> [*]
    Unwatermarked --> Verified_Tampered: /verify (no watermark present)
```

An image can only ever move from `Unwatermarked` to `Watermarked` through the
authenticated `/upload` path — there's no way to mark an image as
`Watermarked` without a genuine RFID session having created it.

---

## Audit Trail Workflow

Every state transition in the diagrams above writes an entry to
`audit_logs`. This means the complete history of any single image — from the
authentication event that created it, through any verification attempts
(successful or not), to eventual deletion — can be reconstructed purely from
the Audit Log tab, without needing to correlate multiple data sources.

```mermaid
flowchart LR
    A[SYSTEM_START] --> B[RFID scan → AUTH/DENY implicit in session]
    B --> C[IMAGE_UPLOADED]
    C --> D[IMAGE_VERIFIED — status AUTHENTIC or TAMPERED]
    D --> E[IMAGE_DELETED — optional]
    C -.-> F[RFID_REGISTERED / RFID_REMOVED — independent stream]
```

See [API_DOCUMENTATION.md § Audit Event Types](../API_DOCUMENTATION.md#audit-event-types)
for the complete list of logged events.
