# Smart Well IoT — ESP32 Firmware (MQTT)

Firmware Arduino C++ untuk ESP32 DevKit yang menjalankan seluruh logika kontrol dan proteksi pompa air secara otonom serta berkomunikasi dua arah dengan React Dashboard melalui **MQTT** (`broker.emqx.io` port `1883`).

## Pinout Hardware Aktual (Tanpa OLED & Tanpa YF-S201)

| Komponen | Pin ESP32 | Keterangan |
| :--- | :---: | :--- |
| HC-SR04 `TRIG` | `GPIO 33` | Trigger pulsa ultrasonik |
| HC-SR04 `ECHO` | `GPIO 32` | Echo input *(gunakan voltage divider 5V → 3.3V jika sensor 5V)* |
| Relay Pompa | `GPIO 26` | Kontrol relay pompa (**Active HIGH**, `RELAY_ACTIVE_HIGH = true`) |
| LED Indikator Hijau | `GPIO 14` | Menyala saat tandon penuh aman (`FULL`, pompa `OFF`, tanpa alarm) |
| LED Indikator Merah | `GPIO 27` | Menyala saat mengisi, level belum penuh, atau terdapat alarm |

> **Catatan:** Firmware tidak menggunakan sensor aliran air fisik YF-S201. Deteksi *dry-run* mengandalkan kenaikan persentase ketinggian air (`MIN_LEVEL_RISE_PCT = 2.0%`) selama jendela waktu `DEFAULT_DRY_RUN_MS` (`8000 ms`).

## Dependensi Library Arduino

- `WiFi` & `Preferences` (bawaan ESP32 Arduino Core)
- `PubSubClient` (by Nick O'Leary)
- `ArduinoJson` (v7.x)

## Konfigurasi Awal

Edit `esp32-firmware/config.h`:
- `WIFI_SSID` & `WIFI_PASSWORD`
- `MQTT_BROKER` (`"broker.emqx.io"`), `MQTT_PORT` (`1883`), `MQTT_PREFIX` (`"smartwell/qolbun"`)

## Topik MQTT

Dengan prefix default `smartwell/qolbun`:

- **Publish (ESP32 → Dashboard)**
  - `smartwell/qolbun/status` — Payload JSON status sensor, pompa, alarm, dan `config` setiap 1 detik serta saat ada perubahan perintah.
- **Subscribe (Dashboard → ESP32)**
  - `smartwell/qolbun/cmd/pump` — `"ON"` atau `"OFF"`
  - `smartwell/qolbun/cmd/mode` — `"AUTO"` atau `"MANUAL"`
  - `smartwell/qolbun/cmd/reset` — `"RESET"` (mereset alarm aktif)
  - `smartwell/qolbun/cmd/calibrate` — `"EMPTY"` atau `"FULL"` (rekam jarak sensor saat ini ke NVS)
  - `smartwell/qolbun/cmd/settings` — JSON konfigurasi threshold & kalibrasi (disimpan permanen ke NVS `Preferences`)
