# Audit Kesiapan Migrasi MQTT — Smart Well IoT

Dokumen ini memetakan kondisi terkini codebase `Dashboard SMART WATER TANK BERBASIS IOT` (`frontend/` dan `esp32-firmware/`) sebagai acuan migrasi dari **HTTP REST API polling** ke **komunikasi dua arah berbasis MQTT** (`wss://broker.emqx.io:8084/mqtt` untuk React dan TCP port `1883` untuk ESP32) serta penyesuaian terhadap spesifikasi hardware fisik aktual.

---

## 1. Peta Struktur File & Dependensi Saat Ini

### 1.1 Struktur File `frontend/src/` dan `esp32-firmware/`

```text
Dashboard SMART WATER TANK BERBASIS IOT/
├── package.json                          # Workspace root script runner (npm --prefix frontend)
├── README.md
├── esp32-firmware/
│   ├── config.h                          # Konfigurasi Wi-Fi, pinout hardware, kalibrasi & threshold default
│   ├── smart_well_esp32.ino              # Firmware utama ESP32 (sensor, safety logic, NVS, HTTP WebServer)
│   └── README.md                         # Dokumentasi firmware & wiring
└── frontend/
    ├── package.json                      # Dependensi & build scripts Vite/React/TypeScript
    └── src/
        ├── App.tsx                       # Root layout, routing halaman, banner feedback global
        ├── main.tsx                      # Entry point React DOM
        ├── index.css                     # Styling global & animasi Tailwind
        ├── types/
        │   └── iot.ts                    # Definisi seluruh TypeScript interface/type & DEFAULT_SETTINGS
        ├── services/
        │   ├── esp32Api.ts               # Klien HTTP REST API (GET /api/status & POST commands)
        │   └── mockSimulator.ts          # Engine simulasi lokal (tanpa perangkat fisik)
        ├── hooks/
        │   └── useSmartWell.ts           # State management utama, polling loop, localStorage & activity log
        ├── components/
        │   ├── ConfirmModal.tsx          # Modal konfirmasi START PUMP manual
        │   ├── Header.tsx                # Top bar, toggle Simulation/ESP32 Mode, banner alarm global
        │   ├── Sidebar.tsx               # Navigasi 5 halaman & kartu status sumber data
        │   └── WaterTankVisual.tsx       # Visualisasi animasi tangki air + garis batas min/full
        └── pages/
            ├── DashboardPage.tsx         # Ringkasan 4 kartu utama, mini chart & 5 aktivitas terbaru
            ├── MonitoringPage.tsx        # 4 grafik historis Recharts + filter rentang waktu (1h/6h/24h/7d)
            ├── PumpControlPage.tsx       # Kontrol AUTO/MANUAL, START/STOP, panel dry-run & skenario simulasi
            ├── ActivityHistoryPage.tsx   # Tabel riwayat aktivitas, pencarian, filter & export CSV
            └── SettingsPage.tsx          # Form koneksi ESP32, threshold keselamatan & kalibrasi ultrasonik
```

### 1.2 Dependensi `frontend/package.json`

| Paket | Versi | Peran |
| :--- | :--- | :--- |
| `react` | `^19.2.6` | UI library utama |
| `react-dom` | `^19.2.6` | Renderer DOM React |
| `typescript` | `~6.0.2` | Type-checking (devDependency) |
| `vite` | `^8.0.12` | Bundler & dev server (devDependency) |
| `recharts` | `^2.15.3` | Charting library (`AreaChart`, `LineChart`) |
| `lucide-react` | `^0.511.0` | Ikon UI |
| `tailwindcss` / `@tailwindcss/vite` | `^4.1.7` | Utility-first CSS framework |
| **`mqtt`** | **Belum terpasang** | Perlu ditambahkan (`mqtt` v5.x) untuk koneksi WebSocket `wss://broker.emqx.io:8084/mqtt` |

---

## 2. Analisis Kontrak Data & State Management Frontend

### 2.1 Definisi TypeScript Interface & Type Utama (`frontend/src/types/iot.ts`)

```ts
export type OperatingMode = 'AUTO' | 'MANUAL';

export type TankStatus = 'LOW' | 'NORMAL' | 'FULL' | 'ERROR';

export type AlarmType = 'NONE' | 'DRY_RUN_DETECTED' | 'SENSOR_ERROR';

export type PumpStatus =
  | 'OFF'
  | 'STARTING'
  | 'STABILIZING'
  | 'PUMP RUNNING NORMAL'
  | 'DRY RUN DETECTED'
  | 'WATER TANK FULL'
  | 'SENSOR ERROR';

export type NavPage =
  | 'dashboard'
  | 'monitoring'
  | 'control'
  | 'history'
  | 'settings';

export type TimeRangeFilter = '1h' | '6h' | '24h' | '7d';

export interface Esp32ConfigPayload {
  minWaterLevelPct: number;
  fullWaterLevelPct: number;
  dryRunTimeoutMs: number;
  flowConfirmTimeMs: number;
  minFlowRateLpm: number;
  tankEmptyDistanceCm: number;
  tankFullDistanceCm: number;
}

export interface Esp32LogEntry {
  uptimeSeconds: number;
  activity: string;
  pumpOn: boolean;
  waterLevel: number;
  note: string;
}

export interface Esp32StatusResponse {
  pumpOn: boolean;
  waterLevel: number;
  flowRate: number;
  tankStatus: TankStatus;
  pumpStatus: PumpStatus | string;
  mode: OperatingMode;
  alarm: AlarmType;
  wifiConnected: boolean;
  sensorConnected: boolean;
  uptimeSeconds: number;
  lastUpdate: number;
  distanceCm?: number;
  pumpRuntimeSeconds?: number;
  flowDetected?: boolean;
  flowStableSeconds?: number;
  dryRunElapsedMs?: number;
  tankFullLockout?: boolean;
  config?: Esp32ConfigPayload;
  logs?: Esp32LogEntry[];
}

export interface SensorSettings extends Esp32ConfigPayload {
  esp32Ip: string;
  mockMode: boolean;
  pollingIntervalMs: number;
}

export interface TelemetryPoint {
  timestamp: number;
  timeLabel: string;
  waterLevel: number;
  flowRate: number;
  pumpOn: number;
  source: 'live' | 'simulation';
}

export interface ActivityRecord {
  id: string;
  timestamp: number;
  date: string;
  time: string;
  activity: string;
  pumpStatus: 'ON' | 'OFF';
  waterLevel: number;
  note: string;
  source: 'live' | 'simulation';
}
```

### 2.2 Mekanisme *Simulation Mode* vs *ESP32 Mode* & Pemanggilan Endpoint HTTP

Seluruh state aplikasi dikelola terpusat oleh custom hook `useSmartWell` (`frontend/src/hooks/useSmartWell.ts`), yang menyimpan `settings`, `liveHistory`, `simHistory`, dan `activities` ke `localStorage`.

- **Simulation Mode (`settings.mockMode === true`)**:
  - `useEffect` di `useSmartWell.ts` menjalankan `setInterval` (1000–5000 ms, default `1500` ms) yang memanggil `mockSimulator.tick(settings)` dari `frontend/src/services/mockSimulator.ts`.
  - Seluruh perintah (`handlePumpCommand`, `handleModeChange`, `handleResetAlarm`, `handleTriggerSimScenario`) langsung memanggil method pada instance `mockSimulator` dan meneruskan hasilnya ke `processTelemetry(next, true)`.
- **ESP32 Mode (`settings.mockMode === false`)**:
  - `useEffect` di `useSmartWell.ts` menjalankan polling HTTP periodik ke `settings.esp32Ip` menggunakan `fetchEsp32Status`. Jika fetch gagal (timeout 2500 ms), `esp32Connected` diset `false` dan event `ESP32 Disconnected` dicatat.
  - Satu-satunya file yang melakukan pemanggilan HTTP (`fetch`) adalah **`frontend/src/services/esp32Api.ts`**, dan seluruh fungsinya dipanggil oleh **`frontend/src/hooks/useSmartWell.ts`**:
    - `GET /api/status` → `fetchEsp32Status(esp32Ip)` (dipanggil di polling loop & `handleTestConnection`)
    - `POST /api/pump` → `sendPumpCommand(esp32Ip, state)` (dipanggil di `handlePumpCommand`)
    - `POST /api/mode` → `sendModeCommand(esp32Ip, mode)` (dipanggil di `handleModeChange`)
    - `POST /api/reset-alarm` → `sendResetAlarm(esp32Ip)` (dipanggil di `handleResetAlarm`)
    - `POST /api/settings` → `sendSettingsToEsp32(esp32Ip, settings)` (dipanggil di `handleSaveSettings`)

---

## 3. Analisis Firmware ESP32 Saat Ini

### 3.1 Pinout Saat Ini (`esp32-firmware/config.h`) vs Target Hardware Aktual

| Komponen | Pin Saat Ini (`config.h`) | Target Hardware Aktual | Keterangan |
| :--- | :--- | :--- | :--- |
| Sensor Ultrasonik `TRIG` | `GPIO 5` (`JSN-SR04T`) | **`GPIO 33`** (`HC-SR04`) | Perlu ubah pin & batas valid (`ULTRASONIC_MIN_VALID_CM` saat ini `15.0f` untuk JSN-SR04T; HC-SR04 bisa `2.0f–400.0f`) |
| Sensor Ultrasonik `ECHO` | `GPIO 18` (`JSN-SR04T`) | **`GPIO 32`** (`HC-SR04`) | Gunakan voltage divider jika ECHO 5V ke pin 3.3V ESP32 |
| Sensor Aliran Air (`YF-S201`) | `GPIO 27` (`PIN_FLOW_SENSOR`) | **Dihapus / Tidak dipakai** | Saat ini bentrok dengan pin LED Merah (`GPIO 27`) |
| Relay Pompa | `GPIO 26` (`RELAY_ACTIVE_HIGH = false`) | **`GPIO 26`** (**Active HIGH**) | `RELAY_ACTIVE_HIGH` harus diubah menjadi `true` |
| LED Indikator Hijau | *Belum ada* | **`GPIO 14`** | Perlu ditambahkan inisialisasi & logika indikator |
| LED Indikator Merah | *Belum ada* | **`GPIO 27`** | Perlu ditambahkan; menggantikan `PIN_FLOW_SENSOR` di GPIO 27 |

### 3.2 Logika Kontrol Pompa, Dry-Run & Kalibrasi NVS (`smart_well_esp32.ino`)

- **Kontrol Pompa (`AUTO` / `MANUAL`)**:
  - `setup()` memaksa relay `OFF` terlebih dahulu sebagai failsafe.
  - Di `loop()`, `controlPump()` memanggil `checkTankLevel()` → `checkDryRun()` → logika `MODE_AUTO` → `updatePumpStatus()`.
  - `MODE_AUTO` menyalakan pompa otomatis jika `sensorConnected && activeAlarm == ALARM_NONE && !tankFullLockout && waterLevelPct <= sysConfig.minWaterLevelPct`.
  - Hysteresis tandon penuh: saat `waterLevelPct >= fullWaterLevelPct`, `tankFullLockout = true` dan pompa mati; lockout baru dilepas ketika `waterLevelPct <= minWaterLevelPct`.
  - Pada mode `MANUAL`, `POST /api/pump` (`ON`) tetap memblokir start jika sensor error, alarm aktif, atau tandon penuh.
- **Proteksi Dry-Run (`checkDryRun()`)**:
  - Saat pompa menyala melewati `dryRunTimeoutMs` (default `5000 ms`), firmware mengecek `flowRateLpm < sysConfig.minFlowRateLpm` (default `1.5 L/min`) yang dihitung dari interrupt `flowPulseISR` sensor YF-S201 (`FLOW_CALIBRATION_FACTOR = 7.5f`).
  - Jika gagal, relay dimatikan, `activeAlarm` diset `ALARM_DRY_RUN_DETECTED` (latched hingga reset alarm eksplisit). Jika lolos selama `flowConfirmTimeMs` (`10000 ms`), `flowConfirmedNormal = true` (`PUMP RUNNING NORMAL`).
- **Kalibrasi NVS (`Preferences`)**:
  - Disimpan pada namespace `"smartwell"` (`minLvl`, `fullLvl`, `dryMs`, `flowConfMs`, `minFlow`, `emptyCm`, `fullCm`) melalui `loadConfig()` dan `saveConfig()`.
- **Format JSON (`buildStatusJson()`)**:
  - Menghasilkan payload JSON datar berisi `pumpOn`, `waterLevel`, `flowRate`, `tankStatus`, `pumpStatus`, `mode`, `alarm`, `wifiConnected`, `sensorConnected`, `uptimeSeconds`, `lastUpdate`, `distanceCm`, `pumpRuntimeSeconds`, `flowDetected`, `flowStableSeconds`, `dryRunElapsedMs`, `tankFullLockout`, objek nested `config`, dan array `logs` (ring buffer maksimal `MAX_ACTIVITY_LOGS = 25`).

---

## 4. Gap Analysis (Sudah Ada vs Perlu Dibuat / Dimodifikasi)

### 4.1 Sudah Ada & Siap Pakai
- **Seluruh Komponen UI & Visualisasi**: `WaterTankVisual.tsx`, `ConfirmModal.tsx`, `DashboardPage.tsx`, `MonitoringPage.tsx` (4 grafik Recharts + filter `1h`/`6h`/`24h`/`7d`), dan `ActivityHistoryPage.tsx` (pencarian, filter, export CSV) sudah terhubung via props ke `Esp32StatusResponse` dan `ActivityRecord` sehingga **tidak perlu ditulis ulang**.
- **Struktur Kontrak Data & Persistence**: Interface di `iot.ts`, penyimpanan riwayat di `localStorage`, dan deteksi transisi aktivitas di `processTelemetry()` (`useSmartWell.ts`) sudah siap menerima payload JSON yang sama dari stream MQTT.
- **Logika Keselamatan Lokal ESP32**: Pembacaan ultrasonik dengan rolling median filter 5 sampel, hysteresis `tankFullLockout`, state machine `AUTO`/`MANUAL`, NVS `Preferences`, dan ring buffer `activityLogs` dapat langsung dipertahankan.

### 4.2 Belum Ada & Perlu Dibuat / Dimodifikasi

| Kategori | Target File | Perubahan yang Diperlukan |
| :--- | :--- | :--- |
| **Dependensi Frontend** | `frontend/package.json` | Tambah paket `mqtt` (MQTT.js) untuk koneksi browser via `wss://broker.emqx.io:8084/mqtt`. |
| **Service MQTT Baru** | `frontend/src/services/mqttClient.ts` *(baru)* | Buat klien MQTT over WSS: connect/disconnect, auto-reconnect, subscribe topik status/telemetry & LWT (`online`/`offline`), serta publish command (`pump`, `mode`, `reset-alarm`, `settings`). |
| **Tipe Data** | `frontend/src/types/iot.ts` | Tambah field konfigurasi MQTT di `SensorSettings` & `DEFAULT_SETTINGS` (mis. `mqttBrokerUrl`, `mqttTopicPrefix` / `deviceId`), dan sesuaikan field dry-run berbasis kenaikan level air jika tidak memakai `minFlowRateLpm`. |
| **State & Transport** | `frontend/src/hooks/useSmartWell.ts` | Ganti `setInterval` HTTP polling pada ESP32 mode menjadi subscription MQTT event-driven; ganti `send*Command` HTTP dengan `publish` MQTT; pertahankan `setInterval` hanya untuk `mockMode`. |
| **HTTP Service Lama** | `frontend/src/services/esp32Api.ts` | Hapus atau arsipkan setelah seluruh pemanggilan di `useSmartWell.ts` berpindah ke `mqttClient.ts`. |
| **UI Pengaturan & Header** | `frontend/src/pages/SettingsPage.tsx`, `Header.tsx`, `Sidebar.tsx` | Ubah form `Alamat IP ESP32` & `Interval Polling` menjadi konfigurasi **MQTT Broker URL** (`wss://broker.emqx.io:8084/mqtt`) & **Topic Prefix / Device ID**; ubah teks `JSN-SR04T` menjadi `HC-SR04`; sesuaikan indikator status koneksi di `Header.tsx` dan `Sidebar.tsx`. |
| **Simulator Lokal** | `frontend/src/services/mockSimulator.ts` | Sesuaikan label `JSN-SR04T` ke `HC-SR04` dan selaraskan simulasi dry-run/flow dengan logika tanpa YF-S201. |
| **Firmware ESP32** | `esp32-firmware/config.h` | Ubah pin: `TRIG=33`, `ECHO=32`, `RELAY=26` (`RELAY_ACTIVE_HIGH=true`), tambah `PIN_LED_GREEN=14`, `PIN_LED_RED=27`, hapus `PIN_FLOW_SENSOR`, tambah konfigurasi broker `broker.emqx.io` port `1883` & topik MQTT. |
| **Firmware ESP32** | `esp32-firmware/smart_well_esp32.ino` | Hapus `WebServer` HTTP port 80 & ISR YF-S201; integrasikan `PubSubClient` (TCP 1883) dengan LWT, publish `buildStatusJson()` berkala & saat state berubah, subscribe topik command; ubah `checkDryRun()` agar mendeteksi kenaikan persentase ketinggian air (`waterLevelPct`) atau estimasi flow; tambahkan kontrol LED GPIO 14 & 27. |

---

## 5. Cuplikan Kode Kunci

### 5.1 `frontend/src/types/iot.ts`

```ts
export type OperatingMode = 'AUTO' | 'MANUAL';

export type TankStatus = 'LOW' | 'NORMAL' | 'FULL' | 'ERROR';

export type AlarmType = 'NONE' | 'DRY_RUN_DETECTED' | 'SENSOR_ERROR';

export type PumpStatus =
  | 'OFF'
  | 'STARTING'
  | 'STABILIZING'
  | 'PUMP RUNNING NORMAL'
  | 'DRY RUN DETECTED'
  | 'WATER TANK FULL'
  | 'SENSOR ERROR';

export type NavPage =
  | 'dashboard'
  | 'monitoring'
  | 'control'
  | 'history'
  | 'settings';

export type TimeRangeFilter = '1h' | '6h' | '24h' | '7d';

export interface Esp32ConfigPayload {
  minWaterLevelPct: number;
  fullWaterLevelPct: number;
  dryRunTimeoutMs: number;
  flowConfirmTimeMs: number;
  minFlowRateLpm: number;
  tankEmptyDistanceCm: number;
  tankFullDistanceCm: number;
}

export interface Esp32LogEntry {
  uptimeSeconds: number;
  activity: string;
  pumpOn: boolean;
  waterLevel: number;
  note: string;
}

export interface Esp32StatusResponse {
  pumpOn: boolean;
  waterLevel: number;
  flowRate: number;
  tankStatus: TankStatus;
  pumpStatus: PumpStatus | string;
  mode: OperatingMode;
  alarm: AlarmType;
  wifiConnected: boolean;
  sensorConnected: boolean;
  uptimeSeconds: number;
  lastUpdate: number;
  distanceCm?: number;
  pumpRuntimeSeconds?: number;
  flowDetected?: boolean;
  flowStableSeconds?: number;
  dryRunElapsedMs?: number;
  tankFullLockout?: boolean;
  config?: Esp32ConfigPayload;
  logs?: Esp32LogEntry[];
}

export interface SensorSettings extends Esp32ConfigPayload {
  esp32Ip: string;
  mockMode: boolean;
  pollingIntervalMs: number;
}

export interface TelemetryPoint {
  timestamp: number;
  timeLabel: string;
  waterLevel: number;
  flowRate: number;
  pumpOn: number;
  source: 'live' | 'simulation';
}

export interface ActivityRecord {
  id: string;
  timestamp: number;
  date: string;
  time: string;
  activity: string;
  pumpStatus: 'ON' | 'OFF';
  waterLevel: number;
  note: string;
  source: 'live' | 'simulation';
}

export type SimulationScenario =
  | 'normal_fill'
  | 'dry_run'
  | 'low_tank'
  | 'full_tank'
  | 'sensor_error'
  | 'recover_sensor';

export const DEFAULT_SETTINGS: SensorSettings = {
  esp32Ip: '192.168.1.100',
  mockMode: true,
  pollingIntervalMs: 1500,
  minWaterLevelPct: 30,
  fullWaterLevelPct: 95,
  dryRunTimeoutMs: 5000,
  flowConfirmTimeMs: 10000,
  minFlowRateLpm: 1.5,
  tankEmptyDistanceCm: 150,
  tankFullDistanceCm: 20,
};
```

### 5.2 `frontend/src/services/esp32Api.ts`

```ts
import type {
  Esp32StatusResponse,
  OperatingMode,
  SensorSettings,
} from '../types/iot';

export function normalizeBaseUrl(ipOrUrl: string): string {
  const trimmed = ipOrUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return 'http://192.168.1.100';
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  return `http://${trimmed}`;
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 2500
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } finally {
    window.clearTimeout(timer);
  }
}

async function parseApiResponse(res: Response): Promise<Esp32StatusResponse> {
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const errMsg =
      data && typeof data.error === 'string'
        ? data.error
        : `HTTP ${res.status} dari ESP32`;
    throw new Error(errMsg);
  }
  return data as Esp32StatusResponse;
}

export async function fetchEsp32Status(
  esp32Ip: string
): Promise<Esp32StatusResponse> {
  const baseUrl = normalizeBaseUrl(esp32Ip);
  const res = await fetchWithTimeout(`${baseUrl}/api/status`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  return parseApiResponse(res);
}

export async function sendPumpCommand(
  esp32Ip: string,
  state: 'ON' | 'OFF'
): Promise<Esp32StatusResponse> {
  const baseUrl = normalizeBaseUrl(esp32Ip);
  const res = await fetchWithTimeout(`${baseUrl}/api/pump`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ state }),
  });
  return parseApiResponse(res);
}

export async function sendModeCommand(
  esp32Ip: string,
  mode: OperatingMode
): Promise<Esp32StatusResponse> {
  const baseUrl = normalizeBaseUrl(esp32Ip);
  const res = await fetchWithTimeout(`${baseUrl}/api/mode`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode }),
  });
  return parseApiResponse(res);
}

export async function sendResetAlarm(
  esp32Ip: string
): Promise<Esp32StatusResponse> {
  const baseUrl = normalizeBaseUrl(esp32Ip);
  const res = await fetchWithTimeout(`${baseUrl}/api/reset-alarm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reset: true }),
  });
  return parseApiResponse(res);
}

export async function sendSettingsToEsp32(
  esp32Ip: string,
  settings: SensorSettings
): Promise<Esp32StatusResponse> {
  const baseUrl = normalizeBaseUrl(esp32Ip);
  const res = await fetchWithTimeout(`${baseUrl}/api/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      minWaterLevelPct: settings.minWaterLevelPct,
      fullWaterLevelPct: settings.fullWaterLevelPct,
      dryRunTimeoutMs: settings.dryRunTimeoutMs,
      flowConfirmTimeMs: settings.flowConfirmTimeMs,
      minFlowRateLpm: settings.minFlowRateLpm,
      tankEmptyDistanceCm: settings.tankEmptyDistanceCm,
      tankFullDistanceCm: settings.tankFullDistanceCm,
    }),
  });
  return parseApiResponse(res);
}
```
