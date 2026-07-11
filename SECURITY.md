# Security Policy

## ⚠️ Project Status

AuthX is a **final year academic prototype**, demonstrated on a single workstation.
It has **not** undergone formal security auditing or penetration testing, and it is
**not certified or approved for use in any real clinical, diagnostic, or production
healthcare environment**. Please treat it as a research/portfolio artifact, not a
production-ready security product.

That said, we take reported vulnerabilities seriously and want to know about them.

---

## Supported Versions

| Version | Supported |
|---|---|
| 3.x (current, `main`) | ✅ |
| 2.x and earlier | ❌ (superseded prototype stages) |

---

## Reporting a Vulnerability

**Please do not open a public GitHub issue for security vulnerabilities.**

Instead, report it privately using one of these channels:

1. **GitHub Security Advisories** (preferred) — use the "Report a vulnerability"
   button under the repository's **Security** tab.
2. **Direct contact** — reach out to the maintainers via the contact details in
   [CREDITS.md](./CREDITS.md).

Please include:
- A description of the vulnerability and its potential impact
- Steps to reproduce (proof-of-concept code or requests, if applicable)
- Which component is affected (backend API, watermark engine, serial protocol,
  frontend, or firmware)
- Any suggested remediation, if you have one

We aim to acknowledge reports within **5 business days** and provide a status
update or resolution timeline within **14 days**.

---

## Known Limitations (Not Bugs, But Worth Knowing)

These are documented, accepted limitations of the current prototype rather than
undisclosed vulnerabilities — but we list them here for transparency:

- **RFID UID cloning:** The system uses basic (non-cryptographic) Mifare-compatible
  UIDs. These can, in principle, be cloned with inexpensive hardware. See
  [FUTURE_SCOPE.md](./FUTURE_SCOPE.md) for the planned migration to
  cryptographically-secure tags.
- **No TLS by default:** The FastAPI backend and Next.js frontend communicate over
  plain HTTP on `localhost` in the default development setup. Do not expose the
  backend directly to an untrusted network without placing it behind TLS
  termination (e.g. a reverse proxy with HTTPS).
- **CORS is scoped to `localhost:3000`:** If you deploy the frontend elsewhere,
  update `allow_origins` in `backend/app.py` accordingly — do not set it to `"*"`
  in any deployment handling real data.
- **No authentication on `/verify` or `/history`:** By design, watermark
  verification is meant to be checkable without RFID authentication (so a
  downstream viewer without workstation access can still verify an image).
  `/history` and `/audit` are similarly open in this prototype. If deploying
  beyond a trusted local network, add an authorization layer in front of these
  endpoints.
- **Supabase keys:** If you enable optional cloud storage, keep `SUPABASE_KEY` in
  your local `.env` file only. Never commit real credentials — see
  `backend/.env.example` for the expected format, and confirm `.env` is listed in
  `.gitignore` (it is, by default).

---

## Responsible Disclosure

We ask that you give us a reasonable opportunity to address any reported issue
before public disclosure. We're happy to credit researchers who report valid
issues responsibly in the project's release notes, unless you prefer to remain
anonymous.
