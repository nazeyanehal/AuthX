# Image & Screenshot Catalogue

Full catalogue of all screenshots, hardware photographs, and architecture
diagrams included in this repository, organised by folder and cross-
referenced against the figures in the original project report.

All paths are relative to the repository root.

---

## `assets/architecture/` — System Design Diagrams

| File | Report Figure | Description |
|---|---|---|
| `fig5.1_system_architecture.png` | Fig. 5.1 | Three-layer AuthX system architecture — hardware, application, presentation layers, and the channels connecting them |
| `fig5.2_data_flow_diagram.png` | Fig. 5.2 | Level-1 Data Flow Diagram — five processes (RFID Authentication, Watermark Embedding, Storage & Logging, Watermark Verification, Audit & Reporting) around four data stores |
| `fig5.3_er_diagram.png` | Fig. 5.3 | Entity-Relationship Diagram of the `images` / `rfid_cards` / `audit_logs` schema |
| `fig5.4_sequence_diagram.png` | Fig. 5.4 | Sequence diagram of a complete doctor session, from RFID scan through watermark verification |
| `fig5.5_activity_diagram.png` | Fig. 5.5 | Swim-lane activity diagram separating doctor, hardware, and software responsibilities |

## `assets/hardware/` — Circuit Diagram & Photographs

| File | Report Figure | Description |
|---|---|---|
| `fig6.1_circuit_diagram.png` | Fig. 6.1 | Full circuit diagram — ESP32, RC522, DS3231, OLED, LEDs, buzzer, and pin mapping |
| `fig6.2_assembled_prototype.png` | Fig. 6.2 | Assembled prototype — OLED, buzzer, and RC522 wired on breadboard |
| `fig6.3_rfid_tags.png` | Fig. 6.3 | RC522 reader with the authorised blue keychain and unregistered white card tags used for testing |
| `fig6.4_oled_boot_splash.png` | Fig. 6.4 | OLED boot splash — "AuthX Med. Image Auth v2.0, Initializing…" |
| `fig6.5_oled_idle_prompt.png` | Fig. 6.5 | OLED idle prompt — "Scan RFID Card to authenticate" with live RTC time/date |
| `fig6.6_oled_authorised.png` | Fig. 6.6 | OLED authorised-scan result — physician name, UID, and DS3231 timestamp |
| `fig6.7_oled_denied.png` | Fig. 6.7 | OLED denied-scan result for an unregistered card UID |

## `assets/screenshots/` — Application UI, Module by Module

| File | Report Figure | Module | Description |
|---|---|---|---|
| `fig9.1_system_locked.png` | Fig. 9.1 | Lock Screen | `SYSTEM LOCKED` overlay shown before any RFID authentication |
| `fig9.2_access_denied.png` | Fig. 9.2 | Lock Screen | `ACCESS DENIED` panel for an unregistered RFID card scan |
| `fig9.3_hardware_status_upload.png` | Fig. 9.3 | Workspace | Hardware Status panel and the start of the Image Upload module after successful authentication |
| `fig9.4_diagnosis_verification.png` | Fig. 9.4 | Workspace | Diagnosis/notes fields and the (empty) Watermark Verification module |
| `fig9.5_upload_xray_loaded.png` | Fig. 9.5 | Workspace | Upload panel with a wrist X-ray loaded and patient metadata completed |
| `fig9.6_watermark_result.png` | Fig. 9.6 | Workspace | Watermark Result panel — original vs. watermarked comparison and embedded payload |
| `fig9.7_verification_authentic.png` | Fig. 9.7 | Workspace | Verification result — `AUTHENTIC` status with fully recovered payload |
| `fig9.8_gallery.png` | Fig. 9.8 | Gallery | Thumbnail grid of watermarked images |
| `fig9.9_history.png` | Fig. 9.9 | History | Tabular record view showing watermarked, authentic, and tampered records |
| `fig9.10_rfid_management.png` | Fig. 9.10 | RFID Mgmt | Registered cards table and new-card registration form |
| `fig9.11_audit_log.png` | Fig. 9.11 | Audit Log | Chronological system event trail |
| `fig9.12_system_status.png` | Fig. 9.12 | System | Six-panel live health check of every subsystem |

---

## Diagram Source (Mermaid)

All architecture and flowchart diagrams embedded in the Markdown
documentation (README, ARCHITECTURE.md, docs/*.md) are written directly as
[Mermaid](https://mermaid.js.org/) code blocks, which GitHub renders natively
— no separate image export is required to view them on GitHub. The static
PNG versions in `assets/architecture/` are the originals from the project
report and are kept for reference / non-Mermaid-rendering contexts (e.g.
PDF export).

| Diagram | Where to Find the Mermaid Source |
|---|---|
| System Architecture | [README.md § Software Architecture](../README.md#-software-architecture) |
| Data Flow Diagram | [ARCHITECTURE.md § 2](../ARCHITECTURE.md#2-data-flow-diagram-level-1) |
| ER Diagram | [ARCHITECTURE.md § 3](../ARCHITECTURE.md#3-database-entity-relationship-diagram) |
| Sequence Diagram | [ARCHITECTURE.md § 4](../ARCHITECTURE.md#4-sequence-diagram--end-to-end-session) |
| Activity Diagram | [ARCHITECTURE.md § 5](../ARCHITECTURE.md#5-activity-diagram--doctor-workstation-session-swim-lane) |
| Overall System Flowchart | [ARCHITECTURE.md § 6](../ARCHITECTURE.md#6-overall-system-flowchart) |
| RFID Authentication Flowchart | [ARCHITECTURE.md § 7](../ARCHITECTURE.md#7-rfid-authentication-flowchart) |
| Watermark Embedding Flowchart | [README.md § Watermarking Process](../README.md#️-watermarking-process) / [ARCHITECTURE.md § 8](../ARCHITECTURE.md#8-watermark-embedding-flowchart-dctqim) |
| Verification Flowchart | [ARCHITECTURE.md § 9](../ARCHITECTURE.md#9-watermark-verification--tamper-detection-flowchart) |
| API Request Flow | [ARCHITECTURE.md § 10](../ARCHITECTURE.md#10-api-request-flow) |
| Project Evolution Timeline | [ARCHITECTURE.md § 11](../ARCHITECTURE.md#11-overall-project-workflow-three-semester-evolution) |

---

## Usage Notes for Contributors

- When adding new screenshots, follow the existing naming convention:
  `figN.M_short_description.png`, matching the report figure numbering where
  applicable, or a sequential local numbering scheme for new additions.
- Keep images reasonably compressed (PNG, optimised) — screenshots in this
  repository are already sized appropriately for README/docs embedding
  (rendered at ~400–700px wide in most contexts).
- Prefer Mermaid diagrams over static images for anything that might need to
  be updated later — Mermaid source is far easier to revise than
  re-exporting a diagram tool's PNG output, and renders natively on GitHub
  without any build step.
