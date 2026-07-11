# Troubleshooting

Common issues and their fixes, organised by subsystem.

---

## Hardware / Firmware

| Problem | Likely Cause | Fix |
|---|---|---|
| **OLED shows nothing** | Wrong I²C address, or wiring fault | Try both `0x3C` and `0x3D` in the `display.begin()` call in `authx.ino`. Confirm `SDA`→GPIO21, `SCL`→GPIO22 on both OLED and DS3231. |
| **RFID not reading any cards** | SPI wiring fault, especially MISO/MOSI swapped | Double-check `SDA(SS)`→GPIO5, `SCK`→GPIO18, `MOSI`→GPIO23, `MISO`→GPIO19, `RST`→GPIO4. MOSI/MISO are the two most commonly swapped pins. |
| **Serial Monitor shows garbage characters** | Wrong baud rate | Confirm the Serial Monitor (and the backend's `serial_listener.py`) both use **115200 baud**. |
| **`[WARN] DS3231 not found`** | RTC wiring fault or dead I²C bus conflict | Confirm DS3231 shares the same SDA/SCL pins as the OLED (GPIO21/22) and both are powered from 3.3V. Try disconnecting the OLED temporarily to isolate which device is failing to respond. |
| **Time is wrong / resets to a fixed date** | DS3231 backup battery (CR2032) is flat, and `SET_TIME` hasn't been received yet | The backend sends `SET_TIME` automatically on every `READY` — start the backend, wait a few seconds, and check the idle screen updates. If the problem persists, replace the CR2032. |
| **Green/Red LED do not light** | Resistor/LED polarity, or wrong GPIO | Confirm LED anode → 220Ω resistor → `GPIO26`/`GPIO27`; cathode → GND. Swap LED orientation if it still doesn't light. |
| **Buzzer silent** | Wrong buzzer type (passive vs. active) or wiring | The firmware uses `tone()`/`noTone()`, which works with either type, but confirm the buzzer's positive lead is on `GPIO25` and negative on GND. |
| **Upload fails in Arduino IDE** | Wrong board or port selected, or boot-mode issue | Confirm **Tools → Board → ESP32 Dev Module**. If upload still fails, hold the ESP32's **BOOT** button while upload starts (some DevKit clones need this). |
| **"A fatal error occurred: Failed to connect to ESP32"** | Serial Monitor left open, or driver missing | Close any other program (including a previous Serial Monitor session) holding the COM port. Install the CH340 or CP210x driver matching your specific ESP32 board. |

---

## Backend (FastAPI)

| Problem | Likely Cause | Fix |
|---|---|---|
| **CORS error in browser console** | Backend not running, or wrong port | Confirm the backend is running on `http://localhost:8000` — the frontend's CORS allow-list is hard-coded to `http://localhost:3000` as the origin, and the backend must be reachable at the address the frontend expects. |
| **`pip install` fails with a compiler error** | Missing pre-built wheel for your Python version | Try `pip install -r requirements.txt --break-system-packages` (Linux/macOS with externally-managed Python), or confirm you're on a Python version with pre-built wheels available for `opencv-python`, `numpy`, and `Pillow` (3.10–3.14 all have wheels as of this writing). |
| **OpenCV install error specifically** | `opencv-python` sometimes conflicts with system Qt/GTK libraries | Try `pip install opencv-python-headless` instead — it drops the GUI dependencies AuthX doesn't use anyway. |
| **Backend starts but serial listener never connects** | ESP32 not plugged in, wrong port, or another program (Arduino Serial Monitor) holding the port | Close the Arduino Serial Monitor. Confirm the ESP32 is connected and appears in Device Manager (Windows) or `ls /dev/tty*` (Linux/macOS). The listener retries every 3 seconds automatically — no restart needed once the port frees up. |
| **`/upload` returns 403 "RFID authentication required"** | No active authenticated session | Scan the authorised RFID card first — the Workspace tab (and thus the upload action) is gated behind a successful `AUTH` event. |
| **Watermark embedding fails on a very small image** | Extremely small images (below a few pixels) can't be padded meaningfully | Use a reasonably sized image (at least ~64×64px is comfortably handled by the auto-padding logic; extremely tiny images are outside the tested range). |
| **`uvicorn: command not found`** | Virtual environment not activated | Run `venv\Scripts\activate` (Windows) or `source venv/bin/activate` (Linux/macOS) before `uvicorn app:app --reload`. |

---

## Frontend (Next.js)

| Problem | Likely Cause | Fix |
|---|---|---|
| **Blank page / stuck loading** | Backend not running or unreachable | Confirm `http://localhost:8000/` returns `{"message": "AuthX API running", ...}` in a browser tab before troubleshooting the frontend further. |
| **`npm install` fails** | Node version too old | Confirm Node.js 18+ with `node -v`. Delete `node_modules` and `package-lock.json`, then retry `npm install` if a corrupted install is suspected. |
| **Stuck on SYSTEM LOCKED even after scanning the authorised card** | Backend/frontend polling interval, or card genuinely not registered | Wait a couple of seconds for the next poll cycle. Check the backend terminal logs for the incoming `AUTH` line. Confirm the card's UID matches an entry in **RFID Mgmt** (or the seeded primary card `C2 28 8A 04`). |
| **Upload button does nothing** | No file selected, or backend down mid-session | Confirm a file is actually loaded into the drop zone before clicking Upload. Check the browser console/network tab for the actual HTTP error. |
| **Images don't render in Gallery/History** | Static file mount path mismatch | Confirm the backend is serving `/uploads` and `/watermarked` as static directories (this is automatic on backend startup) and that the files still exist on disk (not deleted out-of-band). |

---

## Watermarking Specific

| Problem | Likely Cause | Fix |
|---|---|---|
| **Verification always returns TAMPERED, even on an unmodified download** | The file was re-saved by an image viewer/editor that re-encodes on save | Use the *exact* file downloaded from AuthX (`Download Watermarked Image` button) without opening/re-saving it in another program first. |
| **Verification returns TAMPERED after uploading a JPEG copy** | Expected behaviour — JPEG re-compression corrupts the DCT coefficients the watermark depends on | This is by design (see [SOFTWARE.md](./SOFTWARE.md)); always distribute/verify the **PNG** watermarked output, not a re-compressed derivative. |
| **Verification returns TAMPERED after resizing/cropping** | Expected behaviour — any geometric transform invalidates the 8×8 block alignment the watermark depends on | Do not resize or crop a watermarked image if you intend to verify it later; treat the watermarked PNG as the canonical, unmodified artifact. |
| **Watermark visibly distorts the image** | Should not normally occur with default `BIT0_TARGET`/`BIT1_TARGET` values | If you've modified `watermark_engine.py`'s QIM target constants, ensure they remain close enough together that the coefficient change stays below the threshold of visible distortion; the defaults (100.0 / 150.0) were tuned for imperceptibility. |

---

## Cloud Storage (Optional Supabase Integration)

| Problem | Likely Cause | Fix |
|---|---|---|
| **`cloud_original`/`cloud_watermarked` are always `null`** | Expected when `SUPABASE_URL`/`SUPABASE_KEY` are unset | This is the correct no-op behaviour — cloud storage is optional. Set both environment variables in `backend/.env` to enable it. |
| **Supabase upload fails silently** | Bucket doesn't exist, or wrong key type | Confirm you created both `authx-uploads` and `authx-watermarked` **public** buckets in your Supabase project, and that you're using the **anon/public key**, not the service role key, unless you've adjusted bucket policies accordingly. |

---

## Still Stuck?

1. Check the backend terminal for stack traces — most runtime errors surface
   there first.
2. Check the browser console (F12 → Console/Network tabs) for the actual
   failed request and its response body.
3. Open an issue following the template in [CONTRIBUTING.md](./CONTRIBUTING.md#-reporting-bugs),
   including logs, environment details, and reproduction steps.
