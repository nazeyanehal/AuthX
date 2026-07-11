"""
AuthX Backend v3.0 — FastAPI
All endpoints:
  GET  /                  health + system status
  GET  /status            system status panel data
  GET  /rfid/status       live ESP32 state (polled every 2 s)
  POST /rfid/notify       send WM_NOTIFY to ESP32
  GET  /rfid/cards        list registered RFID cards
  POST /rfid/cards        add new RFID card
  DELETE /rfid/cards/{uid} remove RFID card
  POST /upload            embed watermark
  DELETE /images/{id}     delete image + files
  POST /verify            verify watermark
  GET  /history           image records (gallery data)
  GET  /audit             audit log
"""

from contextlib import asynccontextmanager
from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
import os, shutil, json, time
from datetime import datetime

import database as db
import watermark_engine as wm
import serial_listener as sl
import cloud_storage as cloud

# ── lifespan (replaces deprecated @app.on_event in FastAPI >= 0.93) ───────────
@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    db.init_db()
    sl.reload_authorized_cards(db.get_rfid_cards())
    sl.start(port_name="AUTO", baud=115200)
    db.audit("SYSTEM_START", "AuthX backend v3.0 started")
    yield
    # Shutdown (nothing needed for this prototype)


# ── setup ──────────────────────────────────────────────────────────────────────
app = FastAPI(title="AuthX API", version="3.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)

UPLOAD_DIR      = "uploads"
WATERMARKED_DIR = "watermarked"
EXTRACTED_DIR   = "extracted"
for d in [UPLOAD_DIR, WATERMARKED_DIR, EXTRACTED_DIR]:
    os.makedirs(d, exist_ok=True)

app.mount("/uploads",     StaticFiles(directory=UPLOAD_DIR),      name="uploads")
app.mount("/watermarked", StaticFiles(directory=WATERMARKED_DIR), name="watermarked")

db.init_db()
_start_time = time.time()


# ── health / status ────────────────────────────────────────────────────────────
@app.get("/")
def root():
    return {"message": "AuthX API running", "version": "3.0.0"}


@app.get("/status")
def system_status():
    """System Status Panel — all subsystem states."""
    rfid = sl.get_state()

    # DB check
    try:
        db.get_history()
        db_ok = True
    except Exception:
        db_ok = False

    # Watermark engine check
    try:
        wm._load_gray  # just reference
        wm_ok = True
    except Exception:
        wm_ok = False

    uptime_s = int(time.time() - _start_time)
    h, rem   = divmod(uptime_s, 3600)
    m, s     = divmod(rem, 60)

    return {
        "esp32":      {"ok": rfid["esp32_connected"],  "label": "ESP32 CONNECTED" if rfid["esp32_connected"] else "NOT CONNECTED"},
        "rfid":       {"ok": rfid["authenticated"],    "label": f"AUTHENTICATED — {rfid['doctor']}" if rfid["authenticated"] else "NOT AUTHENTICATED"},
        "rtc":        {"ok": rfid["scan_date"] != "",  "label": f"DS3231 — {rfid['scan_date']}" if rfid["scan_date"] else "NO TIMESTAMP YET"},
        "database":   {"ok": db_ok,                    "label": "SQLite ONLINE" if db_ok else "DATABASE ERROR"},
        "storage":    {"ok": True,                     "label": f"Local + {'Supabase' if cloud.ENABLED else 'Cloud OFF'}"},
        "watermark":  {"ok": wm_ok,                    "label": "DCT/QIM Engine READY"},
        "uptime":     f"{h:02d}:{m:02d}:{s:02d}",
        "version":    "3.0.0",
    }


# ── RFID ───────────────────────────────────────────────────────────────────────
@app.get("/rfid/status")
def rfid_status():
    state = sl.get_state()

    # Enrich: is the current UID registered in DB?
    if state["uid"]:
        card = db.is_uid_authorized(state["uid"])
        state["card_registered"] = card is not None
    else:
        state["card_registered"] = False

    # Session age in seconds — lets the frontend show "authenticated X min ago"
    # without relying on the frozen scan_time string from the RTC.
    if state["authenticated"] and state.get("scan_epoch"):
        state["session_age_s"] = int(time.time() - state["scan_epoch"])
    else:
        state["session_age_s"] = 0

    # deny_uid / deny_time are already in state from serial_listener.
    # They are cleared automatically on the next successful AUTH.
    return state


@app.post("/rfid/notify")
def rfid_notify(patient_id: str = Form(default=""), scan_time: str = Form(default="")):
    sl.send_command(f"WM_NOTIFY,{patient_id},{scan_time}")
    db.audit("WM_NOTIFY_SENT", f"Patient {patient_id} at {scan_time}")
    return {"sent": True}


@app.get("/rfid/cards")
def list_rfid_cards():
    return {"cards": db.get_rfid_cards()}


@app.post("/rfid/cards")
def add_rfid_card(uid: str = Form(...), doctor_name: str = Form(...)):
    uid = uid.upper().strip()
    result = db.add_rfid_card(uid, doctor_name)
    if result["success"]:
        db.audit("RFID_REGISTERED", f"{uid} → {doctor_name}", uid=uid)
        # Tell serial listener to update its in-memory authorized set
        sl.reload_authorized_cards(db.get_rfid_cards())
    return result


@app.delete("/rfid/cards/{uid}")
def remove_rfid_card(uid: str):
    uid = uid.upper().replace("-", " ").strip()
    result = db.remove_rfid_card(uid)
    if result.get("success"):
        db.audit("RFID_REMOVED", uid, uid=uid)
        sl.reload_authorized_cards(db.get_rfid_cards())
    return result


# ── Upload / Watermark ─────────────────────────────────────────────────────────
@app.post("/upload")
async def upload_image(
    file:         UploadFile = File(...),
    doctor_name:  str = Form(default="Dr. Bob"),
    patient_id:   str = Form(default="P-0000"),
    patient_name: str = Form(default="Unknown"),
    age:          str = Form(default="0"),
    gender:       str = Form(default="Unknown"),
    disease:      str = Form(default="Not specified"),
    notes:        str = Form(default=""),
):
    state = sl.get_state()
    if not state["authenticated"]:
        raise HTTPException(403, "RFID authentication required.")

    ext         = os.path.splitext(file.filename)[1] or ".png"
    ts          = datetime.now().strftime("%Y%m%d_%H%M%S")
    safe_name   = f"{ts}{ext}"
    upload_path = os.path.join(UPLOAD_DIR, safe_name)

    with open(upload_path, "wb") as f:
        shutil.copyfileobj(file.file, f)

    now     = datetime.now()
    wm_date = state["scan_date"] or now.strftime("%Y-%m-%d")
    wm_time = state["scan_time"] or now.strftime("%H:%M:%S")

    metadata = {
        "doctor":       doctor_name,
        "patient_id":   patient_id,
        "patient_name": patient_name,
        "age":          age,
        "gender":       gender,
        "disease":      disease,
        "notes":        notes,
        "date":         wm_date,
        "time":         wm_time,
    }

    # Always save the watermarked output as PNG regardless of input format.
    # JPEG and WEBP re-quantize DCT coefficients on save, which can corrupt
    # the embedded watermark bits. PNG is lossless and preserves them exactly.
    wm_filename = f"wm_{os.path.splitext(safe_name)[0]}.png"
    wm_path     = os.path.join(WATERMARKED_DIR, wm_filename)

    try:
        result = wm.embed_watermark(upload_path, wm_path, metadata)
    except Exception as e:
        raise HTTPException(500, f"Watermark embedding failed: {e}")

    # Cloud upload (non-blocking, best-effort)
    cloud_orig_url = cloud.upload_original(upload_path, safe_name)
    cloud_wm_url   = cloud.upload_watermarked(wm_path,  wm_filename)

    record_id = db.insert_image(
        safe_name, wm_filename, "WATERMARKED",
        json.dumps(metadata), result["image_hash"]
    )
    db.audit("IMAGE_UPLOADED",
             f"Patient {patient_id} | Doctor {doctor_name} | Hash {result['image_hash']}",
             uid=state["uid"])

    return {
        "id":                   record_id,
        "original_url":         f"/uploads/{safe_name}",
        "watermarked_url":      f"/watermarked/{wm_filename}",
        "watermarked_filename": wm_filename,
        "image_hash":           result["image_hash"],
        "metadata":             metadata,
        "cloud_original":       cloud_orig_url,
        "cloud_watermarked":    cloud_wm_url,
    }


# ── Delete ─────────────────────────────────────────────────────────────────────
@app.delete("/images/{image_id}")
def delete_image(image_id: int):
    result = db.delete_image(image_id)
    if not result["deleted"]:
        raise HTTPException(404, result.get("reason", "Not found"))

    # Remove files
    def rm(path):
        try:
            if os.path.exists(path):
                os.remove(path)
        except Exception:
            pass

    if result["filename"]:
        rm(os.path.join(UPLOAD_DIR,      result["filename"]))
    if result["wm_filename"]:
        rm(os.path.join(WATERMARKED_DIR, result["wm_filename"]))
    # Remove any extracted verification copies
    for f in os.listdir(EXTRACTED_DIR):
        if result["filename"] and result["filename"][:15] in f:
            rm(os.path.join(EXTRACTED_DIR, f))

    db.audit("IMAGE_DELETED", f"ID={image_id} file={result['filename']}")
    return {"deleted": True, "id": image_id}


# ── Verify ─────────────────────────────────────────────────────────────────────
@app.post("/verify")
async def verify_image(file: UploadFile = File(...)):
    ext         = os.path.splitext(file.filename)[1] or ".png"
    ts          = datetime.now().strftime("%Y%m%d_%H%M%S")
    safe_name   = f"verify_{ts}{ext}"
    verify_path = os.path.join(EXTRACTED_DIR, safe_name)

    with open(verify_path, "wb") as f:
        shutil.copyfileobj(file.file, f)

    try:
        result = wm.verify_watermark(verify_path)
    except Exception as e:
        raise HTTPException(500, f"Verification failed: {e}")

    status = result["status"]
    db.insert_image(file.filename, "", status, json.dumps(result.get("metadata", {})), "")
    db.audit("IMAGE_VERIFIED", f"{file.filename} → {status}")

    return {
        "status":   status,
        "message":  result["message"],
        "metadata": result.get("metadata", {}),
        "filename": file.filename,
    }


# ── History / Gallery ──────────────────────────────────────────────────────────
@app.get("/history")
def get_history():
    records = db.get_history()
    # Annotate with live file existence
    for r in records:
        r["has_original"]    = os.path.exists(os.path.join(UPLOAD_DIR,      r.get("filename", "")))
        r["has_watermarked"] = os.path.exists(os.path.join(WATERMARKED_DIR, r.get("wm_filename", "")))
    return {"records": records}


# ── Audit Log ──────────────────────────────────────────────────────────────────
@app.get("/audit")
def get_audit():
    return {"logs": db.get_audit_logs(200)}
