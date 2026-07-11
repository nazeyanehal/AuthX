# Installation Guide (Windows)

This guide walks through a complete AuthX setup on **Windows 10/11**, from
flashing the ESP32 firmware to running the frontend in a browser. Total setup
time is roughly 20–30 minutes if all software is downloaded in advance.

---

## Prerequisites

| Requirement | Version | Download |
|---|---|---|
| **Python** | 3.10+ (tested on 3.14) | https://www.python.org/downloads/ |
| **Node.js** | 18+ (LTS recommended) | https://nodejs.org/ |
| **Arduino IDE** | 2.x | https://www.arduino.cc/en/software |
| **Git** | any recent version | https://git-scm.com/download/win |
| **USB driver** | CH340 or CP210x (depending on your ESP32 board) | See board vendor page |

> ⚠️ During Python installation, check **"Add python.exe to PATH"** on the
> first installer screen — this saves a lot of troubleshooting later.

---

## Step 1 — Clone the Repository

Open **Command Prompt** or **PowerShell**:

```powershell
git clone https://github.com/your-org/authx.git
cd authx
```

(Or download the ZIP from GitHub and extract it, if you don't have Git.)

---

## Step 2 — Flash the ESP32 Firmware

1. Connect the ESP32 to your PC via USB.
2. Open **Arduino IDE**.
3. **File → Preferences** → add this URL to "Additional Board Manager URLs":
   ```
   https://raw.githubusercontent.com/espressif/arduino-esp32/gh-pages/package_esp32_index.json
   ```
4. **Tools → Board → Boards Manager** → search "esp32" → install
   **esp32 by Espressif Systems**.
5. **Tools → Manage Libraries** → install each of:
   - `MFRC522` by GithubCommunity
   - `Adafruit SSD1306`
   - `Adafruit GFX Library`
   - `RTClib` by Adafruit
6. **File → Open** → navigate to `hardware/authx/authx.ino`.
7. **Tools → Board → ESP32 Arduino → ESP32 Dev Module**.
8. **Tools → Port** → select the COM port your ESP32 appears on (Device
   Manager → Ports (COM & LPT) will confirm the number if unsure).
9. Click **Upload** (→ icon). Wait for "Done uploading."
10. **Tools → Serial Monitor**, set baud rate to **115200**. You should see:
    ```
    READY
    ```
    If you scan the authorised (blue keychain) card, you should see an
    `AUTH,...` line; the unregistered (white) card should print `DENY,...`.
11. Close the Serial Monitor before starting the backend — **only one
    program can hold the serial port open at a time.**

---

## Step 3 — Set Up the Backend (FastAPI)

```powershell
cd backend
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
```

> If `pip install` fails with a compiler error, try:
> ```powershell
> pip install -r requirements.txt --only-binary :all:
> ```
> All pinned packages ship pre-built wheels for common Python versions, so a
> compiler should not normally be required.

### (Optional) Configure Cloud Storage

```powershell
copy .env.example .env
notepad .env
```

Fill in `SUPABASE_URL` and `SUPABASE_KEY` only if you want optional cloud
mirroring — otherwise leave `.env` unedited/absent; the system runs fully on
local storage by default.

### Start the Backend

```powershell
uvicorn app:app --reload --host 0.0.0.0 --port 8000
```

You should see log lines confirming:
- The serial port was auto-detected and opened
- `SYSTEM_START` written to the audit log

Leave this terminal window running. Verify it's alive by visiting:
```
http://localhost:8000/docs
```

---

## Step 4 — Set Up the Frontend (Next.js)

Open a **new** terminal window (keep the backend running in the first one):

```powershell
cd authx\frontend
npm install
npm run dev
```

Wait for:
```
- Local: http://localhost:3000
```

---

## Step 5 — Open the Application

Navigate to **http://localhost:3000** in your browser.

You should see the **SYSTEM LOCKED** overlay. Scan the authorised RFID card
on the RC522 reader — the overlay should clear and the Workspace tab should
appear within a few seconds.

---

## Step 6 — Verify the Full Pipeline

1. In the **Workspace** tab, drag in any image file (a sample X-ray works
   well, but any image will demonstrate the pipeline).
2. Fill in the patient metadata fields (pre-filled with sample defaults).
3. Click **Upload & Embed Watermark**.
4. Confirm the original/watermarked comparison appears and looks visually
   identical.
5. Click **Download Watermarked Image**, then scroll to **Watermark
   Verification**, upload that same downloaded file, and click **Verify
   Watermark** — you should see a green **AUTHENTIC** result with the
   metadata you entered.

If all six steps succeed, your installation is complete. See
[DEMO.md](./DEMO.md) for tips on presenting this flow live, or
[TROUBLESHOOTING.md](./TROUBLESHOOTING.md) if something didn't work.

---

## Quick Reference — Daily Startup Sequence

Once installed, subsequent runs only need:

```powershell
# Terminal 1
cd authx\backend
venv\Scripts\activate
uvicorn app:app --reload

# Terminal 2
cd authx\frontend
npm run dev
```

(No need to re-flash the ESP32 unless the firmware itself changes — it keeps
running its uploaded sketch independently.)
