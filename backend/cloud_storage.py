"""
AuthX Cloud Storage — Supabase adapter (optional)
If SUPABASE_URL and SUPABASE_KEY are set in the environment, files are
uploaded to Supabase Storage in addition to being saved locally.
If credentials are missing the module silently does nothing —
local storage continues working exactly as before.

Setup:
  1. Create a free Supabase project at https://supabase.com
  2. In Storage, create two public buckets:
       authx-uploads      (original images)
       authx-watermarked  (watermarked images)
  3. Copy your project URL and anon key from Project Settings → API
  4. Set environment variables:
       SUPABASE_URL=https://xxxx.supabase.co
       SUPABASE_KEY=your-anon-key
     Either export them in your terminal or create a .env file and run:
       pip install python-dotenv
       Then add: from dotenv import load_dotenv; load_dotenv()
     at the top of app.py

No extra libraries are required if you skip cloud storage.
When enabled, pip install httpx is needed (usually already installed).
"""

import os
import logging

logger = logging.getLogger("authx.cloud")

SUPABASE_URL = os.getenv("SUPABASE_URL", "")
SUPABASE_KEY = os.getenv("SUPABASE_KEY", "")
ENABLED      = bool(SUPABASE_URL and SUPABASE_KEY)

if ENABLED:
    logger.info("Supabase cloud storage ENABLED")
else:
    logger.info("Cloud storage not configured — using local storage only")


def _headers():
    return {
        "apikey":        SUPABASE_KEY,
        "Authorization": f"Bearer {SUPABASE_KEY}",
        "Content-Type":  "application/octet-stream",
    }


def upload_file(local_path: str, bucket: str, remote_name: str) -> str | None:
    """
    Upload a local file to a Supabase Storage bucket.
    Returns the public URL on success, None on failure or if disabled.
    """
    if not ENABLED:
        return None
    try:
        import httpx
        with open(local_path, "rb") as f:
            data = f.read()
        url = f"{SUPABASE_URL}/storage/v1/object/{bucket}/{remote_name}"
        r   = httpx.put(url, content=data, headers=_headers(), timeout=30)
        if r.status_code in (200, 201):
            pub = f"{SUPABASE_URL}/storage/v1/object/public/{bucket}/{remote_name}"
            logger.info(f"Uploaded {remote_name} → {pub}")
            return pub
        logger.warning(f"Supabase upload failed: {r.status_code} {r.text}")
    except Exception as e:
        logger.warning(f"Cloud upload error: {e}")
    return None


def upload_original(local_path: str, filename: str) -> str | None:
    return upload_file(local_path, "authx-uploads", filename)


def upload_watermarked(local_path: str, filename: str) -> str | None:
    return upload_file(local_path, "authx-watermarked", filename)


def status() -> dict:
    return {
        "enabled": ENABLED,
        "provider": "Supabase" if ENABLED else "None",
        "url": SUPABASE_URL if ENABLED else "",
    }
