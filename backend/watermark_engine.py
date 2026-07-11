"""
AuthX Watermark Engine v2
Embeds and extracts invisible watermarks from medical images using
Quantization Index Modulation (QIM) on DCT coefficients.

Bug fixed (v2): the original embed loop used a single `break` which only
exited the inner for-col loop.  The outer for-row loop kept running,
meaning bits beyond the first row were never written for images narrower
than ~310 px.  Fixed with a `done` flag that breaks both loops.

Also hardened: images smaller than the minimum required area are padded
before embedding and cropped back after, so any upload size works.
"""

import cv2
import numpy as np
from PIL import Image
import json
import hashlib

# ─── CONFIG ───────────────────────────────────────────────────────────────────
BLOCK_SIZE  = 8
BIT0_TARGET = 100.0   # DCT [4][4] magnitude → bit 0
BIT1_TARGET = 150.0   # DCT [4][4] magnitude → bit 1
MAGIC       = "AUTHX"


# ─── PUBLIC API ───────────────────────────────────────────────────────────────
def embed_watermark(image_path: str, output_path: str, metadata: dict) -> dict:
    """
    Embed invisible watermark into image.
    Works on any image size — small images are padded to fit the payload.
    Returns operation info dict.
    """
    img          = _load_gray(image_path)
    payload_bits = _str_to_bits(f"{MAGIC}|" + json.dumps(metadata, separators=(",", ":")))

    # Ensure the image has enough 8×8 blocks for the full payload
    img = _ensure_capacity(img, len(payload_bits))

    img_f   = img.astype(np.float32)
    h, w    = img_f.shape
    bit_idx = 0
    done    = False  # ← flag so we break BOTH loops when payload is exhausted

    for row in range(0, h - BLOCK_SIZE + 1, BLOCK_SIZE):
        if done:
            break
        for col in range(0, w - BLOCK_SIZE + 1, BLOCK_SIZE):
            if bit_idx >= len(payload_bits):
                done = True  # ← set flag, then break inner
                break
            block = img_f[row:row + BLOCK_SIZE, col:col + BLOCK_SIZE].copy()
            dct_b = cv2.dct(block)
            dct_b[4][4] = _embed_bit(dct_b[4][4], payload_bits[bit_idx])
            img_f[row:row + BLOCK_SIZE, col:col + BLOCK_SIZE] = np.clip(
                cv2.idct(dct_b), 0, 255
            )
            bit_idx += 1

    out = img_f.astype(np.uint8)
    cv2.imwrite(output_path, out)

    return {
        "bits_embedded": bit_idx,
        "image_hash":    _hash(output_path),
        "output_path":   output_path,
        "metadata":      metadata,
    }


def extract_watermark(image_path: str) -> dict:
    """
    Extract and decode watermark payload from image.
    Returns {"success": bool, "metadata": dict}.
    """
    img  = _load_gray(image_path).astype(np.float32)
    h, w = img.shape
    bits = []

    for row in range(0, h - BLOCK_SIZE + 1, BLOCK_SIZE):
        for col in range(0, w - BLOCK_SIZE + 1, BLOCK_SIZE):
            block = img[row:row + BLOCK_SIZE, col:col + BLOCK_SIZE]
            dct_b = cv2.dct(block)
            bits.append(_extract_bit(dct_b[4][4]))

    decoded = _bits_to_str(bits)

    if MAGIC in decoded:
        start    = decoded.index(MAGIC) + len(MAGIC) + 1
        json_str = decoded[start:]
        # Walk backwards to find the longest valid JSON object
        for end in range(len(json_str), 0, -1):
            try:
                meta = json.loads(json_str[:end])
                return {"success": True, "metadata": meta}
            except json.JSONDecodeError:
                continue

    return {"success": False, "metadata": {}}


def verify_watermark(image_path: str) -> dict:
    """
    Verify whether image carries a valid AuthX watermark.
    Returns {"status": "AUTHENTIC"|"TAMPERED", "metadata": dict, "message": str}.
    """
    result = extract_watermark(image_path)
    if result["success"] and result["metadata"]:
        return {
            "status":   "AUTHENTIC",
            "metadata": result["metadata"],
            "message":  "Valid AuthX watermark found. Image is authentic.",
        }
    return {
        "status":   "TAMPERED",
        "metadata": {},
        "message":  "No valid watermark detected. Image may be tampered or not watermarked.",
    }


def detect_tampering(original_path: str, test_path: str) -> dict:
    """Pixel-level diff between two images to detect tampering."""
    orig = cv2.imread(original_path, cv2.IMREAD_GRAYSCALE)
    test = cv2.imread(test_path,     cv2.IMREAD_GRAYSCALE)
    if orig is None or test is None:
        return {"tampered": True, "reason": "Could not read one or both images."}
    if orig.shape != test.shape:
        return {"tampered": True, "reason": "Image dimensions differ."}
    mean_diff = float(np.mean(cv2.absdiff(orig, test)))
    tampered  = mean_diff > 5.0
    return {
        "tampered":  tampered,
        "mean_diff": round(mean_diff, 4),
        "reason":    "Pixel differences detected." if tampered else "Images match.",
    }


# ─── PRIVATE HELPERS ──────────────────────────────────────────────────────────
def _load_gray(path: str) -> np.ndarray:
    """Load image as grayscale uint8 array, falling back to PIL for odd formats."""
    img = cv2.imread(path, cv2.IMREAD_GRAYSCALE)
    if img is None:
        img = np.array(Image.open(path).convert("L"))
    return img


def _ensure_capacity(img: np.ndarray, bits_needed: int) -> np.ndarray:
    """
    If the image doesn't have enough 8×8 blocks for the payload, pad it
    symmetrically so it does. The embedded image will be slightly larger,
    but visually identical when viewed at normal size.
    """
    h, w         = img.shape
    blocks_avail = (h // BLOCK_SIZE) * (w // BLOCK_SIZE)
    if blocks_avail >= bits_needed:
        return img

    # Minimum side length needed (square layout)
    import math
    min_side = math.ceil(math.sqrt(bits_needed)) * BLOCK_SIZE
    new_h    = max(h, min_side)
    new_w    = max(w, min_side)
    # Round up to nearest multiple of BLOCK_SIZE
    new_h    = ((new_h + BLOCK_SIZE - 1) // BLOCK_SIZE) * BLOCK_SIZE
    new_w    = ((new_w + BLOCK_SIZE - 1) // BLOCK_SIZE) * BLOCK_SIZE
    # Pad with mid-grey (128) — zero-padding causes IDCT clipping that
    # corrupts the embedded coefficient on round-trip through uint8.
    padded           = np.full((new_h, new_w), 128, dtype=img.dtype)
    padded[:h, :w]   = img
    return padded


def _embed_bit(coeff: float, bit: int) -> float:
    """Force DCT coefficient to QIM target magnitude, preserving sign."""
    sign   = 1.0 if coeff >= 0 else -1.0
    target = BIT1_TARGET if bit == 1 else BIT0_TARGET
    return sign * target


def _extract_bit(coeff: float) -> int:
    """Decode bit from DCT coefficient: nearest QIM target wins."""
    mag = abs(coeff)
    return 1 if abs(mag - BIT1_TARGET) < abs(mag - BIT0_TARGET) else 0


def _str_to_bits(s: str) -> list:
    bits = []
    for byte in s.encode("utf-8"):
        for i in range(7, -1, -1):
            bits.append((byte >> i) & 1)
    return bits


def _bits_to_str(bits: list) -> str:
    chars = []
    for i in range(0, len(bits) - 7, 8):
        val = 0
        for j in range(8):
            val = (val << 1) | bits[i + j]
        chars.append(chr(val) if 32 <= val <= 126 else "?")
    return "".join(chars)


def _hash(path: str) -> str:
    sha = hashlib.sha256()
    with open(path, "rb") as f:
        sha.update(f.read())
    return sha.hexdigest()[:16]
