# Laporan Audit Integrasi End-to-End (ESP32 MQTT ↔ React Dashboard)

Laporan ini merangkum hasil audit integrasi menyeluruh pada workspace `Dashboard SMART WATER TANK BERBASIS IOT` (`esp32-firmware/` dan `frontend/`) tanpa mengubah file kode yang ada.

---

## 1. Ringkasan Status Integrasi

**Estimasi Kesiapan Integrasi End-to-End: ~92% (Siap Uji Hardware dengan Perbaikan Minor)**

| Komponen / Titik Audit | Status | Keterangan Singkat |
| :--- | :---: | :--- |
| **1. Paket `mqtt` & Type-Checking (`tsc`)** | **OK** | `mqtt@^5.17.0` terpasang; `tsc -p tsconfig.app.json --noEmit` lolos **0 error**. |
| **2. Sinkronisasi Topik MQTT** | **OK** | Seluruh 6 topik (`status`, `cmd/pump`, `cmd/mode`, `cmd/reset`, `cmd/calibrate`, `cmd/settings`) & broker EMQX sinkron 100%. |
| **3. Kontrak Payload JSON** | **OK** | Seluruh 17 field utama & 7 field `config` di `publishStatus()` cocok dengan `Esp32StatusResponse`. |
| **4. Hardware Pinout & Safety ESP32** | **OK** | HC-SR04 (`33`/`32`), Relay (`26` Active HIGH), LED (`14`/`27`), tanpa OLED & tanpa YF-S201 sudah sesuai. |
| **5. Sambungan Handler UI ke MQTT** | **OK (Catatan Minor)** | Semua tombol kontrol, modal konfirmasi, kalibrasi 2 titik, dan auto-logging tersambung; ada celah sinkronisasi nilai kalibrasi & status online device. |
| **6. Pembersihan Sisa HTTP & Label Lama** | **BERMASALAH** | Masih ada file mati `esp32Api.ts`, teks `REST API` / `YF-S201` / `JSN-SR04T` di UI & `README.md`, serta `pollingIntervalMs` di Settings. |

---

## 2. Daftar Temuan Masalah / Belum Terintegrasi

### A. Sisa Kode HTTP Lama & Label Sensor Fisik yang Tidak Sesuai
1. **`frontend/src/services/esp32Api.ts` (Baris 1–113) — Dead Code**
   - **Penyebab:** File service HTTP REST API lama (`GET /api/status`, `POST /api/pump`, dll.) masih tersisa di proyek meskipun tidak lagi di-import oleh `useSmartWell.ts` atau file mana pun.
2. **`frontend/src/components/Sidebar.tsx` (Baris 152) — Teks "REST API"**
   - **Penyebab:** Saat `mockMode === false` dan offline, teks masih berbunyi `'Menunggu koneksi REST API dari perangkat ESP32.'`
3. **`frontend/src/pages/DashboardPage.tsx` (Baris 310 & 411) — Label "YF-S201" & "Polling"**
   - **Penyebab:** Baris `310` masih menampilkan `<span>Sensor: YF-S201</span>`, dan baris `411` masih menampilkan `Data polling langsung setiap {settings.pollingIntervalMs / 1000} detik`.
4. **`frontend/src/pages/MonitoringPage.tsx` (Baris 163) — Label "YF-S201"**
   - **Penyebab:** Subjudul grafik debit aliran masih menyebut `Debit aliran air dari sensor YF-S201`.
5. **`frontend/src/pages/SettingsPage.tsx` (Baris 51, 126, 128) — Field `pollingIntervalMs`**
   - **Penyebab:** Input `Interval Polling Dashboard (ms)` masih tampil di Settings tanpa keterangan bahwa interval tersebut kini hanya berlaku untuk Simulation Mode.
6. **`frontend/src/services/mockSimulator.ts` (Baris 270) — Label "JSN-SR04T"**
   - **Penyebab:** Log simulasi masih menulis `'Simulation: JSN-SR04T sensor disconnected'`.
7. **`esp32-firmware/README.md` (Baris 3–42) — Dokumentasi Lama**
   - **Penyebab:** Masih mendokumentasikan pinout lama (`JSN-SR04T` GPIO 5/18, `YF-S201` GPIO 27) dan endpoint HTTP REST API (`/api/...`).

### B. Celah Sinkronisasi & UX MQTT
8. **Status `ESP32 Connected` hanya mendeteksi koneksi ke Broker EMQX (`frontend/src/hooks/useSmartWell.ts` Baris 344–345)**
   - **Penyebab:** Callback `onConnectionChange(true)` dari `mqttService.ts` (dipicu event `'connect'` ke `broker.emqx.io`) langsung menyetel `setEsp32Connected(true)`, meskipun perangkat ESP32 fisik sedang mati/offline dan belum mengirim pesan ke `.../status`. Selain itu, `smart_well_esp32.ino` (baris `241`) belum menggunakan MQTT Last Will & Testament (LWT).
9. **Hasil Kalibrasi 2 Titik (`EMPTY`/`FULL`) belum otomatis mengisi ulang input di `SettingsPage.tsx` (`frontend/src/pages/SettingsPage.tsx` Baris 26)**
   - **Penyebab:** Saat tombol *"Rekam Posisi Kosong (0%)"* atau *"Rekam Posisi Penuh (100%)"* diklik, ESP32 memperbarui `tankEmptyDistanceCm`/`tankFullDistanceCm` di NVS dan mengirim `status.config` terbaru via MQTT, tetapi `useSmartWell.ts` tidak menyinkronkan `status.config` ke state `settings`, dan `SettingsPage.tsx` memakai `useState(settings)` tanpa sinkronisasi ulang.
10. **Perbedaan Default Timer Dry-Run antara ESP32 & Frontend (`esp32-firmware/config.h` Baris 29–30 vs `frontend/src/types/iot.ts` Baris 108–109)**
    - **Penyebab:** `config.h` memakai `DEFAULT_DRY_RUN_MS = 8000UL` & `DEFAULT_FLOW_CONFIRM_MS = 5000UL`, sedangkan `DEFAULT_SETTINGS` di `iot.ts` masih memakai `dryRunTimeoutMs: 5000` & `flowConfirmTimeMs: 10000`.

---

## 3. Output Error `tsc --noEmit`

Pemeriksaan dijalankan pada direktori `frontend/` dengan perintah:
```powershell
cd frontend; npx tsc -p tsconfig.app.json --noEmit
```
**Hasil:** Exit code `0` — **Tidak ada error TypeScript** (`0 errors`).

*(Catatan tambahan dari `npm run lint` sebelumnya: seluruh file integrasi MQTT lolos ESLint tanpa error; hanya terdapat 1 error bawaan `react-hooks/purity` pada `Date.now()` di `frontend/src/pages/MonitoringPage.tsx` baris `61`.)*

---

## 4. Rencana Perbaikan Pasti

1. **Hapus Dead Code & Perbarui Teks/Label Lama:**
   - Hapus `frontend/src/services/esp32Api.ts`.
   - Ubah teks di `Sidebar.tsx:152` menjadi `'Menunggu data MQTT dari perangkat ESP32.'`
   - Ubah label `YF-S201` di `DashboardPage.tsx:310` dan `MonitoringPage.tsx:163` menjadi `Estimasi Aliran (Delta Level Air)`, dan ubah teks polling di `DashboardPage.tsx:411` agar membedakan `MQTT Realtime` (Live) vs `Interval` (Simulasi).
   - Ubah label `JSN-SR04T` di `mockSimulator.ts:270` menjadi `HC-SR04`.
   - Perbarui `esp32-firmware/README.md` agar sesuai dengan pinout HC-SR04 (`33`/`32`), Relay (`26` Active HIGH), LED (`14`/`27`), dan daftar topik MQTT.
2. **Perjelas Status Koneksi Perangkat ESP32 (Bukan Hanya Broker):**
   - Di `useSmartWell.ts`, pisahkan atau tunda `setEsp32Connected(true)` hingga pesan `.../status` benar-benar diterima dari ESP32 (dan tambahkan timeout watchdog misal 5 detik tanpa pesan status → `esp32Connected = false`), atau tambahkan topik LWT `smartwell/qolbun/lwt` (`online`/`offline`) pada `smart_well_esp32.ino` dan `mqttService.ts`.
3. **Sinkronkan Nilai Kalibrasi & Default Timer:**
   - Samakan `dryRunTimeoutMs: 8000` dan `flowConfirmTimeMs: 5000` di `frontend/src/types/iot.ts` agar identik dengan `esp32-firmware/config.h`.
   - Sinkronkan `status.config` (ketika diterima dari ESP32 setelah `cmd/calibrate`) ke state `form` di `SettingsPage.tsx` agar angka jarak cm hasil rekam otomatis terlihat oleh pengguna.
