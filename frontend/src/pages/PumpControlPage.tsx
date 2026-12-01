import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Droplets,
  Fan,
  FlaskConical,
  Play,
  Power,
  RotateCcw,
  ShieldCheck,
  Square,
  Timer,
} from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal';
import type {
  Esp32StatusResponse,
  OperatingMode,
  SensorSettings,
  SimulationScenario,
} from '../types/iot';

interface PumpControlPageProps {
  status: Esp32StatusResponse;
  settings: SensorSettings;
  esp32Connected: boolean;
  isBusy: boolean;
  onPumpCommand: (state: 'ON' | 'OFF') => void;
  onModeChange: (mode: OperatingMode) => void;
  onResetAlarm: () => void;
  onTriggerSimScenario: (scenario: SimulationScenario) => void;
}

export function PumpControlPage({
  status,
  settings,
  esp32Connected,
  isBusy,
  onPumpCommand,
  onModeChange,
  onResetAlarm,
  onTriggerSimScenario,
}: PumpControlPageProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);

  const isTankFull =
    status.sensorConnected && status.waterLevel >= settings.fullWaterLevelPct;
  const hasAlarm = status.alarm !== 'NONE';
  const canStartManually =
    esp32Connected &&
    status.mode === 'MANUAL' &&
    !status.pumpOn &&
    !isTankFull &&
    !hasAlarm &&
    status.sensorConnected;

  const dryRunSec = Math.round(settings.dryRunTimeoutMs / 1000);
  const confirmSec = Math.round(settings.flowConfirmTimeMs / 1000);
  const dryRunElapsedSec = Math.min(
    dryRunSec,
    Math.floor((status.dryRunElapsedMs ?? 0) / 1000)
  );
  const flowStableSec = Math.min(confirmSec, status.flowStableSeconds ?? 0);

  let startBlockReason = '';
  if (!esp32Connected) {
    startBlockReason = 'ESP32 belum terhubung.';
  } else if (status.mode !== 'MANUAL') {
    startBlockReason = 'Ubah mode ke MANUAL MODE untuk menggunakan tombol START PUMP.';
  } else if (hasAlarm) {
    startBlockReason = 'Alarm aktif — periksa sistem lalu klik RESET ALARM terlebih dahulu.';
  } else if (!status.sensorConnected) {
    startBlockReason = 'Sensor ultrasonik error — start pompa dikunci demi keamanan.';
  } else if (isTankFull) {
    startBlockReason = `Tandon penuh (>= ${settings.fullWaterLevelPct}%) — proteksi tandon penuh melarang pompa menyala.`;
  }

  return (
    <div className="space-y-6">
      <ConfirmModal
        open={confirmOpen}
        waterLevel={status.waterLevel}
        fullLevelPct={settings.fullWaterLevelPct}
        dryRunTimeoutSec={dryRunSec}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => {
          setConfirmOpen(false);
          onPumpCommand('ON');
        }}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Main Control Panel */}
        <div className="space-y-6 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-5">
            <div className="flex items-center gap-4">
              <div
                className={`flex h-14 w-14 items-center justify-center rounded-2xl ${
                  status.pumpOn
                    ? 'bg-emerald-100 text-emerald-600'
                    : hasAlarm
                      ? 'bg-rose-100 text-rose-600'
                      : 'bg-slate-100 text-slate-500'
                }`}
              >
                <Fan
                  className={`h-7 w-7 ${status.pumpOn ? 'animate-pump-spin' : ''}`}
                />
              </div>
              <div>
                <p className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
                  Status Pompa Saat Ini
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-2.5">
                  <span className="text-2xl font-extrabold text-slate-900">
                    {status.pumpOn ? 'POMPA MENYALA (ON)' : 'POMPA MATI (OFF)'}
                  </span>
                  <span
                    className={`rounded-full px-3 py-0.5 text-xs font-bold ${
                      status.mode === 'AUTO'
                        ? 'bg-sky-100 text-sky-700'
                        : 'bg-violet-100 text-violet-700'
                    }`}
                  >
                    {status.mode} MODE
                  </span>
                </div>
                <p className="mt-0.5 text-xs font-medium text-slate-500">
                  State firmware: <strong className="text-slate-700">{status.pumpStatus}</strong>
                </p>
              </div>
            </div>
          </div>

          {/* Mode Selection Buttons */}
          <div>
            <p className="mb-2.5 text-xs font-semibold tracking-wider text-slate-400 uppercase">
              Mode Operasi Pompa
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                disabled={isBusy || !esp32Connected}
                onClick={() => onModeChange('AUTO')}
                className={`flex items-center justify-between rounded-xl border-2 px-4 py-3.5 text-left transition disabled:opacity-50 ${
                  status.mode === 'AUTO'
                    ? 'border-sky-500 bg-sky-50 text-sky-900'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div>
                  <span className="block text-sm font-bold">AUTO MODE</span>
                  <span className="text-xs text-slate-500">
                    Otomatis ON &le;{settings.minWaterLevelPct}% &amp; OFF &ge;{settings.fullWaterLevelPct}%
                  </span>
                </div>
                {status.mode === 'AUTO' && (
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-sky-600" />
                )}
              </button>

              <button
                type="button"
                disabled={isBusy || !esp32Connected}
                onClick={() => onModeChange('MANUAL')}
                className={`flex items-center justify-between rounded-xl border-2 px-4 py-3.5 text-left transition disabled:opacity-50 ${
                  status.mode === 'MANUAL'
                    ? 'border-violet-500 bg-violet-50 text-violet-900'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div>
                  <span className="block text-sm font-bold">MANUAL MODE</span>
                  <span className="text-xs text-slate-500">
                    Kontrol manual dengan proteksi keselamatan tetap aktif
                  </span>
                </div>
                {status.mode === 'MANUAL' && (
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-violet-600" />
                )}
              </button>
            </div>
          </div>

          {/* Pump Action Buttons */}
          <div>
            <p className="mb-2.5 text-xs font-semibold tracking-wider text-slate-400 uppercase">
              Kontrol Eksekusi Pompa
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <button
                type="button"
                disabled={isBusy || !canStartManually}
                onClick={() => setConfirmOpen(true)}
                className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
              >
                <Play className="h-4 w-4" />
                START PUMP
              </button>

              <button
                type="button"
                disabled={isBusy || !esp32Connected || !status.pumpOn}
                onClick={() => onPumpCommand('OFF')}
                className="flex items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
              >
                <Square className="h-4 w-4" />
                STOP PUMP
              </button>

              <button
                type="button"
                disabled={isBusy || !esp32Connected || !hasAlarm}
                onClick={onResetAlarm}
                className="flex items-center justify-center gap-2 rounded-xl border-2 border-amber-400 bg-amber-50 px-4 py-3.5 text-sm font-bold text-amber-800 transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400"
              >
                <RotateCcw className="h-4 w-4" />
                RESET ALARM
              </button>
            </div>

            {startBlockReason && !status.pumpOn && (
              <p className="mt-3 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
                <strong className="text-slate-800">Info Start Pompa:</strong>{' '}
                {startBlockReason}
              </p>
            )}
          </div>

          {/* Startup 5s Dry-Run & 10s Flow Stabilization Progress */}
          <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2">
            <div className="rounded-xl bg-slate-50 p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                <span className="flex items-center gap-1.5">
                  <Timer className="h-4 w-4 text-amber-600" />
                  Masa Tunggu Dry-Run ({dryRunSec}s)
                </span>
                <span className="font-mono">
                  {dryRunElapsedSec}s / {dryRunSec}s
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-amber-500 transition-all duration-300"
                  style={{
                    width: `${
                      dryRunSec > 0 ? (dryRunElapsedSec / dryRunSec) * 100 : 0
                    }%`,
                  }}
                />
              </div>
              <p className="mt-2 text-[11px] text-slate-500">
                Jika debit air &lt; {settings.minFlowRateLpm} L/min setelah{' '}
                {dryRunSec} detik, pompa mati otomatis.
              </p>
            </div>

            <div className="rounded-xl bg-slate-50 p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                <span className="flex items-center gap-1.5">
                  <Droplets className="h-4 w-4 text-emerald-600" />
                  Konfirmasi Aliran Stabil ({confirmSec}s)
                </span>
                <span className="font-mono">
                  {flowStableSec}s / {confirmSec}s
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                  style={{
                    width: `${
                      confirmSec > 0 ? (flowStableSec / confirmSec) * 100 : 0
                    }%`,
                  }}
                />
              </div>
              <p className="mt-2 text-[11px] text-slate-500">
                Status menjadi PUMP RUNNING NORMAL setelah aliran stabil selama{' '}
                {confirmSec} detik.
              </p>
            </div>
          </div>
        </div>

        {/* Right Column: Local ESP32 Safety Policy & Mock Test Scenarios */}
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2.5 text-slate-900">
              <ShieldCheck className="h-5 w-5 text-emerald-600" />
              <h3 className="text-base font-bold">Logika Keselamatan ESP32</h3>
            </div>
            <ul className="mt-4 space-y-2.5 text-xs leading-relaxed text-slate-600">
              <li className="flex items-start gap-2">
                <Power className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-600" />
                <span>
                  Seluruh proteksi berjalan lokal di ESP32 menggunakan timer{' '}
                  <code className="rounded bg-slate-100 px-1 font-mono text-[11px]">
                    millis()
                  </code>{' '}
                  non-blocking.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
                <span>
                  Tombol MANUAL tidak pernah bisa memaksa pompa menyala saat
                  tandon penuh (&ge;{settings.fullWaterLevelPct}%) atau alarm
                  dry-run/sensor aktif.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Droplets className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                <span>
                  Hysteresis aktif: setelah penuh ({settings.fullWaterLevelPct}
                  %), pompa AUTO baru boleh menyala lagi jika level turun &le;
                  {settings.minWaterLevelPct}%.
                </span>
              </li>
            </ul>
          </div>

          {settings.mockMode && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5 shadow-sm">
              <div className="flex items-center gap-2 text-amber-900">
                <FlaskConical className="h-5 w-5 text-amber-600" />
                <h3 className="text-sm font-bold">
                  Skenario Uji (SIMULATION MODE)
                </h3>
              </div>
              <p className="mt-1 text-xs text-amber-800/80">
                Uji seluruh perilaku keselamatan tanpa perangkat keras fisik:
              </p>
              <div className="mt-3.5 grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => onTriggerSimScenario('normal_fill')}
                  className="rounded-xl bg-white px-3 py-2 text-left text-xs font-semibold text-slate-800 shadow-2xs ring-1 ring-amber-200 transition hover:bg-emerald-50"
                >
                  1. Simulasi Pengisian Normal (0&rarr;5s&rarr;10s&rarr;95%)
                </button>
                <button
                  type="button"
                  onClick={() => onTriggerSimScenario('dry_run')}
                  className="rounded-xl bg-white px-3 py-2 text-left text-xs font-semibold text-rose-700 shadow-2xs ring-1 ring-amber-200 transition hover:bg-rose-50"
                >
                  2. Simulasi Dry-Run (Aliran 0 &rarr; Cutoff 5 detik)
                </button>
                <button
                  type="button"
                  onClick={() => onTriggerSimScenario('low_tank')}
                  className="rounded-xl bg-white px-3 py-2 text-left text-xs font-semibold text-slate-800 shadow-2xs ring-1 ring-amber-200 transition hover:bg-sky-50"
                >
                  3. Simulasi Tandon Rendah (&lt;{settings.minWaterLevelPct}%)
                </button>
                <button
                  type="button"
                  onClick={() => onTriggerSimScenario('full_tank')}
                  className="rounded-xl bg-white px-3 py-2 text-left text-xs font-semibold text-slate-800 shadow-2xs ring-1 ring-amber-200 transition hover:bg-emerald-50"
                >
                  4. Simulasi Tandon Penuh (&ge;{settings.fullWaterLevelPct}%)
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onTriggerSimScenario('sensor_error')}
                    className="rounded-xl bg-white px-3 py-2 text-center text-xs font-semibold text-rose-700 shadow-2xs ring-1 ring-amber-200 transition hover:bg-rose-50"
                  >
                    Sensor Error
                  </button>
                  <button
                    type="button"
                    onClick={() => onTriggerSimScenario('recover_sensor')}
                    className="rounded-xl bg-white px-3 py-2 text-center text-xs font-semibold text-emerald-700 shadow-2xs ring-1 ring-amber-200 transition hover:bg-emerald-50"
                  >
                    Pulihkan Sensor
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
