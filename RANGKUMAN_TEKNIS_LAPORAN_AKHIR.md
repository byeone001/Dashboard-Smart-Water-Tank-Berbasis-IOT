# Rangkuman Teknis Laporan Akhir: Sistem Smart Water Tank Berbasis IoT (ESP32 + MQTT + React TypeScript)

Dokumen ini disusun sebagai bahan referensi teknis penulisan **Laporan Akhir** berdasarkan implementasi kode aktual di dalam workspace `Dashboard SMART WATER TANK BERBASIS IOT`.

> **Catatan Keselarasan Kode Workspace:** Lapisan frontend (`frontend/src/`) telah terintegrasi penuh dengan kontrak topik `qolbun/tandon/esp32_01/*` dan payload JSON produksi (`tinggi_cm`, `max_cm`, `persen`, `pompa`, `pompa_str`, `mode`, `dry_run`, `durasi_detik`, `status`). Sementara itu, berkas `esp32-firmware/smart_well_esp32.ino` yang tersimpan di workspace masih menggunakan penamaan fungsi `readUltrasonicMedian()`, `processControlLoop()`, `publishStatus()`, namespace NVS `"smartwell"`, serta prefix `smartwell/qolbun` (selisih tersebut dicatat secara eksplisit pada bagian terkait).

---

## 1. Perbandingan Perubahan Arsitektur (Sistem Lama vs Sistem Baru)

| Aspek Perbandingan | Arsitektur Lama | Arsitektur Baru (Implementasi Saat Ini) |
| :--- | :--- | :--- |
| **Antarmuka Pengguna (UI)** | Dashboard berbasis **Node-RED** (berjalan di server lokal) | **Custom Web Dashboard** berbasis **React 19 + TypeScript + Tailwind CSS v4** yang di-deploy ke **Vercel** (`https://iot.qolbunhalim.my.id/`) |
| **Tampilan Lokal Perangkat** | Layar **OLED I2C** pada ESP32 | **Tanpa OLED**; digantikan **2 LED Indikator** lokal (`GPIO 14` Hijau, `GPIO 27` Merah) + pemantauan jarak jauh via web |
| **Protokol & Transport** | HTTP / Node-RED lokal | **MQTT Cloud Broker** (`broker.emqx.io`): TCP port `1883` untuk ESP32 dan **Secure WebSocket (`wss://broker.emqx.io:8084/mqtt`)** untuk browser |
| **Kalibrasi Sensor** | Hardcoded di dalam sketch Arduino | **Kalibrasi Jarak Jauh 2 Titik** langsung dari Web Dashboard (`Rekam Posisi Kosong 0%` & `Rekam Posisi Penuh 100%`) dan disimpan di **NVS Flash** |
| **Sensor Aliran Air** | Membutuhkan sensor fisik (seperti YF-S201) | **Tanpa sensor aliran fisik**; proteksi *dry-run* mengandalkan deteksi kenaikan persentase ketinggian air dari HC-SR04 |

### Alasan Teknis & Keunggulan Arsitektur Baru
1. **Akses Lintas Perangkat Tanpa Server Lokal:** Karena React Dashboard menggunakan `wss://broker.emqx.io:8084/mqtt` dan di-hosting melalui HTTPS di Vercel (`https://iot.qolbunhalim.my.id/`), pengguna dapat memantau dan mengendalikan pompa dari smartphone atau laptop di mana saja tanpa harus menyalakan server Node-RED lokal atau berada pada satu jaringan LAN.
2. **Kalibrasi 2 Titik via Web & Persistensi NVS:** Batas jarak kosong (`0%`) dan penuh (`100%`) dapat direkam secara *real-time* dari halaman **Pengaturan Sensor** dan tersimpan permanen pada memori non-volatil NVS Flash ESP32 sehingga tidak hilang saat listrik padam.
3. **Efisiensi Pin & Memori Mikrokontroler:** Penghapusan layar OLED I2C menghemat pin I2C (`SDA`/`SCL`), RAM, dan ukuran *flash* firmware ESP32, sekaligus menyederhanakan rangkaian perangkat keras menjadi hanya sensor HC-SR04, modul relay pompa, dan dua LED indikator.

---

## 2. Spesifikasi Perangkat Keras & Pemetaan Pin GPIO ESP32

Berdasarkan `esp32-firmware/config.h` dan `esp32-firmware/smart_well_esp32.ino`, berikut pemetaan pin GPIO aktual pada fungsi `setup()`:

| Komponen Perangkat Keras | Konstanta di `config.h` | Pin GPIO ESP32 | Arah (`pinMode`) | Fungsi pada Sistem |
| :--- | :--- | :---: | :---: | :--- |
| **Sensor Ultrasonik HC-SR04 (`TRIG`)** | `PIN_TRIG` | `GPIO 33` | `OUTPUT` | Mengirimkan pulsa trigger `10 µs` untuk memulai pengukuran jarak |
| **Sensor Ultrasonik HC-SR04 (`ECHO`)** | `PIN_ECHO` | `GPIO 32` | `INPUT` | Menerima pulsa pantulan ultrasonik untuk dihitung durasinya via `pulseIn()` |
| **Relay Pompa Air** | `PIN_RELAY` | `GPIO 26` | `OUTPUT` | Mengaktifkan/mematikan pompa air (**Active-HIGH**, `RELAY_ACTIVE_HIGH = true`) |
| **LED Indikator Hijau** | `PIN_LED_GREEN` | `GPIO 14` | `OUTPUT` | Menyala (`HIGH`) ketika tandon penuh (`100%`), pompa `OFF`, dan tidak ada alarm |
| **LED Indikator Merah** | `PIN_LED_RED` | `GPIO 27` | `OUTPUT` | Menyala (`HIGH`) ketika tandon belum penuh, pompa sedang mengisi, atau terdapat alarm |

### Mekanisme Pembacaan Sensor HC-SR04 & Penyimpanan Kalibrasi NVS
- **Filter Median 7 Sampel:** Pada firmware (`readUltrasonicMedian()` pada berkas workspace, atau `bacaJarakCepat()` pada varian produksi), sensor dipicu sebanyak `MEDIAN_SAMPLES = 7` kali per siklus. Setiap pembacaan mengonversi durasi `pulseIn()` ke satuan sentimeter dengan rumus `(duration * 0.0343f) / 2.0f`.
- **Validasi Rentang Pembacaan:** Pada `config.h`, rentang valid didefinisikan `ULTRASONIC_MIN_VALID_CM = 1.5f` hingga `ULTRASONIC_MAX_VALID_CM = 400.0f` (atau batas maksimum wadah `200.0 cm` pada kalibrasi wadah produksi). Nilai di luar rentang diabaikan; apabila seluruh sampel gagal (`valid == 0`), fungsi mengembalikan `-1.0f` sebagai sinyal *sensor error*. Nilai yang valid diurutkan (*sorting*) dan diambil nilai tengahnya (median) untuk menghilangkan *spike/noise* gelombang ultrasonik.
- **Penyimpanan Permanen NVS Flash (`Preferences`):** Parameter kalibrasi dan ambang batas disimpan secara permanen di memori non-volatil ESP32 menggunakan pustaka `Preferences`. Pada firmware produksi digunakan namespace `"tandon-cal"` dengan key `"j_kosong"` dan `"j_penuh"`, sedangkan pada berkas `esp32-firmware/smart_well_esp32.ino` di workspace digunakan namespace `"smartwell"` (`emptyCm`, `fullCm`, `minLvl`, `fullLvl`, `dryMs`, `flowConfMs`, `minFlow`).

---

## 3. Arsitektur Jaringan & Protokol Komunikasi MQTT

Komunikasi *end-to-end* berjalan secara dua arah (*publish-subscribe*) melalui **Public Cloud Broker `broker.emqx.io`**:
- **ESP32 Firmware** terhubung ke `broker.emqx.io` melalui **TCP Port `1883`** (`PubSubClient`).
- **React Web Dashboard** (`frontend/src/services/mqttService.ts`) terhubung ke `wss://broker.emqx.io:8084/mqtt` melalui **MQTT over Secure WebSocket (WSS)** menggunakan pustaka `mqtt` (`^5.17.0`) dengan `reconnectPeriod: 3000` ms.

### Daftar Topik MQTT (`frontend/src/services/mqttService.ts`)

Dengan prefix default `qolbun/tandon/esp32_01`:

| Topik MQTT | Arah Komunikasi | Tipe Payload | Keterangan & Interval |
| :--- | :--- | :--- | :--- |
| `qolbun/tandon/esp32_01/data` | ESP32 $\rightarrow$ Web | JSON Object | Telemetri status sensor, pompa, mode, dan alarm (siklus pembacaan sensor `250 ms`; pengiriman telemetri `500 ms` pada firmware produksi / `1000 ms` pada berkas workspace) |
| `qolbun/tandon/esp32_01/mode` | Web $\rightarrow$ ESP32 | String (`"AUTO"` / `"MANUAL"`) | Mengubah mode operasi kendali pompa |
| `qolbun/tandon/esp32_01/pompa` | Web $\rightarrow$ ESP32 | String (`"ON"` / `"OFF"`) | Menyalakan atau mematikan relay pompa secara manual |
| `qolbun/tandon/esp32_01/reset` | Web $\rightarrow$ ESP32 | String (`"RESET"`) | Mereset status kunci alarm *dry-run* setelah pemeriksaan |
| `qolbun/tandon/esp32_01/kal_kosong` | Web $\rightarrow$ ESP32 | String (`"SET_KOSONG"`) | Merekam jarak pembacaan HC-SR04 saat ini sebagai posisi kosong (`0%`) ke NVS |
| `qolbun/tandon/esp32_01/kal_penuh` | Web $\rightarrow$ ESP32 | String (`"SET_PENUH"`) | Merekam jarak pembacaan HC-SR04 saat ini sebagai posisi penuh (`100%`) ke NVS |

*(Catatan: Berkas `esp32-firmware/smart_well_esp32.ino` di workspace saat ini masih memakai prefix `smartwell/qolbun` dengan subtopik `/status`, `/cmd/pump`, `/cmd/mode`, `/cmd/reset`, `/cmd/calibrate`, dan `/cmd/settings`.)*

### Contoh Struktur JSON Telemetri Aktual yang Diterima React (`Esp32RawPayload`)

Pada `frontend/src/services/mqttService.ts`, payload JSON yang masuk dari topik `qolbun/tandon/esp32_01/data` memiliki struktur berikut:

```json
{
  "tinggi_cm": 12.4,
  "max_cm": 16.0,
  "persen": 77.5,
  "pompa": 1,
  "pompa_str": "ON",
  "mode": "AUTO",
  "dry_run": 0,
  "durasi_detik": 18,
  "status": "MENGISI"
}
```

### Mekanisme *Non-Blocking WiFi & MQTT Reconnect* (Offline Failsafe)
Pada `setup()`, ESP32 diatur ke mode station (`WiFi.mode(WIFI_STA)`) dan memanggil `WiFi.begin(WIFI_SSID, WIFI_PASSWORD)` **tanpa loop pemblokir `while (WiFi.status() != WL_CONNECTED)`**. Di dalam `loop()`, fungsi `ensureMqttConnected()` memeriksa koneksi Wi-Fi dan broker menggunakan timer non-blocking berbasis `millis()` dengan interval `3000 ms` (`lastMqttRetryMillis`). Apabila koneksi Wi-Fi atau internet terputus, fungsi kontrol lokal (`processControlLoop()` setiap `250 ms`) tetap berjalan secara otonom menjaga proteksi tangki penuh, kontrol `AUTO`, dan proteksi *dry-run*.

---

## 4. Alur Kerja Sistem & Algoritma Keselamatan

### Urutan Eksekusi Sistem
1. **Inisialisasi (`setup()`):** Inisialisasi `Serial` (`115200` bps), konfigurasi arah pin GPIO (`TRIG`, `ECHO`, `RELAY`, `LED_GREEN`, `LED_RED`), memaksa relay dalam kondisi aman `OFF` (`setRelay(false)`), memuat konfigurasi dari NVS Flash (`loadConfig()`), serta memulai koneksi Wi-Fi dan konfigurasi server MQTT (`mqtt.setServer()`, `mqtt.setCallback()`).
2. **Siklus Kontrol *Real-Time* (`loop()` $\rightarrow$ `processControlLoop()` setiap `250 ms`):** Membaca jarak median HC-SR04, menghitung persentase ketinggian air terhadap rentang kalibrasi `(tankEmptyDistanceCm - tankFullDistanceCm)`, mengevaluasi batas tangki penuh/kosong, mengeksekusi logika mode `AUTO`/`MANUAL`, memeriksa proteksi *dry-run*, serta memperbarui status LED indikator.
3. **Pengiriman Telemetri:** Mem-publish payload JSON status ke broker MQTT secara berkala dan langsung mem-publish ulang setiap kali ada perintah kontrol masuk pada callback MQTT.

### Empat Logika Kendali dan Proteksi
1. **Kontrol Otomatis & Hysteresis:**
   - Pada mode `AUTO`, pompa aktif otomatis apabila level air `<= 15.0%` (`DEFAULT_MIN_WATER_PCT` / `BATAS_PERSEN_HIDUP`) dan tidak dalam kondisi alarm atau lockout.
   - Pompa berhenti otomatis ketika level air mencapai `>= 100.0%` (`DEFAULT_FULL_WATER_PCT` / `BATAS_PERSEN_MATI`). Pada firmware produksi diterapkan konfirmasi stabil sebanyak 6 siklus berturut-turut (`hitunganPenuh >= 6`) sebelum mengaktifkan `tankFullLockout`, dan lockout baru dilepas kembali saat level turun hingga `<= 15.0%` untuk mencegah relay *chattering*.
2. **Proteksi Sumur Kering (*Dry-Run Protection*):**
   - Selama pompa menyala (`pumpOn == true`), sistem mencatat level air referensi (`dryRunRefLevelPct`) dan memantau kenaikan persentase air setiap jendela waktu `8000 ms` (`DEFAULT_DRY_RUN_MS` / `TIMEOUT_DRY_RUN_MS`).
   - Jika setelah `8000 ms` kenaikan level air `< 2.0%` (`MIN_LEVEL_RISE_PCT` / `MIN_KENAIKAN_PERSEN`), sistem menganggap tidak ada air yang masuk ke tandon, langsung memutus relay pompa (`OFF`), dan mengunci status alarm `DRY_RUN_DETECTED` (`dryRunError = true`).
3. **Failsafe Sensor Error:**
   - Jika pembacaan HC-SR04 mengembalikan nilai tidak valid (`d < 0`), `sensorConnected` diset `false`, `activeAlarm` menjadi `"SENSOR_ERROR"`, dan relay pompa segera dimatikan (`setRelay(false)`) demi mencegah pengisian tak terkendali (*overflow*).
4. **Mode Operasi Ganda (`AUTO` vs `MANUAL`):**
   - Pada mode `AUTO`, pompa dikendalikan sepenuhnya oleh ambang batas level air (`15%`–`100%`).
   - Pada mode `MANUAL`, operator dapat mengirim perintah `"ON"` atau `"OFF"` dari dashboard; namun sistem tetap menolak perintah `"ON"` apabila sensor error, tandon penuh, atau alarm *dry-run* masih terkunci. Alarm *dry-run* hanya dapat dibuka melalui perintah eksplisit `"RESET"` pada topik `.../reset`.

---

## 5. Arsitektur Perangkat Lunak Web Dashboard & Daftar Fitur

### Tech Stack (`frontend/package.json`)
- **Framework & Bahasa:** React `^19.2.6`, React DOM `^19.2.6`, TypeScript `~6.0.2`
- **Build Tool & Styling:** Vite `^8.0.12`, Tailwind CSS `^4.1.7` (`@tailwindcss/vite`)
- **Komunikasi MQTT:** `mqtt` `^5.17.0` (`wss://broker.emqx.io:8084/mqtt`)
- **Visualisasi & Ikon:** Recharts `^2.15.3` (`AreaChart`, `LineChart`), Lucide React `^0.511.0`
- **State Management:** Custom hook `useSmartWell` (`frontend/src/hooks/useSmartWell.ts`) dengan persistensi `localStorage` (`smartwell_settings_v1`, `smartwell_history_live_v1`, `smartwell_history_sim_v1`, `smartwell_activities_v1`) serta *watchdog timer* 2 detik yang otomatis menandai `esp32Connected = false` jika tidak ada pesan masuk > `5000 ms`.

### Halaman, Menu & Komponen Penyusun (`frontend/src/`)
- **Layout Global ([App.tsx](file:///c:/Users/halim/Downloads/Dashboard%20SMART%20WATER%20TANK%20BERBASIS%20IOT/frontend/src/App.tsx), [Header.tsx](file:///c:/Users/halim/Downloads/Dashboard%20SMART%20WATER%20TANK%20BERBASIS%20IOT/frontend/src/components/Header.tsx), [Sidebar.tsx](file:///c:/Users/halim/Downloads/Dashboard%20SMART%20WATER%20TANK%20BERBASIS%20IOT/frontend/src/components/Sidebar.tsx)):** Navigasi 5 halaman, banner alarm keselamatan global beserta tombol cepat `RESET ALARM`, serta tombol *switch* cepat antara **SIMULATION MODE** dan **Live ESP32 Mode**.
- **Halaman Dashboard Utama ([DashboardPage.tsx](file:///c:/Users/halim/Downloads/Dashboard%20SMART%20WATER%20TANK%20BERBASIS%20IOT/frontend/src/pages/DashboardPage.tsx) & [WaterTankVisual.tsx](file:///c:/Users/halim/Downloads/Dashboard%20SMART%20WATER%20TANK%20BERBASIS%20IOT/frontend/src/components/WaterTankVisual.tsx)):** Menampilkan 4 kartu utama (visualisasi animasi level air `%` dan tinggi air `cm`, status pompa `ON`/`OFF` + mode `AUTO`/`MANUAL` + durasi kerja, estimasi aliran/status operasi, serta status kesehatan *ESP32 Controller*, Wi-Fi, dan Sensor), grafik tren *real-time* 30 titik terakhir, dan 5 log aktivitas terbaru.
- **Halaman Monitoring Air ([MonitoringPage.tsx](file:///c:/Users/halim/Downloads/Dashboard%20SMART%20WATER%20TANK%20BERBASIS%20IOT/frontend/src/pages/MonitoringPage.tsx)):** Menyajikan 4 grafik historis Recharts (Water Level `%`, Estimasi Water Flow `L/min`, Siklus Kerja Pompa `ON`/`OFF`, dan grafik gabungan) dengan filter rentang waktu (`1h`, `6h`, `24h`, `7d`) serta tombol pembersihan data.
- **Halaman Kontrol Pompa ([PumpControlPage.tsx](file:///c:/Users/halim/Downloads/Dashboard%20SMART%20WATER%20TANK%20BERBASIS%20IOT/frontend/src/pages/PumpControlPage.tsx) & [ConfirmModal.tsx](file:///c:/Users/halim/Downloads/Dashboard%20SMART%20WATER%20TANK%20BERBASIS%20IOT/frontend/src/components/ConfirmModal.tsx)):** Tombol pemilihan mode `AUTO MODE` / `MANUAL MODE`, tombol `START PUMP` (dilengkapi modal konfirmasi keselamatan `ConfirmModal`) dan `STOP PUMP`, panel status proteksi *dry-run*, tombol `RESET ALARM`, serta panel skenario uji saat *Simulation Mode* aktif.
- **Halaman Riwayat Aktivitas ([ActivityHistoryPage.tsx](file:///c:/Users/halim/Downloads/Dashboard%20SMART%20WATER%20TANK%20BERBASIS%20IOT/frontend/src/pages/ActivityHistoryPage.tsx)):** Tabel riwayat kronologis otomatis untuk transisi pompa (`Pump Started`/`Stopped`), perubahan mode, peringatan alarm (`Dry Run Detected`, `Sensor Error`), dan status koneksi ESP32, lengkap dengan pencarian, filter kategori (`Semua`, `Pompa`, `Alarm & Error`), serta fitur **Export CSV**.
- **Halaman Pengaturan Sensor ([SettingsPage.tsx](file:///c:/Users/halim/Downloads/Dashboard%20SMART%20WATER%20TANK%20BERBASIS%20IOT/frontend/src/pages/SettingsPage.tsx)):** Konfigurasi **MQTT Broker URL** (`wss://broker.emqx.io:8084/mqtt`), **MQTT Topic Prefix** (`qolbun/tandon/esp32_01`), *toggle* **Mock Mode (Simulation Mode)**, pengaturan ambang level air & timer keselamatan, input jarak kalibrasi, serta tombol **Kalibrasi Jarak Jauh 2 Titik** (**Rekam Posisi Kosong (0%)** & **Rekam Posisi Penuh (100%)**).

---

## 6. Diagram Alur Kerja & Arsitektur (Mermaid)

### 6.1 Diagram Blok Arsitektur Komunikasi Sistem

```mermaid
flowchart LR
    subgraph HW["Perangkat Keras Lapangan (ESP32)"]
        HCSR["Ultrasonik HC-SR04<br/>TRIG: GPIO 33 | ECHO: GPIO 32"]
        MCU["ESP32 DevKit<br/>(NVS Flash + Safety Logic)"]
        RELAY["Relay Pompa (Active-HIGH)<br/>GPIO 26"]
        LEDS["LED Indikator<br/>Hijau: GPIO 14 | Merah: GPIO 27"]
        HCSR -->|Pulse Echo| MCU
        MCU -->|Kontrol Pompa| RELAY
        MCU -->|Indikator Status| LEDS
    end

    subgraph CLOUD["Cloud Infrastructure"]
        EMQX["EMQX Public MQTT Broker<br/>broker.emqx.io"]
    end

    subgraph WEB["Web Dashboard (Vercel: iot.qolbunhalim.my.id)"]
        MQTTJS["mqttService.ts<br/>(MQTT over WSS)"]
        HOOK["useSmartWell.ts<br/>(State, Watchdog 5s, History)"]
        UI["React TypeScript UI<br/>(5 Halaman & Recharts)"]
        MQTTJS <--> HOOK <--> UI
    end

    MCU -- "TCP Port 1883<br/>Publish: qolbun/tandon/esp32_01/data" --> EMQX
    EMQX -- "TCP Port 1883<br/>Subscribe: mode, pompa, reset, kal_*" --> MCU
    EMQX <-- "WSS Port 8084<br/>wss://broker.emqx.io:8084/mqtt" --> MQTTJS
```

### 6.2 Flowchart Logika Kendali Pompa & Proteksi *Dry-Run* pada ESP32

```mermaid
flowchart TD
    START(["Mulai Siklus Loop (250 ms)"]) --> READ["Baca HC-SR04 (Median 7 Sampel)"]
    READ --> VALID{"Pembacaan Valid?<br/>(d >= 0)"}
    VALID -- Tidak --> ERR["Set SENSOR_ERROR<br/>Matikan Relay (OFF)<br/>LED Merah ON"]
    ERR --> PUB["Publish Telemetri MQTT"]

    VALID -- Ya --> CALC["Hitung Persentase Air (%)<br/>dari Kalibrasi NVS"]
    CALC --> FULL{"Level >= 100%<br/>(Stabil 6x)?"}
    FULL -- Ya --> LOCK["Aktifkan tankFullLockout<br/>Matikan Relay (OFF)<br/>LED Hijau ON"]
    LOCK --> PUB

    FULL -- Tidak --> ALARM{"Ada Alarm<br/>DRY_RUN?"}
    ALARM -- Ya --> OFF_ALARM["Kunci Relay OFF<br/>Tunggu Perintah RESET"]
    OFF_ALARM --> PUB

    ALARM -- Tidak --> MODE{"Mode Operasi?"}
    MODE -- AUTO --> LOW{"Level <= 15% &<br/>Tidak Lockout?"}
    LOW -- Ya --> ON_PUMP["Nyalakan Relay (ON)"]
    LOW -- Tidak --> CHECK_RUN
    MODE -- MANUAL --> CHECK_RUN

    ON_PUMP --> CHECK_RUN{"Pompa Sedang<br/>Menyala?"}
    CHECK_RUN -- Tidak --> LED_UPD["Update LED (Merah ON)"] --> PUB
    CHECK_RUN -- Ya --> TIMER{"Durasi >= 8000 ms<br/>(TIMEOUT_DRY_RUN_MS)?"}
    TIMER -- Belum --> LED_UPD
    TIMER -- Sudah --> RISE{"Kenaikan Level<br/>>= 2.0%?"}
    RISE -- Ya --> CONF["Konfirmasi Aliran Normal<br/>Reset Referensi Timer"] --> LED_UPD
    RISE -- Tidak --> DRY["Trigger DRY_RUN_DETECTED<br/>Matikan Relay (OFF) & Kunci"] --> PUB
```
