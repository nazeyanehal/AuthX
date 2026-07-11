# Software Design Notes

> This document complements the top-level [SOFTWARE.md](../SOFTWARE.md) with
> deeper design rationale. For the module-by-module reference (what each
> file does), see SOFTWARE.md directly.

---

## Why a Single-Page Frontend, Not Multiple Routes?

`frontend/src/app/page.tsx` implements all six tabs (Workspace, Gallery,
History, RFID Mgmt, Audit Log, System) as one component tree with local tab
state, rather than as separate Next.js routes (`/gallery`, `/history`, etc.).

This is a deliberate choice reflecting the nature of the application: a
workstation session is **one continuous authenticated context**, not a set
of independently navigable pages. Using route-based navigation would mean
re-fetching and re-validating the RFID session state on every route change,
and would open the (mostly cosmetic, but avoidable) possibility of a user
bookmarking or deep-linking to an authenticated tab and landing there before
the lock-state check resolves. Keeping everything in one page with
client-side tab switching means the lock overlay and hardware status panel
are always rendered from the same, single source of polled state.

## Why Polling, Not WebSockets?

The frontend polls `/rfid/status` and `/status` on an interval rather than
maintaining a persistent WebSocket connection. For this prototype's scale
(one browser tab, one backend, updates that only need to appear within a
couple of seconds of a hardware event), polling is simpler to reason about,
requires no additional connection-management code on either side, and
degrades gracefully — a missed poll just means the next one, a few seconds
later, catches up. A production, multi-workstation deployment would likely
benefit from WebSockets or Server-Sent Events to reduce latency and
unnecessary request volume, but that trade-off wasn't worth the added
complexity for a single-tab prototype.

## Serial Listener Design

The serial listener (`backend/serial_listener.py`) runs as a **daemon
thread** rather than as a separate process, for a simple reason: it needs to
mutate a shared, lock-protected `rfid_state` dictionary that FastAPI request
handlers read from directly, in-process. Running it as a separate process
would require an additional IPC mechanism (e.g. a Unix socket, shared memory,
or a Redis instance) purely to communicate what is, in practice, a small
dict of a dozen fields updated a few times a minute. A thread with a
`threading.Lock` is the simplest correct solution at this scale.

### Auto-Reconnect Loop

```python
def _run(port_name, baud):
    while True:                              # outer loop: never give up
        target = _detect_port()
        if not target:
            time.sleep(3); continue
        try:
            ser = serial.Serial(target, baud, timeout=2)
        except Exception:
            time.sleep(3); continue
        try:
            while True:                      # inner loop: read until failure
                raw = ser.readline()
                if raw: _parse_line(raw.decode(...))
        except Exception:
            pass                              # fall through to reconnect
        finally:
            ser.close()
            time.sleep(3)
```

This two-level loop structure (detect → open → read-until-failure → retry)
means a USB disconnection at any point — cable unplugged, ESP32 reset, OS
briefly renumbering the device — is handled the same way: the inner loop's
exception propagates to the `finally` block, the port is closed cleanly, and
the outer loop tries again after a short delay. No special-casing is needed
per failure mode.

### The Software-Override Reconciliation

This is worth restating precisely, since it's easy to misread on a first
pass through `_parse_line()`:

- The **firmware** only knows about its own compiled-in `AUTH_UID` — it has
  no visibility into the database.
- The **backend** maintains `_authorized`, an in-memory dict mirroring the
  `rfid_cards` table, refreshed via `reload_authorized_cards()` whenever a
  card is added/removed through the API.
- When a `DENY` line arrives from the firmware, the backend doesn't take it
  at face value — it checks whether that UID exists in `_authorized`
  anyway. If it does, the backend **overrides** the firmware's opinion and
  marks the session authenticated.

This means the **backend's database is the actual source of truth**; the
firmware's local list is only ever used as a fast-path for immediate
LED/OLED feedback, never as the final word on whether a session unlocks in
the browser.

## Watermark Engine — Design Rationale

### Why DCT Coefficient `[4][4]` Specifically?

The `[4][4]` position within an 8×8 DCT block sits in the **mid-frequency**
range — low enough that it survives mild processing better than
high-frequency coefficients (which are the first to be discarded or
attenuated by compression and denoising), but high enough that modifying it
doesn't produce visible low-frequency artefacts the way perturbing `[0][0]`
(the DC term, carrying the block's average brightness) or `[1][1]` would.
This is a standard choice in the DCT-domain watermarking literature (see the
project report's Chapter 2 literature survey) and was adopted directly
rather than re-derived from scratch, since a single-coefficient QIM scheme
was judged sufficient for this project's robustness requirements.

### Why Two Fixed Target Magnitudes, Not a Relative Shift?

QIM's core idea is to **quantize** the coefficient to one of two fixed
values (`100.0` for bit 0, `150.0` for bit 1) rather than, say, adding or
subtracting a fixed delta from whatever the coefficient's original value
happened to be. This matters for extraction: because the decoder only needs
to check *which fixed target the coefficient landed closer to*, it doesn't
need to know the original, un-watermarked coefficient value at all. This is
what makes `extract_watermark()` able to run on a bare image, without access
to the original — a property called **blind watermark extraction**, and a
prerequisite for the whole "verify any image, standalone" workflow the
system is built around.

### Payload Format Design

```
AUTHX|{"doctor":"DR. BOB","patient_id":"P-1067",...}
```

The `AUTHX|` marker prefix exists for two reasons:
1. It gives the extractor a clear anchor to search for in the noisy decoded
   bitstream (which will contain garbage characters past the true payload
   end, since the image has more 8×8 blocks than the payload needs bits).
2. It cheaply distinguishes "this is genuinely an AuthX-watermarked image"
   from "this image happens to decode to something that parses as JSON by
   coincidence" — extremely unlikely without the marker, but the marker
   makes the false-positive rate essentially zero regardless.

The **longest-valid-JSON-parse-from-the-end** strategy in `extract_watermark()`
(trying `json_str[:end]` for decreasing `end` until one parses) exists
because the tail of the decoded bitstream, past the true payload, contains
whatever the padding/remaining blocks happen to decode to — which is noise,
not valid JSON continuation. Walking backward from the full length finds the
longest prefix that happens to be valid JSON, which in practice is exactly
the true payload boundary, without needing to embed an explicit
length-prefix or terminator byte.

## Testing Philosophy

The project's five-level testing approach (unit → functional → hardware →
integration → end-to-end, detailed in the project report's Chapter 10)
follows a specific logic: the watermark engine is the most
algorithmically-sensitive module (a single off-by-one in the block-iteration
loop, as the fixed loop-truncation bug demonstrates, can silently corrupt
every payload past a certain image width), so it receives dedicated
**unit-level** testing in isolation, calling `embed_watermark`/
`extract_watermark` directly against sample images, entirely bypassing the
API and hardware. Only once that foundation is verified correct does testing
move outward through the API layer (functional), the physical hardware
(hardware), the reconciliation logic between them (integration), and finally
a realistic doctor session end-to-end.
