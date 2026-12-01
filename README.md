# SMART WATER TANK IoT DASHBOARD (MQTT)

Sistem monitoring ketinggian air tandon dan kontrol pompa otomatis berbasis **ESP32** + **React TypeScript** menggunakan protokol **MQTT** (`broker.emqx.io`).

Seluruh logika keselamatan lokal berjalan secara otonom pada firmware ESP32:
- **Proteksi *Dry-Run* 8 Detik:** Mematikan pompa otomatis jika dalam 8 detik tidak terdeteksi kenaikan persentase ketinggian air minimal `>= 2%`.
- **Filter Median 7 Sampel:** Menyaring *noise* pembacaan sensor ultrasonik HC-SR04.
- **Kontrol Otomatis & Histeresis:** Pompa otomatis menyala saat level air `<= 15%` dan mati saat level air mencapai `>= 100%` (dengan konfirmasi 6 kali pembacaan).
- **Kalibrasi Permanen di NVS Flash:** Parameter kalibrasi wadah disimpan permanen menggunakan `Preferences` (namespace `tandon-cal`).
- ***Failsafe* Sensor Error:** Memutus relay pompa ke posisi `OFF` apabila pembacaan sensor tidak valid atau gagal.

---

## Struktur Proyek

```text
Dashboard SMART WATER TANK BERBASIS IOT/
├── package.json
├── README.md
├── esp32-firmware/
│   ├── smart_well_esp32.ino        # Firmware ESP32 (MQTT, HC-SR04, kontrol pompa & safety)
│   └── README.md                   # Dokumentasi hardware & topik MQTT ESP32
└── frontend/
    ├── package.json
    └── src/
        ├── App.tsx
        ├── components/             # Header, Sidebar, WaterTankVisual, ConfirmModal
        ├── pages/                  # Dashboard, Monitoring, PumpControl, ActivityHistory, Settings
        ├── hooks/
        │   └── useSmartWell.ts     # State management, MQTT subscriber/watchdog & localStorage
        ├── services/
        │   ├── mqttService.ts      # Klien MQTT WebSocket (wss://broker.emqx.io:8084/mqtt)
        │   └── mockSimulator.ts    # Simulator lokal untuk pengujian tanpa perangkat fisik
        └── types/
            └── iot.ts              # Definisi tipe data & DEFAULT_SETTINGS
```

---

## Wiring Hardware Aktual (Tanpa OLED & Tanpa Sensor Flow)

| Komponen | Pin Komponen | Pin ESP32 | Keterangan |
| :--- | :---: | :---: | :--- |
| **Ultrasonik HC-SR04** | `VCC` | `5V` (`VIN`) | Catu daya sensor |
| **Ultrasonik HC-SR04** | `GND` | `GND` | Ground bersama |
| **Ultrasonik HC-SR04** | `TRIG` | `GPIO 33` | Trigger pulsa ultrasonik |
| **Ultrasonik HC-SR04** | `ECHO` | `GPIO 32` | Echo input *(gunakan voltage divider 5V → 3.3V bila diperlukan)* |
| **Relay Pompa** | `IN` | `GPIO 26` | Kontrol relay pompa (**Active-HIGH**) |
| **LED Indikator Hijau** | `Anoda (+)` | `GPIO 14` | Menyala saat tangki penuh (`100%`) & kondisi aman |
| **LED Indikator Merah** | `Anoda (+)` | `GPIO 27` | Menyala saat tangki belum penuh, sedang mengisi, atau alarm aktif |

---

## Panduan Upload Firmware ESP32 (Arduino IDE)

1. Buka file `esp32-firmware/smart_well_esp32.ino` di **Arduino IDE**.
2. Pastikan board **ESP32 Dev Module** terpilih dan library berikut sudah terpasang melalui Library Manager:
   - `WiFi` *(bawaan ESP32 Arduino Core)*
   - `Preferences` *(bawaan ESP32 Arduino Core)*
   - `PubSubClient` *(by Nick O'Leary)*
   - `ArduinoJson`
3. Sesuaikan kredensial Wi-Fi (`SSID` & `PASSWORD`) serta pastikan broker MQTT mengarah ke `broker.emqx.io` port `1883`.
4. Hubungkan ESP32 ke komputer, pilih port COM yang sesuai, lalu klik **Upload**.
5. Buka **Serial Monitor** pada baud rate **`115200`** untuk memantau status koneksi Wi-Fi, MQTT, dan pembacaan sensor secara langsung.

---

## Panduan Menjalankan Frontend React

1. Masuk ke folder `frontend/`, pasang dependensi, dan jalankan server pengembangan:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
   *(Atau jalankan `npm run dev` langsung dari root workspace setelah `npm install` di `frontend/`.)*
2. Buka URL lokal Vite yang tampil di terminal (misalnya `http://localhost:5173`).
3. Secara bawaan dashboard berjalan dalam **Simulation Mode**. Untuk menghubungkan ke perangkat fisik:
   - Klik tombol **Switch to ESP32** pada header (atau matikan *Mock Mode* di halaman **Pengaturan Sensor**).
   - Pastikan **MQTT Broker URL** adalah `wss://broker.emqx.io:8084/mqtt` dan **MQTT Topic Prefix** adalah `qolbun/tandon/esp32_01`.
4. **Kalibrasi 2 Titik:** Pada halaman **Pengaturan Sensor**, gunakan tombol cepat **Rekam Posisi Kosong (0%)** saat wadah kosong dan **Rekam Posisi Penuh (100%)** saat wadah penuh untuk menyimpan batas jarak ke NVS Flash ESP32.

---

## Kontrak Topik & Payload MQTT (`broker.emqx.io`)

| Arah | Topik MQTT | Format / Payload | Keterangan |
| :--- | :--- | :--- | :--- |
| **ESP32 → Web** | `qolbun/tandon/esp32_01/data` | JSON: `tinggi_cm`, `max_cm`, `persen`, `pompa`, `pompa_str`, `mode`, `dry_run`, `durasi_detik`, `status` | Telemetri realtime dikirim setiap **500 ms** |
| **Web → ESP32** | `qolbun/tandon/esp32_01/mode` | `"AUTO"` atau `"MANUAL"` | Mengubah mode operasi pompa |
| **Web → ESP32** | `qolbun/tandon/esp32_01/pompa` | `"ON"` atau `"OFF"` | Kontrol pompa pada mode `MANUAL` |
| **Web → ESP32** | `qolbun/tandon/esp32_01/reset` | `"RESET"` | Mereset status alarm *dry-run* |
| **Web → ESP32** | `qolbun/tandon/esp32_01/kal_kosong` | `"SET_KOSONG"` | Merekam jarak posisi kosong (`0%`) ke NVS |
| **Web → ESP32** | `qolbun/tandon/esp32_01/kal_penuh` | `"SET_PENUH"` | Merekam jarak posisi penuh (`100%`) ke NVS |
