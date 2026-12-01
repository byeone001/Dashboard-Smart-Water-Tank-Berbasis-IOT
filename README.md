# SMART WELL IoT DASHBOARD

Sistem monitoring ketinggian air tandon, deteksi aliran air, dan kontrol pompa sumur otomatis berbasis **ESP32** + **React TypeScript**.

Seluruh logika keselamatan utama (proteksi dry-run 5 detik, konfirmasi aliran stabil 10 detik, pemutusan tandon penuh 95% dengan hysteresis 30%, dan failsafe sensor error) dijalankan secara lokal dan otonom pada firmware ESP32 menggunakan timer non-blocking `millis()`.

---

## Struktur Proyek

```text
smart-well-iot/
  frontend/
    src/
      components/
      pages/
      hooks/
      services/
      types/
      App.tsx
      main.tsx
    package.json
    index.html
  esp32-firmware/
    smart_well_esp32.ino
    config.h
    README.md
  README.md
```

---

## 1. Wiring Perangkat Keras ESP32

| Komponen | Pin Modul | Pin ESP32 | Catatan |
|---|---|---|---|
| **JSN-SR04T** | `VCC`, `GND` | `5V` / `3.3V`, `GND` | Sesuaikan dengan tegangan modul Anda |
| **JSN-SR04T** | `TRIG` | `GPIO 5` | Output pulsa trigger |
| **JSN-SR04T** | `ECHO` | `GPIO 18` | Gunakan voltage divider 5V -> 3.3V jika modul disuplai 5V |
| **YF-S201 Flow** | `SIGNAL` (Kuning) | `GPIO 27` | Interrupt-driven (`INPUT_PULLUP`) |
| **Relay Pompa** | `IN` | `GPIO 26` | Selalu `OFF` saat boot/reset |

---

## 2. Langkah Upload Firmware ESP32 (Arduino IDE)

1. Buka **Arduino IDE**.
2. Pastikan board package **esp32 by Espressif Systems** sudah terinstall via **Boards Manager**.
3. Buka file `smart-well-iot/esp32-firmware/smart_well_esp32.ino`.
4. Buka tab `config.h` lalu ubah konfigurasi Wi-Fi & relay:
   - `WIFI_SSID` dan `WIFI_PASSWORD`
   - `RELAY_ACTIVE_HIGH` (`false` untuk relay active-LOW, `true` untuk active-HIGH)
5. Pilih board **ESP32 Dev Module** dan port USB ESP32 Anda.
6. Klik **Upload**.
7. Buka **Serial Monitor** (115200 baud) dan catat alamat IP lokal ESP32 (misalnya `192.168.1.105`).

---

## 3. Langkah Instalasi & Menjalankan Dashboard Frontend

```bash
cd smart-well-iot/frontend
npm install
npm run dev
```

Buka URL lokal yang tampil di terminal (biasanya `http://localhost:5173`).

---

## 4. Menghubungkan ESP32 ke Dashboard

1. Secara default saat pertama dibuka, dashboard berjalan dalam **SIMULATION MODE** (`Mock Mode`) agar Anda dapat langsung menguji seluruh fitur (level air, aliran, pompa, dry-run 5 detik, konfirmasi 10 detik, dan alarm).
2. Untuk menghubungkan ke perangkat ESP32 fisik:
   - Pastikan komputer/browser berada pada jaringan Wi-Fi yang sama dengan ESP32.
   - Buka menu **Pengaturan Sensor** di sidebar.
   - Masukkan **Alamat IP ESP32** (contoh: `192.168.1.105`) dan klik **Test Koneksi**.
   - Matikan centang **Mock Mode (SIMULATION MODE)**.
   - Klik **Simpan Pengaturan** (pengaturan threshold dan kalibrasi otomatis tersinkronisasi ke ESP32 melalui `POST /api/settings`).
   - Dashboard akan mulai melakukan polling ke `GET http://<IP_ESP32>/api/status` setiap 1.5 detik.

---

## 5. Kontrak HTTP REST API ESP32

| Method & Endpoint | Fungsi |
|---|---|
| `GET /api/status` | Mengambil `pumpOn`, `waterLevel`, `flowRate`, `tankStatus`, `pumpStatus`, `mode`, `alarm`, `wifiConnected`, `sensorConnected`, `uptimeSeconds`, `lastUpdate`, `config`, `logs`. |
| `POST /api/pump` | Mengirim `{"state": "ON"}` atau `{"state": "OFF"}`. Ditolak jika melanggar keselamatan (tandon penuh, alarm aktif, sensor error, atau mode masih `AUTO`). |
| `POST /api/mode` | Mengirim `{"mode": "AUTO"}` atau `{"mode": "MANUAL"}`. |
| `POST /api/reset-alarm` | Mereset alarm setelah pemeriksaan kondisi sensor selesai. |
| `POST /api/settings` | Memperbarui threshold & jarak kalibrasi di NVS flash ESP32. |
