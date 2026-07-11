# Architecture Deep Dive

> See also the top-level [ARCHITECTURE.md](../ARCHITECTURE.md) for the full
> diagram set. This document focuses on the *reasoning* behind the
> architecture — the constraints that shaped it and the trade-offs made.

---

## Why Three Layers?

AuthX separates concerns into hardware, application, and presentation layers
specifically because each layer has a different **trust boundary** and a
different **failure mode**:

- The **hardware layer** is the only layer that can make a genuine claim
  about physical presence — "a real card was held near a real reader." It
  must be simple and fast enough to run its authorisation check within a
  tight polling loop, so it deliberately does the least possible: a 4-byte
  UID comparison against a small compiled-in list.
- The **application layer** is where the actual security-relevant logic
  lives — reconciling what the hardware reports against the database's
  source of truth, running the watermark algorithm, and being the single
  point that decides whether an upload is allowed.
- The **presentation layer** is explicitly untrusted for anything
  security-relevant — it never makes an authorisation decision itself, only
  reflects what the backend reports. This is why the `SYSTEM LOCKED` overlay
  is driven by polling `/rfid/status` rather than any client-side state.

## Why Serial, Not Wi-Fi, for the ESP32 Link?

The ESP32-WROOM-32D has built-in Wi-Fi, but AuthX deliberately uses a wired
USB serial link instead, for a single-workstation prototype:

- **Simplicity** — no Wi-Fi credentials, no network security surface area to
  reason about for a prototype whose core contribution is the watermarking
  and authentication *pattern*, not networked IoT infrastructure.
- **Reliability** — a serial connection to a co-located machine avoids
  Wi-Fi dropout as a failure mode entirely, at the cost of requiring physical
  proximity between the ESP32 and the host PC (which is the natural
  deployment shape for a single workstation anyway).
- **Latency** — sub-second round trip for the OLED/LED feedback loop, with
  no network stack in between.

This is explicitly called out as a limitation to revisit — see
[FUTURE_SCOPE.md § IoT Cloud Communication](../FUTURE_SCOPE.md#-iot-cloud-communication)
for the planned Wi-Fi/MQTT variant.

## Why SQLite, Not Postgres/MySQL?

For a single-workstation prototype with one backend process, SQLite in WAL
mode is genuinely sufficient — it supports concurrent reads plus one writer
without contention issues at this scale, requires zero setup (no separate
database server process), and keeps the entire persistence layer as a single
portable file (`authx.db`). The schema is intentionally simple (three tables,
no foreign key enforcement beyond `rfid_cards.uid`'s uniqueness constraint)
so a future migration to Postgres (see
[FUTURE_SCOPE.md](../FUTURE_SCOPE.md#️-postgresql-migration)) would be
largely mechanical.

## Why Is the Firmware's Card List Separate from the Database?

This is arguably the most interesting design decision in the system, and
worth explaining directly: **the ESP32 firmware has its own tiny,
compiled-in authorised UID list, separate from the `rfid_cards` table in the
backend's database.**

This looks like duplication, but it's a deliberate trade-off:

- **Immediate local feedback** — the firmware can light the correct LED and
  update the OLED within milliseconds of a scan, without waiting on a
  network/serial round-trip to the backend for a "yes/no" answer.
- **Fail-safe under backend outage** — if the backend crashes or the serial
  link is temporarily down, the ESP32 can still visually indicate
  authorised/denied for its one hard-coded card, rather than being fully
  dependent on the backend for any feedback at all.
- **The backend remains the ultimate source of truth** — the serial
  listener's software-override logic (see
  [software.md](./software.md#serial-listener-design)) means a card that's
  registered in the database, but unknown to the firmware, still
  authenticates successfully. The frontend never sees the firmware's opinion
  directly — only the backend's reconciled view.

The cost of this design is that a brand-new card scanned for the first time
will show `ACCESS DENIED` on the physical OLED (since the firmware doesn't
recognise it) even though the *browser* correctly unlocks a moment later (since
the backend does recognise it, if it was pre-registered via RFID Mgmt). This
is a known, minor UX inconsistency, resolved in the roadmap by making the
firmware server-authoritative (query the backend live) — see
[FUTURE_SCOPE.md](../FUTURE_SCOPE.md).

## Why Always Save Watermarked Output as PNG?

This is enforced at the API layer, not left as a caller choice, because the
consequence of getting it wrong is silent, hard-to-diagnose data corruption:
JPEG and WEBP re-quantize pixel values during their lossy encoding step,
which changes the exact DCT coefficient values the watermark depends on. A
watermark that was correctly embedded, then immediately re-encoded to JPEG
before saving, would fail verification even though nothing "tampered" with
it in the security sense — it would just be a self-inflicted false negative.
Enforcing PNG output removes an entire category of confusing bug reports.

## Data Flow Trust Boundaries

```mermaid
graph LR
    subgraph "Trust: Physical Presence"
        HW[ESP32 + RFID]
    end
    subgraph "Trust: Application Authority"
        BE[FastAPI Backend]
        DB[(SQLite)]
    end
    subgraph "Trust: None — Reflects Backend State Only"
        FE[Next.js Frontend]
    end

    HW -->|"raw scan event<br/>(hardware opinion)"| BE
    BE <-->|"reconciled source of truth"| DB
    BE -->|"authoritative state<br/>(the only opinion that matters)"| FE
```

The frontend never independently decides whether a session is authenticated
— it only ever displays what `/rfid/status` reports. This is what makes the
`SYSTEM LOCKED` overlay a genuine security control rather than cosmetic UI
state: there's no client-side flag to flip to bypass it, because the
authenticated tabs' *data* (via `/upload`'s 403 check) is independently
gated server-side regardless of what the UI shows.
