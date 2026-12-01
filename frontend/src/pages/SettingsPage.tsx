import { useEffect, useState, type FormEvent } from 'react';
import {
  Crosshair,
  FlaskConical,
  PlugZap,
  RotateCcw,
  Ruler,
  Save,
  Sliders,
} from 'lucide-react';
import { DEFAULT_SETTINGS, type SensorSettings } from '../types/iot';

interface SettingsPageProps {
  settings: SensorSettings;
  isBusy: boolean;
  onSaveSettings: (next: SensorSettings) => void;
  onCalibratePoint: (point: 'EMPTY' | 'FULL') => void;
}

export function SettingsPage({
  settings,
  isBusy,
  onSaveSettings,
  onCalibratePoint,
}: SettingsPageProps) {
  const [form, setForm] = useState<SensorSettings>(settings);

  useEffect(() => {
    setForm((prev) => ({
      ...prev,
      tankEmptyDistanceCm: settings.tankEmptyDistanceCm,
      tankFullDistanceCm: settings.tankFullDistanceCm,
      minWaterLevelPct: settings.minWaterLevelPct,
      fullWaterLevelPct: settings.fullWaterLevelPct,
      dryRunTimeoutMs: settings.dryRunTimeoutMs,
      flowConfirmTimeMs: settings.flowConfirmTimeMs,
      minFlowRateLpm: settings.minFlowRateLpm,
    }));
  }, [
    settings.tankEmptyDistanceCm,
    settings.tankFullDistanceCm,
    settings.minWaterLevelPct,
    settings.fullWaterLevelPct,
    settings.dryRunTimeoutMs,
    settings.flowConfirmTimeMs,
    settings.minFlowRateLpm,
  ]);

  const updateField = <K extends keyof SensorSettings>(
    key: K,
    value: SensorSettings[K]
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const sanitized: SensorSettings = {
      ...form,
      mqttBrokerUrl: form.mqttBrokerUrl.trim() || DEFAULT_SETTINGS.mqttBrokerUrl,
      mqttTopicPrefix:
        form.mqttTopicPrefix.trim().replace(/\/+$/, '') ||
        DEFAULT_SETTINGS.mqttTopicPrefix,
      minWaterLevelPct: Math.min(Math.max(form.minWaterLevelPct, 5), 80),
      fullWaterLevelPct: Math.min(
        Math.max(form.fullWaterLevelPct, form.minWaterLevelPct + 10),
        100
      ),
      dryRunTimeoutMs: Math.max(form.dryRunTimeoutMs, 1000),
      flowConfirmTimeMs: Math.max(form.flowConfirmTimeMs, 2000),
      minFlowRateLpm: Math.max(form.minFlowRateLpm, 0.1),
      pollingIntervalMs: Math.min(Math.max(form.pollingIntervalMs, 1000), 5000),
      tankEmptyDistanceCm: Math.max(form.tankEmptyDistanceCm, 5),
      tankFullDistanceCm: Math.min(
        Math.max(form.tankFullDistanceCm, 1),
        form.tankEmptyDistanceCm - 1
      ),
    };
    setForm(sanitized);
    onSaveSettings(sanitized);
  };

  const handleResetDefaults = () => {
    setForm(DEFAULT_SETTINGS);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Card 1: Connection & Mode */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
            <PlugZap className="h-5 w-5 text-sky-600" />
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Koneksi MQTT ESP32 &amp; Mode Operasi
              </h3>
              <p className="text-xs text-slate-500">
                Atur broker MQTT WebSocket dan topic prefix perangkat ESP32
              </p>
            </div>
          </div>

          <div className="mt-5 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                MQTT Broker URL (WebSocket)
              </label>
              <input
                type="text"
                value={form.mqttBrokerUrl}
                onChange={(e) => updateField('mqttBrokerUrl', e.target.value)}
                placeholder="wss://broker.emqx.io:8084/mqtt"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm text-slate-900 outline-none focus:border-sky-500 focus:bg-white"
              />
              <p className="mt-1 text-[11px] text-slate-400">
                Default: <code>wss://broker.emqx.io:8084/mqtt</code>
              </p>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                MQTT Topic Prefix
              </label>
              <input
                type="text"
                value={form.mqttTopicPrefix}
                onChange={(e) => updateField('mqttTopicPrefix', e.target.value)}
                placeholder="qolbun/tandon/esp32_01"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm text-slate-900 outline-none focus:border-sky-500 focus:bg-white"
              />
              <p className="mt-1 text-[11px] text-slate-400">
                Harus sama dengan prefix topik pada firmware ESP32 (contoh:{' '}
                <code>qolbun/tandon/esp32_01</code>).
              </p>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Interval Simulasi Dashboard (ms) — Khusus Simulation Mode
              </label>
              <input
                type="number"
                min={1000}
                max={5000}
                step={250}
                value={form.pollingIntervalMs}
                onChange={(e) =>
                  updateField('pollingIntervalMs', Number(e.target.value))
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm text-slate-900 outline-none focus:border-sky-500 focus:bg-white"
              />
              <p className="mt-1 text-[11px] text-slate-400">
                Hanya berlaku untuk Simulation Mode (default: 1500 ms). Mode ESP32 menggunakan stream MQTT real-time.
              </p>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50/70 p-4">
              <div className="flex items-start gap-3">
                <FlaskConical className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                <div>
                  <span className="block text-sm font-bold text-slate-900">
                    Mock Mode (SIMULATION MODE)
                  </span>
                  <span className="text-xs text-slate-600">
                    Aktifkan untuk menguji dashboard tanpa ESP32. Matikan saat
                    ESP32 asli terhubung.
                  </span>
                </div>
              </div>
              <input
                type="checkbox"
                checked={form.mockMode}
                onChange={(e) => updateField('mockMode', e.target.checked)}
                className="h-5 w-5 cursor-pointer accent-amber-600"
              />
            </div>
          </div>
        </div>

        {/* Card 2: Threshold & Safety Timers */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
            <Sliders className="h-5 w-5 text-emerald-600" />
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Batas Level Air &amp; Timer Keselamatan
              </h3>
              <p className="text-xs text-slate-500">
                Nilai akan disinkronkan ke ESP32 dan disimpan di NVS Flash
              </p>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Batas Level Air Rendah (%)
              </label>
              <input
                type="number"
                min={5}
                max={80}
                step={1}
                value={form.minWaterLevelPct}
                onChange={(e) =>
                  updateField('minWaterLevelPct', Number(e.target.value))
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm text-slate-900 outline-none focus:border-sky-500 focus:bg-white"
              />
              <p className="mt-1 text-[11px] text-slate-400">Default: 30%</p>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Batas Level Air Penuh (%)
              </label>
              <input
                type="number"
                min={50}
                max={100}
                step={1}
                value={form.fullWaterLevelPct}
                onChange={(e) =>
                  updateField('fullWaterLevelPct', Number(e.target.value))
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm text-slate-900 outline-none focus:border-sky-500 focus:bg-white"
              />
              <p className="mt-1 text-[11px] text-slate-400">Default: 95%</p>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Delay Pemeriksaan Dry-Run (ms)
              </label>
              <input
                type="number"
                min={1000}
                max={30000}
                step={500}
                value={form.dryRunTimeoutMs}
                onChange={(e) =>
                  updateField('dryRunTimeoutMs', Number(e.target.value))
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm text-slate-900 outline-none focus:border-sky-500 focus:bg-white"
              />
              <p className="mt-1 text-[11px] text-slate-400">
                Default: 5000 ms (5 detik)
              </p>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Waktu Konfirmasi Aliran (ms)
              </label>
              <input
                type="number"
                min={2000}
                max={60000}
                step={1000}
                value={form.flowConfirmTimeMs}
                onChange={(e) =>
                  updateField('flowConfirmTimeMs', Number(e.target.value))
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm text-slate-900 outline-none focus:border-sky-500 focus:bg-white"
              />
              <p className="mt-1 text-[11px] text-slate-400">
                Default: 10000 ms (10 detik)
              </p>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Batas Minimum Debit Air (L/min)
              </label>
              <input
                type="number"
                min={0.1}
                max={50}
                step={0.1}
                value={form.minFlowRateLpm}
                onChange={(e) =>
                  updateField('minFlowRateLpm', Number(e.target.value))
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm text-slate-900 outline-none focus:border-sky-500 focus:bg-white"
              />
              <p className="mt-1 text-[11px] text-slate-400">
                Aliran di bawah nilai ini setelah masa startup dianggap kondisi
                dry-run (default: 1.5 L/min).
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Card 3: Ultrasonic Calibration */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
          <Ruler className="h-5 w-5 text-violet-600" />
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Kalibrasi Sensor Ultrasonik HC-SR04
            </h3>
            <p className="text-xs text-slate-500">
              Ukur jarak dari permukaan sensor di atap tandon ke permukaan air
              saat tandon kosong dan penuh (dalam cm)
            </p>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Jarak Saat Tandon Kosong (0%) — cm
            </label>
            <input
              type="number"
              min={5}
              max={450}
              step={1}
              value={form.tankEmptyDistanceCm}
              onChange={(e) =>
                updateField('tankEmptyDistanceCm', Number(e.target.value))
              }
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm text-slate-900 outline-none focus:border-sky-500 focus:bg-white"
            />
            <p className="mt-1 text-[11px] text-slate-400">
              Jarak lebih besar (contoh: 16 cm dari sensor ke dasar wadah).
            </p>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Jarak Saat Tandon Penuh (100%) — cm
            </label>
            <input
              type="number"
              min={1}
              max={400}
              step={1}
              value={form.tankFullDistanceCm}
              onChange={(e) =>
                updateField('tankFullDistanceCm', Number(e.target.value))
              }
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm text-slate-900 outline-none focus:border-sky-500 focus:bg-white"
            />
            <p className="mt-1 text-[11px] text-slate-400">
              Jarak lebih kecil saat air penuh (contoh: 1 cm).
            </p>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onCalibratePoint('EMPTY')}
            className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
          >
            <Crosshair className="h-4 w-4" />
            Rekam Posisi Kosong (0%)
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onCalibratePoint('FULL')}
            className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-bold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-50"
          >
            <Crosshair className="h-4 w-4" />
            Rekam Posisi Penuh (100%)
          </button>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center justify-end gap-3">
        <button
          type="button"
          onClick={handleResetDefaults}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
        >
          <RotateCcw className="h-4 w-4" />
          Reset Nilai Default
        </button>

        <button
          type="submit"
          disabled={isBusy}
          className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-sky-700 disabled:opacity-60"
        >
          <Save className="h-4 w-4" />
          Simpan Pengaturan
        </button>
      </div>
    </form>
  );
}
