# ESP32 Smart Well Water Pump Firmware

Firmware Arduino C++ untuk ESP32 DevKit yang menjalankan seluruh logika kontrol dan proteksi pompa air secara lokal (otonom), serta menyediakan HTTP REST API untuk **SMART WELL IoT DASHBOARD**.

## Pinout Default (`config.h`)

| Komponen | Pin ESP32 | Keterangan |
|---|---|---|
| JSN-SR04T `TRIG` | `GPIO 5` | Trigger pulsa ultrasonik |
| JSN-SR04T `ECHO` | `GPIO 18` | Echo input *(gunakan voltage divider 5V -> 3.3V jika modul disuplai 5V)* |
| YF-S201 `SIGNAL` | `GPIO 27` | Input pulsa water flow sensor (`INPUT_PULLUP` + interrupt) |
| Relay Pompa `IN` | `GPIO 26` | Output kontrol relay (selalu `OFF` saat boot/reset) |

## Konfigurasi Sebelum Upload

1. Buka folder `esp32-firmware` dan buka `smart_well_esp32.ino` di **Arduino IDE**.
2. Edit `config.h`:
   - Isi `WIFI_SSID` dan `WIFI_PASSWORD` sesuai jaringan Wi-Fi lokal Anda.
   - Sesuaikan `RELAY_ACTIVE_HIGH` (`false` untuk modul relay active-LOW, `true` untuk active-HIGH).
   - Sesuaikan jarak kalibrasi default tandon (`DEFAULT_TANK_EMPTY_DISTANCE_CM` dan `DEFAULT_TANK_FULL_DISTANCE_CM`) — nilai ini juga bisa diubah langsung melalui menu **Pengaturan Sensor** di dashboard web.
3. Di Arduino IDE:
   - Install board **esp32 by Espressif Systems** melalui Boards Manager.
   - Pilih board **ESP32 Dev Module**.
   - Pilih port serial ESP32 dan klik **Upload**.
4. Buka **Serial Monitor** (baudrate `115200`) untuk melihat alamat IP lokal ESP32 (contoh: `192.168.1.105`).

## Logika Keselamatan Lokal (Non-Blocking `millis()`)

- **Startup Failsafe**: Relay dipaksa `OFF` segera saat ESP32 menyala atau reset.
- **Dry-Run Protection (5 detik)**: Saat pompa menyala, ESP32 memberi masa startup 5 detik (`DEFAULT_DRY_RUN_TIMEOUT_MS`). Jika setelah 5 detik debit air `< minFlowRateLpm`, pompa langsung dimatikan dan alarm `DRY_RUN_DETECTED` aktif.
- **Flow Stabilization (10 detik)**: Jika debit air terdeteksi stabil selama 10 detik (`DEFAULT_FLOW_CONFIRM_TIME_MS`), status berubah menjadi `PUMP RUNNING NORMAL`.
- **Loss of Flow Protection**: Jika aliran air hilang saat pompa berjalan normal, pompa langsung dimatikan dan alarm `DRY_RUN_DETECTED` aktif.
- **Tank Full & Hysteresis**: Jika level air `>= 95%`, pompa otomatis mati dan tidak menyala otomatis lagi hingga level turun `<= 30%`. Tombol `MANUAL` tidak dapat memaksa pompa menyala ketika tandon penuh atau ada alarm aktif.
- **Sensor Error Failsafe**: Jika pembacaan ultrasonik timeout atau di luar jangkauan valid selama 5 sampel berturut-turut, pompa dimatikan dan alarm `SENSOR_ERROR` aktif.

## Endpoint HTTP REST API

- `GET /api/status` — Mengambil status lengkap sistem, telemetri, konfigurasi, dan log terbaru.
- `POST /api/pump` — Body JSON `{"state": "ON"}` atau `{"state": "OFF"}`.
- `POST /api/mode` — Body JSON `{"mode": "AUTO"}` atau `{"mode": "MANUAL"}`.
- `POST /api/reset-alarm` — Mereset alarm aktif (hanya berhasil jika kondisi sensor normal).
- `GET /api/settings` & `POST /api/settings` — Membaca/menyimpan konfigurasi threshold dan kalibrasi ke NVS flash ESP32.
