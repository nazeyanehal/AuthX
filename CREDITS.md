# Credits & Acknowledgements

## 👩‍💻 Project Team

| Name | Roll No. | Registration No. | Role |
|---|---|---|---|
| **Nazeya Nehal** | 11700322064 | 221170110187 of 2022-23 | Project Lead — Backend architecture, DCT/QIM watermark engine, frontend, ESP32 firmware integration, documentation |
| **Sohini Kundu** | 11700322053 | 221170110217 of 2022-23 | Hardware design and assembly, testing & validation |
| **Nisha Vidyarthi** | 11700322071 | 221170110189 of 2022-23 | Literature survey, documentation, testing |

---

## 🎓 Academic Supervision

**Dr. Abhishek Basu**
Assistant Professor, Department of Electronics & Communication Engineering
RCC Institute of Information Technology

For invaluable guidance, patience, and encouragement throughout the three
semesters over which this project evolved from an initial watermarking study
into the fully integrated system documented in this repository.

**Dr. Pampa Debnath**
Head of the Department, Department of Electronics & Communication Engineering
RCC Institute of Information Technology

For continual support and for providing the laboratory facilities used in
hardware development and testing.

---

## 🏫 Institution

**RCC Institute of Information Technology**
Department of Electronics & Communication Engineering
Affiliated to Maulana Abul Kalam Azad University of Technology (MAKAUT),
West Bengal
Canal South Road, Beliaghata, Kolkata – 700015

This project was submitted as a Final Year Project Report in partial
fulfilment of the requirements for the degree of Bachelor of Technology in
Electronics & Communication Engineering, July 2026.

---

## 🛠️ Technologies & Open-Source Projects

AuthX builds on the excellent work of the following open-source projects and
libraries:

| Project | Use in AuthX |
|---|---|
| [FastAPI](https://fastapi.tiangolo.com/) | Backend REST framework |
| [Uvicorn](https://www.uvicorn.org/) | ASGI server |
| [OpenCV](https://opencv.org/) (`opencv-python`) | DCT/IDCT operations, image I/O |
| [NumPy](https://numpy.org/) | Array processing for watermark engine |
| [Pillow](https://python-pillow.org/) | Image format fallback loading |
| [PySerial](https://pyserial.readthedocs.io/) | USB serial bridge to ESP32 |
| [Next.js](https://nextjs.org/) | Frontend framework |
| [React](https://react.dev/) | UI component model |
| [Tailwind CSS](https://tailwindcss.com/) | Frontend styling |
| [TypeScript](https://www.typescriptlang.org/) | Frontend type safety |
| [MFRC522 Arduino Library](https://github.com/miguelbalboa/rfid) (GithubCommunity) | RFID reader driver |
| [Adafruit SSD1306](https://github.com/adafruit/Adafruit_SSD1306) | OLED display driver |
| [Adafruit GFX Library](https://github.com/adafruit/Adafruit-GFX-Library) | Graphics primitives for OLED |
| [RTClib](https://github.com/adafruit/RTClib) (Adafruit) | DS3231 RTC driver |
| [Espressif ESP32 Arduino Core](https://github.com/espressif/arduino-esp32) | ESP32 firmware platform |
| [Supabase](https://supabase.com/) | Optional cloud storage backend |

---

## 📚 Reference Literature

The watermarking approach and comparative technique analysis draws on prior
published work, most significantly:

- B. Chen and G. W. Wornell, *"Quantization index modulation: A class of
  provably good methods for digital watermarking and information
  embedding,"* IEEE Trans. Inf. Theory, vol. 47, no. 4, pp. 1423–1443, 2001 —
  the foundational QIM technique underpinning the watermark engine.
- N. A. Memon and S. A. M. Gilani, *"Watermarking of chest CT scan medical
  images for content authentication,"* Int. J. Comput. Math., vol. 88, no. 2,
  pp. 265–280, 2011.
- A. Al-Haj, *"Combined DWT-DCT digital image watermarking,"* J. Comput.
  Sci., vol. 3, no. 9, pp. 740–746, 2007.

The full reference list is available in the project's final year report
(Chapter References).

---

## 🙏 Personal Thanks

The team thanks their families and friends for their constant encouragement
and support throughout the course of this project, and the Department of
ECE's faculty and lab staff for providing the equipment and workspace used
in hardware development and testing.

---

## 📬 Contact

For questions, collaboration inquiries, or permission requests related to
this project's [License](./LICENSE), please reach out via the repository's
GitHub Issues, or through the project maintainers' listed institutional
contact channels.
