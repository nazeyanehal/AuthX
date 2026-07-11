/*
 * AuthX – ESP32 Hardware Module v2.0
 * Hardware: ESP32-WROOM-32D + RC522 RFID + SSD1306 OLED + DS3231 RTC
 *           + Green LED + Red LED + Active Buzzer
 *
 * ── Wiring ────────────────────────────────────────────────────────────────────
 *  RC522 RFID  : SDA→GPIO5   SCK→GPIO18  MOSI→GPIO23  MISO→GPIO19
 *                RST→GPIO4   3.3 V / GND
 *  OLED SSD1306: SDA→GPIO21  SCL→GPIO22  (I2C, shared with RTC)
 *  DS3231 RTC  : SDA→GPIO21  SCL→GPIO22
 *  Green LED   : GPIO26  (via 220 Ω resistor to GND)
 *  Red LED     : GPIO27  (via 220 Ω resistor to GND)
 *  Active Buzzer: GPIO25  (active-high)
 *
 * ── Libraries (Arduino Library Manager) ────────────────────────────────────
 *  MFRC522          by GithubCommunity
 *  Adafruit SSD1306 by Adafruit
 *  Adafruit GFX     by Adafruit
 *  RTClib           by Adafruit
 *
 * ── Board settings ─────────────────────────────────────────────────────────
 *  Board      : ESP32 Dev Module
 *  Baud rate  : 115200
 *
 * ── Serial protocol (ESP32 → PC) ───────────────────────────────────────────
 *  READY                                     boot complete, awaiting card
 *  AUTH,C2 28 8A 04,DR_BOB,2026-06-22,08:45:31   authorised scan
 *  DENY,15 BA D6 05,2026-06-22,08:47:05           denied scan
 *
 * ── Serial protocol (PC → ESP32) ──────────────────────────────────────────
 *  WM_NOTIFY,<patient_id>,<time>\n          watermark done → OLED + beep
 */

#include <SPI.h>
#include <MFRC522.h>
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <RTClib.h>

// ─── PIN DEFINITIONS ──────────────────────────────────────────────────────────
#define RFID_SDA_PIN    5
#define RFID_RST_PIN    4
#define GREEN_LED_PIN  26
#define RED_LED_PIN    27
#define BUZZER_PIN     25

// ─── OLED ─────────────────────────────────────────────────────────────────────
#define SCREEN_WIDTH  128
#define SCREEN_HEIGHT  64
#define OLED_RESET     -1
#define OLED_ADDR    0x3C

// ─── SINGLE AUTHORISED CARD ──────────────────────────────────────────────────
// Blue keychain: C2 28 8A 04
const byte AUTH_UID[4]   = {0xC2, 0x28, 0x8A, 0x04};
const char AUTH_NAME[]   = "DR_BOB";        // underscore kept for Serial CSV
const char AUTH_DISPLAY[] = "DR. BOB";      // human-readable for OLED

// ─── OBJECTS ──────────────────────────────────────────────────────────────────
MFRC522          rfid(RFID_SDA_PIN, RFID_RST_PIN);
Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, OLED_RESET);
RTC_DS3231       rtc;
bool             rtcOK = false;

// ─── SETUP ────────────────────────────────────────────────────────────────────
void setup() {
  Serial.begin(115200);
  delay(200);

  // GPIO
  pinMode(GREEN_LED_PIN, OUTPUT);
  pinMode(RED_LED_PIN,   OUTPUT);
  pinMode(BUZZER_PIN,    OUTPUT);
  allOff();

  // OLED
  Wire.begin();
  if (display.begin(SSD1306_SWITCHCAPVCC, OLED_ADDR)) {
    showBoot();
  } else {
    Serial.println("[WARN] OLED not found");
  }

  // RTC
  if (rtc.begin()) {
    rtcOK = true;
    if (rtc.lostPower()) {
      rtc.adjust(DateTime(F(__DATE__), F(__TIME__)));
    }
  } else {
    Serial.println("[WARN] DS3231 not found – using uptime");
  }

  // RFID
  SPI.begin();
  rfid.PCD_Init();

  // Signal boot complete to Python backend
  Serial.println("READY");
  showIdle();
}

// ─── LOOP ─────────────────────────────────────────────────────────────────────
void loop() {
  // 1. Check for incoming Serial command from Python
  checkSerial();

  // 2. Check for RFID card
  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) {
    delay(80);
    return;
  }

  // Build UID string "C2 28 8A 04"
  String uidStr = buildUID(rfid.uid.uidByte, rfid.uid.size);

  // Get timestamp
  String dateStr = "";
  String timeStr = "";
  getTimestamp(dateStr, timeStr);

  if (isAuthorised(rfid.uid.uidByte, rfid.uid.size)) {
    // ── AUTHORISED ────────────────────────────────────────────────────────
    // Serial message → Python (CSV, no spaces in doctor name)
    Serial.print("AUTH,");
    Serial.print(uidStr);
    Serial.print(",");
    Serial.print(AUTH_NAME);
    Serial.print(",");
    Serial.print(dateStr);
    Serial.print(",");
    Serial.println(timeStr);

    showAuthorised(uidStr, dateStr, timeStr);
    greenBlink(3);
    beep(1000, 250);

  } else {
    // ── UNAUTHORISED ──────────────────────────────────────────────────────
    Serial.print("DENY,");
    Serial.print(uidStr);
    Serial.print(",");
    Serial.print(dateStr);
    Serial.print(",");
    Serial.println(timeStr);

    showDenied(uidStr, timeStr);
    redBlink(5);
    beepDeny();
  }

  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();
  delay(2500);
  showIdle();
}

// ─── SERIAL COMMAND HANDLER ──────────────────────────────────────────────────
// Handles:
//   WM_NOTIFY,<patient_id>,<time>
//   SET_TIME,YYYY-MM-DD,HH:MM:SS
void checkSerial() {
  if (!Serial.available()) return;
  String line = Serial.readStringUntil('\n');
  line.trim();

  if (line.startsWith("WM_NOTIFY")) {
    // Parse patient_id and time
    int c1 = line.indexOf(',');
    int c2 = line.indexOf(',', c1 + 1);
    String pid = (c1 >= 0 && c2 > c1) ? line.substring(c1 + 1, c2) : "---";
    String wt  = (c2 >= 0)             ? line.substring(c2 + 1)     : "---";
    showWatermarked(pid, wt);
    greenBlink(2);
    beep(1200, 150);
    delay(3000);
    showIdle();

  } else if (line.startsWith("SET_TIME")) {
    // SET_TIME,YYYY-MM-DD,HH:MM:SS
    // Sent by the Python backend immediately after it receives READY.
    // Synchronises the DS3231 to the PC clock so the RTC always shows
    // the correct date even if the backup battery is flat.
    int c1 = line.indexOf(',');           // after "SET_TIME"
    int c2 = line.indexOf(',', c1 + 1);  // after date

    if (c1 < 0 || c2 < 0) return;        // malformed — ignore

    String datePart = line.substring(c1 + 1, c2); // "YYYY-MM-DD"
    String timePart = line.substring(c2 + 1);      // "HH:MM:SS"

    // Parse date: YYYY-MM-DD
    int yr  = datePart.substring(0, 4).toInt();
    int mo  = datePart.substring(5, 7).toInt();
    int dy  = datePart.substring(8, 10).toInt();

    // Parse time: HH:MM:SS
    int hr  = timePart.substring(0, 2).toInt();
    int mn  = timePart.substring(3, 5).toInt();
    int sc  = timePart.substring(6, 8).toInt();

    // Basic sanity check before touching the RTC
    if (yr >= 2024 && yr <= 2099 && mo >= 1 && mo <= 12 &&
        dy >= 1  && dy <= 31  && hr >= 0 && hr <= 23 &&
        mn >= 0  && mn <= 59  && sc >= 0 && sc <= 59) {

      if (rtcOK) {
        rtc.adjust(DateTime(yr, mo, dy, hr, mn, sc));
        Serial.print("[RTC] Time synchronized: ");
        Serial.print(datePart);
        Serial.print(" ");
        Serial.println(timePart);
        // Refresh the idle screen so the new time shows immediately
        showIdle();
      } else {
        Serial.println("[RTC] SET_TIME received but DS3231 not available");
      }
    } else {
      Serial.println("[RTC] SET_TIME rejected — values out of range");
    }
  }
}

// ─── AUTH CHECK ───────────────────────────────────────────────────────────────
bool isAuthorised(byte* uid, byte size) {
  if (size != 4) return false;
  for (byte i = 0; i < 4; i++) {
    if (uid[i] != AUTH_UID[i]) return false;
  }
  return true;
}

// ─── HELPERS ──────────────────────────────────────────────────────────────────
String buildUID(byte* uid, byte size) {
  String s = "";
  for (byte i = 0; i < size; i++) {
    if (uid[i] < 0x10) s += "0";
    s += String(uid[i], HEX);
    if (i < size - 1) s += " ";
  }
  s.toUpperCase();
  return s;
}

void getTimestamp(String &dateOut, String &timeOut) {
  if (rtcOK) {
    DateTime now = rtc.now();
    char d[12], t[10];
    snprintf(d, sizeof(d), "%04d-%02d-%02d", now.year(), now.month(), now.day());
    snprintf(t, sizeof(t), "%02d:%02d:%02d", now.hour(), now.minute(), now.second());
    dateOut = String(d);
    timeOut = String(t);
  } else {
    unsigned long s = millis() / 1000;
    dateOut = "0000-00-00";
    timeOut = String(s) + "s";
  }
}

void allOff() {
  digitalWrite(GREEN_LED_PIN, LOW);
  digitalWrite(RED_LED_PIN,   LOW);
  digitalWrite(BUZZER_PIN,    LOW);
}

// ─── DISPLAY FUNCTIONS ────────────────────────────────────────────────────────
void showBoot() {
  display.clearDisplay();
  display.setTextColor(SSD1306_WHITE);
  display.setTextSize(2);
  display.setCursor(18, 8);
  display.println("AuthX");
  display.setTextSize(1);
  display.setCursor(6, 34);
  display.println("Med. Image Auth v2.0");
  display.setCursor(18, 48);
  display.println("Initializing...");
  display.display();
  delay(2000);
}

void showIdle() {
  display.clearDisplay();
  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);
  display.setCursor(4, 0);
  display.println("[ AuthX System ]");
  display.drawFastHLine(0, 10, 128, SSD1306_WHITE);
  display.setCursor(14, 20);
  display.println("Scan RFID Card");
  display.setCursor(10, 32);
  display.println("to authenticate.");
  if (rtcOK) {
    DateTime now = rtc.now();
    char buf[18];
    snprintf(buf, sizeof(buf), "%02d:%02d  %02d/%02d/%04d",
             now.hour(), now.minute(), now.day(), now.month(), now.year());
    display.setCursor(2, 52);
    display.println(buf);
  }
  display.display();
}

void showAuthorised(String uid, String date, String time) {
  display.clearDisplay();
  display.fillRect(0, 0, 128, 13, SSD1306_WHITE);
  display.setTextColor(SSD1306_BLACK);
  display.setTextSize(1);
  display.setCursor(12, 3);
  display.println(">> AUTHORIZED <<");
  display.setTextColor(SSD1306_WHITE);
  display.setCursor(0, 16);
  display.print("Dr: "); display.println(AUTH_DISPLAY);
  display.setCursor(0, 27);
  display.print("UID: "); display.println(uid);
  display.setCursor(0, 38);
  display.print("Date: "); display.println(date);
  display.setCursor(0, 49);
  display.print("Time: "); display.println(time);
  display.display();
}

void showDenied(String uid, String time) {
  display.clearDisplay();
  display.fillRect(0, 0, 128, 13, SSD1306_WHITE);
  display.setTextColor(SSD1306_BLACK);
  display.setTextSize(1);
  display.setCursor(8, 3);
  display.println("!! ACCESS DENIED !!");
  display.setTextColor(SSD1306_WHITE);
  display.setCursor(0, 17);
  display.println("UNKNOWN CARD");
  display.setCursor(0, 29);
  display.print("UID: "); display.println(uid);
  display.setCursor(0, 41);
  display.print("Time: "); display.println(time);
  display.setCursor(0, 53);
  display.println("Unauthorized");
  display.display();
}

void showWatermarked(String pid, String wtime) {
  display.clearDisplay();
  display.fillRect(0, 0, 128, 13, SSD1306_WHITE);
  display.setTextColor(SSD1306_BLACK);
  display.setTextSize(1);
  display.setCursor(4, 3);
  display.println("IMAGE WATERMARKED");
  display.setTextColor(SSD1306_WHITE);
  display.setCursor(0, 17);
  display.print("Patient: "); display.println(pid);
  display.setCursor(0, 29);
  display.print("Time: "); display.println(wtime);
  display.setCursor(0, 43);
  display.println("Watermark embedded");
  display.setCursor(0, 54);
  display.println("successfully.");
  display.display();
}

// ─── LED & BUZZER ─────────────────────────────────────────────────────────────
void greenBlink(int n) {
  for (int i = 0; i < n; i++) {
    digitalWrite(GREEN_LED_PIN, HIGH); delay(220);
    digitalWrite(GREEN_LED_PIN, LOW);  delay(100);
  }
}

void redBlink(int n) {
  for (int i = 0; i < n; i++) {
    digitalWrite(RED_LED_PIN, HIGH); delay(160);
    digitalWrite(RED_LED_PIN, LOW);  delay(100);
  }
}

void beep(int freq, int ms) {
  tone(BUZZER_PIN, freq, ms);
  delay(ms + 60);
  noTone(BUZZER_PIN);
}

void beepDeny() {
  for (int i = 0; i < 3; i++) {
    tone(BUZZER_PIN, 380, 110);
    delay(200);
    noTone(BUZZER_PIN);
  }
}
