# Hardware Design Notes

> This document complements the top-level [HARDWARE.md](../HARDWARE.md) with
> design rationale and assembly-order notes. For pin mappings and the full
> component list, see HARDWARE.md directly.

---

## Design Goals

The hardware unit was designed against four goals, in priority order:

1. **Physical authenticity** — the authentication event must require genuine
   physical proximity of a real RFID tag; nothing about the check should be
   spoofable from software alone.
2. **Immediate feedback** — a doctor scanning a card should know within well
   under a second whether they've been granted or denied access, via sight
   (OLED + LED) and sound (buzzer), without needing to look at a monitor.
3. **Trustworthy timestamps** — every authentication event needs a timestamp
   that doesn't depend on the host PC's clock being correct, since that
   timestamp gets embedded directly into the watermark payload.
4. **Prototyping speed** — the whole assembly needed to be buildable,
   rewireable, and debuggable on a breadboard within a single semester,
   which ruled out custom PCB fabrication for this iteration.

## Assembly Order (Recommended)

If reproducing this build, the following order minimises debugging time,
since each stage can be verified independently before adding the next:

1. **ESP32 alone** — flash a minimal sketch, confirm `Serial.println("READY")`
   appears in the Serial Monitor at 115200 baud.
2. **Add the OLED** — wire SDA/SCL, confirm `display.begin()` succeeds and
   the boot splash renders. This validates the I²C bus before adding a
   second device to it.
3. **Add the DS3231** — same I²C bus as the OLED; confirm `rtc.begin()`
   succeeds and `rtc.now()` returns a sane value (even if wrong — that's
   what `SET_TIME` corrects later).
4. **Add the RC522** — separate SPI bus; confirm `rfid.PCD_Init()` succeeds
   and scanning any tag prints a UID to Serial.
5. **Add LEDs and buzzer** — simplest stage, mostly just confirming GPIO
   polarity.
6. **Wire everything together** and re-flash the full `authx.ino` sketch.

This order isolates the two buses (I²C for OLED+RTC, SPI for RC522) so a
wiring fault in one doesn't get confused with a fault in the other.

## Why the OLED and DS3231 Share a Bus

I²C is a natural fit for sharing a bus between multiple low-speed peripherals
— both the SSD1306 and DS3231 have distinct, non-conflicting addresses
(`0x3C` for the OLED; the DS3231 uses its own fixed address internally
handled by RTClib), so they coexist on `GPIO21`/`GPIO22` without contention.
This also frees up more GPIO pins for the SPI bus (RC522) and the discrete
LED/buzzer outputs.

## Power Budget Notes

All peripherals in this design run at 3.3V logic, powered directly from the
ESP32's onboard 3.3V regulator (itself fed by the USB 5V rail). For this
component set (RC522, OLED, DS3231, 2 LEDs, 1 buzzer), the combined current
draw stays comfortably within what the ESP32 DevKit's onboard regulator can
supply — no external power supply was needed for this prototype. A
larger-scale or battery-powered variant would need to budget more carefully,
particularly around the RC522's peak current draw during a card read.

## Physical Layout Considerations

- The RC522's read range (~2–3 cm) means card placement matters more than
  might be expected — cards need to be brought close to, and roughly
  parallel with, the reader's antenna coil (visible as the spiral pattern on
  the board) for reliable reads.
- The OLED was mounted facing the same direction as the RC522 reader, so a
  doctor scanning a card naturally sees the result without needing to look
  elsewhere.
- Keeping the buzzer physically separated from the RC522 reduces (though
  doesn't eliminate) any risk of electrical noise from the buzzer's coil
  affecting RFID read reliability — worth keeping in mind if reproducing
  this build.

## Firmware Timing Notes

The main loop's `delay(80)` when no card is present, and `delay(2500)` after
a successful/denied read before returning to idle, are deliberate: they
throttle the RFID polling rate to something the RC522 handles comfortably,
and give a human enough time to read the OLED result before it resets. These
values were tuned empirically during testing (Chapter 10 of the project
report) rather than derived analytically — they represent a reasonable
default, not a hard constraint, and can be adjusted if a faster or slower
interaction cadence is desired.

## Extending to Multiple Physical Cards on the Firmware Side

The current firmware (`authx.ino`) hard-codes a single `AUTH_UID` array. If
extending the firmware itself to recognise multiple cards locally (rather
than relying solely on the backend's software override — see
[software.md](./software.md#serial-listener-design)), the natural extension
is an array-of-arrays compared in a loop inside `isAuthorised()`, e.g.:

```cpp
const byte AUTH_UIDS[][4] = {
  {0xC2, 0x28, 0x8A, 0x04},   // Dr. Bob
  {0xAB, 0xCD, 0xEF, 0x01},   // Dr. Alice
};
const char* AUTH_NAMES[] = {"DR_BOB", "DR_ALICE"};

bool isAuthorised(byte* uid, byte size, int& matchIndex) {
  if (size != 4) return false;
  for (int i = 0; i < (sizeof(AUTH_UIDS) / sizeof(AUTH_UIDS[0])); i++) {
    bool match = true;
    for (byte j = 0; j < 4; j++) {
      if (uid[j] != AUTH_UIDS[i][j]) { match = false; break; }
    }
    if (match) { matchIndex = i; return true; }
  }
  return false;
}
```

This remains a static, compiled-in list though — true server-authoritative
firmware (querying the backend live) is tracked as a larger change in
[FUTURE_SCOPE.md](../FUTURE_SCOPE.md#-iot-cloud-communication).
