# Contributing to AuthX

First off — thank you for your interest in AuthX. This project began as an academic
final year project and is shared publicly primarily as a **portfolio and reference
work**. Because it carries an **All Rights Reserved** license (see [LICENSE](./LICENSE))
and a pending copyright registration (Diary No. SW-31967/2026-CO), contribution works
a little differently than on a typical open-source MIT/Apache project. Please read this
document before opening an issue or pull request.

---

## 📋 Before You Contribute

Because of the licensing model:

- **Bug reports, discussion, and suggestions are always welcome** — open an issue.
- **Pull requests are welcome for review**, but merging any external contribution
  requires the contributor to agree that their contribution becomes part of the
  authors' copyrighted work (see the [Contributor Agreement](#-contributor-agreement)
  below). This keeps the project's copyright status clean and unambiguous.
- **Forking for personal learning/review is fine**; redistributing a fork, or using
  the code in another project or academic submission, is not permitted under the
  current license without written permission — see [LICENSE](./LICENSE).

If you only want to **study** the code (e.g. to understand DCT/QIM watermarking or
RFID/ESP32 integration patterns), you don't need to do anything special — just read
away, and feel free to open an issue if something is unclear.

---

## 🐛 Reporting Bugs

1. Search existing issues first to avoid duplicates.
2. Open a new issue with:
   - A clear, descriptive title
   - Steps to reproduce
   - Expected vs. actual behaviour
   - Environment details (OS, Python version, Node version, ESP32 board variant)
   - Logs / screenshots where relevant (redact any real patient data if testing
     against real images)

For hardware-related bugs, please include:
   - Which components are wired (RC522 / OLED / DS3231 / LEDs / buzzer)
   - Serial Monitor output at the time of the issue
   - Whether the issue is reproducible with the demonstration RFID cards

## 🔒 Reporting Security Issues

Please **do not** open a public issue for security vulnerabilities. See
[SECURITY.md](./SECURITY.md) for the responsible disclosure process.

---

## 💡 Suggesting Enhancements

Enhancement suggestions are tracked as GitHub issues. Please include:
- The problem your suggestion solves
- A description of the proposed behaviour
- Any relevant references (papers, similar implementations) if applicable

Good candidate areas are listed in [FUTURE_SCOPE.md](./FUTURE_SCOPE.md) — cryptographic
RFID tags, ROI-aware/reversible watermarking, DICOM support, server-authoritative
firmware, multi-workstation federation, and a mobile verification app.

---

## 🔧 Development Setup

See [INSTALLATION.md](./INSTALLATION.md) for the full step-by-step setup. In short:

```bash
# Backend
cd backend
python -m venv venv && source venv/bin/activate
pip install -r requirements.txt
uvicorn app:app --reload

# Frontend
cd frontend
npm install
npm run dev

# Firmware
# Open hardware/authx/authx.ino in Arduino IDE, install the libraries
# listed in the file header, select "ESP32 Dev Module", and upload.
```

---

## 🧭 Code Style

- **Python (backend):** Follow PEP 8. Keep functions small and single-purpose,
  mirroring the existing style in `watermark_engine.py` and `database.py`
  (docstrings explaining *why*, not just *what*). Use type hints where practical.
- **TypeScript/React (frontend):** Match the existing component structure in
  `page.tsx`. Prefer explicit prop types over `any`. Keep Tailwind utility classes
  grouped logically (layout → spacing → color → state).
- **C++ (firmware):** Keep the existing section-comment style (`// ─── SECTION ───`).
  Avoid blocking delays inside the RFID polling loop beyond what's already present.
- **Commit messages:** Use clear, imperative-mood messages, e.g.
  `Fix watermark padding for images under 64x64`, not `fixed bug`.

---

## ✅ Pull Request Process

1. Fork the repository (for personal review/testing) or work on a branch if you have
   write access.
2. Make your changes, keeping them focused — one logical change per PR.
3. Test:
   - Backend: verify `/upload` → `/verify` round-trips correctly with a sample image.
   - Frontend: confirm the affected tab renders and functions with `npm run dev`.
   - Firmware: confirm the affected serial messages still parse correctly in
     `serial_listener.py`.
4. Update relevant documentation (README, API_DOCUMENTATION.md, etc.) if behaviour
   changes.
5. Open a pull request describing **what** changed and **why**.
6. A maintainer will review, request changes if needed, and merge.

---

## 📝 Contributor Agreement

By submitting a pull request, you agree that:

1. Your contribution is your own original work (or you have the right to submit it).
2. You grant the AuthX authors (Nazeya Nehal, Sohini Kundu, Nisha Vidyarthi) a
   perpetual, irrevocable right to use, modify, and include your contribution as
   part of the AuthX project under the terms of the project's [LICENSE](./LICENSE).
3. You understand this project is not distributed under a permissive open-source
   license, and your contribution becomes part of the authors' copyrighted work
   once merged.

If you're not comfortable with this, you're still very welcome to open issues,
report bugs, and discuss ideas — just skip the pull request.

---

## 🙏 Code of Conduct

All interactions in this repository are governed by our
[Code of Conduct](./CODE_OF_CONDUCT.md). Please read it before participating.

---

Thank you for helping make AuthX better!
