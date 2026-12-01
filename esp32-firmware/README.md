# Smart Well IoT — ESP32 Firmware (MQTT)

Firmware Arduino C++ untuk ESP32 yang menjalankan logika monitoring ketinggian air dan proteksi pompa secara otonom, serta berkomunikasi dua arah dengan React Dashboard melalui **MQTT** (`broker.emqx.io` port TCP `1883`).

## Wiring Hardware Aktual (Tanpa OLED & Tanpa Sensor Flow)

| Komponen | Pin Komponen | Pin ESP32 | Keterangan |
| :--- | :---: | :---: | :--- |
| **Ultrasonik HC-SR04** | `VCC` | `5V` (`VIN`) | Catu daya sensor |
| **Ultrasonik HC-SR04** | `GND` | `GND` | Ground bersama |
| **Ultrasonik HC-SR04** | `TRIG` | `GPIO 33` | Trigger pulsa ultrasonik |
| **Ultrasonik HC-SR04** | `ECHO` | `GPIO 32` | Echo input *(gunakan voltage divider 5V → 3.3V bila diperlukan)* |
| **Relay Pompa** | `IN` | `GPIO 26` | Kontrol relay pompa (**Active-HIGH**) |
| **LED Indikator Hijau** | `Anoda (+)` | `GPIO 14` | Menyala saat tangki penuh (`100%`) & aman |
| **LED Indikator Merah** | `Anoda (+)` | `GPIO 27` | Menyala saat tangki belum penuh, mengisi, atau alarm aktif |

## Logika Keselamatan Lokal

- **Filter Median 7 Sampel** pada pembacaan sensor HC-SR04 untuk meredam lonjakan pembacaan.
- **Kontrol Otomatis (`AUTO`):** Pompa menyala saat level air `<= 15%` dan berhenti saat level air mencapai `>= 100%` (dengan konfirmasi 6 kali pembacaan).
- **Proteksi *Dry-Run* 8 Detik:** Mematikan pompa otomatis jika dalam 8 detik tidak terjadi kenaikan ketinggian air minimal `>= 2%`.
- **Kalibrasi NVS Flash:** Nilai kalibrasi wadah disimpan permanen pada `Preferences` (namespace `tandon-cal`).
- ***Failsafe* Sensor Error:** Memastikan relay dalam keadaan `OFF` saat sensor gagal membaca.

## Dependensi & Upload (Arduino IDE)

- **Library:** `WiFi`, `Preferences` (bawaan ESP32 Arduino Core), `PubSubClient`, dan `ArduinoJson`.
- **Serial Monitor:** Gunakan baud rate **`115200`**.

## Kontrak Topik & Payload MQTT (`broker.emqx.io:1883`)

- **Publish (ESP32 → Web):**
  - `qolbun/tandon/esp32_01/data` — Payload JSON (`tinggi_cm`, `max_cm`, `persen`, `pompa`, `pompa_str`, `mode`, `dry_run`, `durasi_detik`, `status`) dikirim setiap **500 ms**.
- **Subscribe (Web → ESP32):**
  - `qolbun/tandon/esp32_01/mode` — `"AUTO"` / `"MANUAL"`
  - `qolbun/tandon/esp32_01/pompa` — `"ON"` / `"OFF"`
  - `qolbun/tandon/esp32_01/reset` — `"RESET"`
  - `qolbun/tandon/esp32_01/kal_kosong` — `"SET_KOSONG"`
  - `qolbun/tandon/esp32_01/kal_penuh` — `"SET_PENUH"`
