# Hardware Documentation

This document describes the AuthX hardware unit in full: components, wiring,
assembly, and firmware behaviour.

---

## 1. Component List

| Component | Specification | Qty | Role |
|---|---|---|---|
| **ESP32-WROOM-32D** | 38-pin DevKit, dual-core, Wi-Fi/BT (unused in current design) | 1 | Main microcontroller — SPI, I²C, USB serial |
| **MFRC522 (RC522)** | 13.56 MHz RFID reader, SPI | 1 | Reads physician card UID |
| **DS3231** | I²C RTC with CR2032 battery backup | 1 | Hardware-sourced timestamps |
| **SSD1306 OLED** | 0.96", 128×64, I²C, addr `0x3C` | 1 | Live status display |
| **Green LED** | 5mm, with 220Ω series resistor | 1 | Authorised indicator |
| **Red LED** | 5mm, with 220Ω series resistor | 1 | Denied indicator |
| **Active Buzzer** | 5V, active-high (`tone`/`noTone`) | 1 | Audible feedback |
| **RFID Tags** | 13.56 MHz Mifare-compatible | 2 | 1 authorised (blue keychain), 1 unregistered (white card, negative test) |
| **Breadboard** | Half-plus size | 1 | Prototyping |
| **Jumper wires** | Male-male / male-female | as needed | Wiring |
| **USB cable** | Type-A to Micro-USB, data-capable | 1 | Power + serial link to host PC |

### Component Rationale

- **ESP32 over Arduino Uno** — chosen for native hardware SPI + I²C support
  (needed simultaneously by the RFID reader, OLED, and RTC), far more GPIO,
  and a 240 MHz clock that keeps the RFID polling loop, serial protocol, and
  display refresh all comfortably responsive at once. The Arduino Uno was used
  only for the earlier Semester 7 push-button demonstration.
- **MFRC522** — low cost, wide Arduino library support, and a ~2–3 cm read
  range that avoids accidental triggering from cards left nearby on a desk.
- **DS3231 over relying on the host PC clock** — gives every authentication
  event and watermark a timestamp that doesn't depend on the host being
  correctly time-synced or even connected; battery backup means it keeps
  accurate time across power loss.
- **SSD1306 OLED** — very low power draw, crisp small-size text, simple
  Adafruit driver support, and immediate glanceable feedback without needing
  to look at a monitor.
- **Discrete LEDs + buzzer** — communicate the authorised/denied outcome even
  from across a room, or without looking at the OLED at all.

---

## 2. Pin Mapping

| ESP32 Pin | Connects To | Signal / Bus | Notes |
|---|---|---|---|
| `GPIO5` | RC522 – SDA/SS | SPI Chip Select | Slave select for the RFID reader |
| `GPIO18` | RC522 – SCK | SPI Clock | Shared hardware SPI bus |
| `GPIO23` | RC522 – MOSI | SPI Data Out | Shared hardware SPI bus |
| `GPIO19` | RC522 – MISO | SPI Data In | Shared hardware SPI bus |
| `GPIO4` | RC522 – RST | Digital Out | Reader reset line |
| `GPIO21` | OLED / DS3231 – SDA | I²C Data | Shared bus, OLED addr `0x3C` |
| `GPIO22` | OLED / DS3231 – SCL | I²C Clock | Shared bus |
| `GPIO26` | Green LED (+220Ω) | Digital Out | Authorised indicator |
| `GPIO27` | Red LED (+220Ω) | Digital Out | Denied indicator |
| `GPIO25` | Active Buzzer | Digital Out (`tone`/`noTone`) | Audible feedback |
| `3.3V` / `GND` | RC522, OLED, DS3231 | Power | All peripherals run at 3.3V logic |

---

## 3. Circuit Diagram

<p align="center">
  <img src="./assets/hardware/fig6.1_circuit_diagram.png" width="700" alt="AuthX circuit diagram"/>
</p>

**Bus summary:**
- **SPI bus** (RC522 only): `SCK`/`MOSI`/`MISO` shared, `SS`/`RST` dedicated
- **I²C bus** (OLED + DS3231, shared): `SDA` = GPIO21, `SCL` = GPIO22
- **Discrete GPIO:** Green LED, Red LED, Buzzer — independent digital outputs

---

## 4. Hardware Assembly

All components are prototyped on a half-plus-size solderless breadboard,
fully rewireable during development. A single USB cable both powers the ESP32
and carries the 115200-baud serial link to the host PC.

<p align="center">
  <img src="./assets/hardware/fig6.2_assembled_prototype.png" width="480" alt="Assembled prototype — OLED, buzzer and RC522 wired on breadboard"/>
</p>
<p align="center"><em>Assembled prototype — OLED, buzzer and RC522 wired on breadboard</em></p>

<p align="center">
  <img src="./assets/hardware/fig6.3_rfid_tags.png" width="480" alt="RC522 reader with the blue keychain and white card tags"/>
</p>
<p align="center"><em>RC522 reader with the authorised blue keychain and unregistered white card used for testing</em></p>

### Operating States

| State | OLED Display | LED / Buzzer |
|---|---|---|
| **Boot** | `AuthX / Med. Image Auth v2.0 / Initializing...` | none |
| **Idle** | `[ AuthX System ] / Scan RFID Card to authenticate.` + live RTC time/date | none |
| **Authorised scan** | `>> AUTHORIZED <<` + doctor name, UID, date, time | Green LED ×3 blinks + 1000Hz beep |
| **Denied scan** | `!! ACCESS DENIED !!` + `UNKNOWN CARD`, UID, time, `Unauthorized` | Red LED ×5 blinks + 3× low-tone deny beep |
| **Watermark complete** | `IMAGE WATERMARKED` + patient ID, time, confirmation text | Green LED ×2 blinks + 1200Hz beep |

<p align="center">
  <img src="./assets/hardware/fig6.4_oled_boot_splash.png" width="270" alt="OLED boot splash"/>
  <img src="./assets/hardware/fig6.6_oled_authorised.png" width="270" alt="OLED authorised scan"/>
  <img src="./assets/hardware/fig6.7_oled_denied.png" width="270" alt="OLED denied scan"/>
</p>
<p align="center"><em>Boot splash · Authorised scan result · Denied scan result</em></p>

---

## 5. Firmware Design

The firmware (`hardware/authx/authx.ino`) runs a straightforward event loop.

### `setup()`
1. Initialise GPIO (LEDs, buzzer) and turn everything off.
2. Initialise the OLED over I²C; show the boot splash for 2 seconds.
3. Initialise the DS3231; if it reports lost power (dead backup battery), fall
   back to the sketch's compile-time `__DATE__`/`__TIME__` as a placeholder
   until the backend sends `SET_TIME`.
4. Initialise SPI and the RC522 reader.
5. Print `READY` over serial (this is the signal the backend waits for to send
   `SET_TIME`), then show the idle screen.

### `loop()`
1. **Check for an incoming serial command** from the backend (`checkSerial()`)
   — handles `WM_NOTIFY` and `SET_TIME`.
2. **Poll the RC522** for a new card. If none, `delay(80)` and return.
3. If a card is present:
   - Build a human-readable UID string (`"C2 28 8A 04"`).
   - Read the current DS3231 timestamp.
   - Compare the UID against the single hard-coded `AUTH_UID` array.
   - **If authorised:** print `AUTH,<uid>,<name>,<date>,<time>`, show the
     `AUTHORIZED` OLED screen, blink the green LED 3×, beep once.
   - **If not authorised:** print `DENY,<uid>,<date>,<time>`, show the
     `ACCESS DENIED` OLED screen, blink the red LED 5×, play the deny beep
     pattern (3× short low-tone beeps).
4. Halt the card (`PICC_HaltA`, `PCD_StopCrypto1`), wait 2.5 seconds, return
   to the idle screen.

### Serial Protocol

**ESP32 → Backend:**
```
READY                                          # boot complete, awaiting card
AUTH,C2 28 8A 04,DR_BOB,2026-06-22,08:45:31    # authorised scan
DENY,15 BA D6 05,2026-06-22,08:47:05           # denied scan
```

**Backend → ESP32:**
```
SET_TIME,2026-06-22,08:45:00     # sync DS3231 to host PC clock (sent once per boot)
WM_NOTIFY,P-1067,08:46:10         # watermark embed completed → OLED confirmation + beep
```

### Design Notes

- The firmware's authorised-card check (`isAuthorised()`) is a simple,
  constant-time 4-byte array comparison — deliberately simple because the
  authorised list is small and the check must complete within the RFID read
  loop's tight timing budget.
- **The firmware does *not* need to be reflashed to register a new physician.**
  New cards registered through the frontend's RFID Management tab are stored
  in the backend's SQLite database; if the ESP32 reports `DENY` for a UID that
  *is* present in the database, `serial_listener.py` treats it as a software-
  level authentication override. See [SOFTWARE.md](./SOFTWARE.md#serial-listener).
- `SET_TIME` is sent by the backend every time it sees a `READY` line — safe
  to run on every boot, and it self-corrects the RTC if the CR2032 backup
  battery has ever run flat or been replaced.

---

## 6. Bill of Materials Rationale — Why Not X?

| Alternative considered | Why not used |
|---|---|
| Arduino Uno (continued from Semester 7) | Limited GPIO; no native hardware SPI + I²C for RC522, OLED, and RTC simultaneously |
| Cryptographic RFID tags (DESFire, etc.) | Increases cost/complexity beyond the scope of this semester's implementation; flagged in [FUTURE_SCOPE.md](./FUTURE_SCOPE.md) |
| Wi-Fi-based ESP32↔backend link | USB serial is simpler, more reliable for a single-workstation prototype, and avoids network security surface area |
| TFT display instead of OLED | Higher power draw and cost, unnecessary for status-only glanceable feedback |

---

## 7. Safety & Handling Notes

- All peripherals run at **3.3V logic** — do not connect 5V-only modules
  directly to ESP32 GPIO without level shifting.
- The DS3231's CR2032 battery should be replaced (not just relied on the
  fallback compile-time clock) if `rtc.lostPower()` reports `true` on repeated
  boots — the compile-time fallback is only a stopgap until `SET_TIME` arrives.
- Always halt the RFID card (`PICC_HaltA()` / `PCD_StopCrypto1()`) after each
  read, as done in the firmware, to avoid leaving the reader in a stale state.
