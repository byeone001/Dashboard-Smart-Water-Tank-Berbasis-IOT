import {
  AlertTriangle,
  Cpu,
  FlaskConical,
  Menu,
  RotateCcw,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { AlarmType, NavPage } from '../types/iot';

interface HeaderProps {
  activePage: NavPage;
  mockMode: boolean;
  esp32Connected: boolean;
  mqttTopicPrefix: string;
  alarm: AlarmType;
  isBusy: boolean;
  onOpenMobileMenu: () => void;
  onToggleMockMode: (enabled: boolean) => void;
  onResetAlarm: () => void;
}

const PAGE_TITLES: Record<NavPage, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Dashboard Utama',
    subtitle: 'Ringkasan ketinggian air, status pompa, debit aliran, dan kesehatan sistem',
  },
  monitoring: {
    title: 'Monitoring Air Realtime',
    subtitle: 'Grafik historis level tandon, debit aliran, dan siklus kerja pompa',
  },
  control: {
    title: 'Kontrol & Proteksi Pompa',
    subtitle: 'Pengaturan mode AUTO/MANUAL, eksekusi pompa, dan panel proteksi dry-run',
  },
  history: {
    title: 'Riwayat Aktivitas',
    subtitle: 'Catatan kejadian pompa, aliran air, alarm dry-run, dan koneksi perangkat',
  },
  settings: {
    title: 'Pengaturan Sensor & Kalibrasi',
    subtitle: 'Konfigurasi broker MQTT, topik perangkat, threshold level air, timer keselamatan, dan jarak sensor',
  },
};

export function Header({
  activePage,
  mockMode,
  esp32Connected,
  mqttTopicPrefix,
  alarm,
  isBusy,
  onOpenMobileMenu,
  onToggleMockMode,
  onResetAlarm,
}: HeaderProps) {
  const meta = PAGE_TITLES[activePage];

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur-md">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            aria-label="Buka menu navigasi"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div>
            <h2 className="text-lg font-bold text-slate-900 sm:text-xl">
              {meta.title}
            </h2>
            <p className="hidden text-xs text-slate-500 sm:block">
              {meta.subtitle}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {mockMode ? (
            <div className="flex items-center gap-2 rounded-full border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800 shadow-2xs">
              <FlaskConical className="h-3.5 w-3.5 text-amber-600" />
              <span>SIMULATION MODE</span>
              <button
                type="button"
                onClick={() => onToggleMockMode(false)}
                className="ml-1 rounded-full bg-amber-200/80 px-2 py-0.5 text-[10px] font-semibold text-amber-900 transition hover:bg-amber-300"
              >
                Switch to ESP32
              </button>
            </div>
          ) : (
            <div
              className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold ${
                esp32Connected
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-rose-200 bg-rose-50 text-rose-700'
              }`}
            >
              {esp32Connected ? (
                <Wifi className="h-3.5 w-3.5" />
              ) : (
                <WifiOff className="h-3.5 w-3.5" />
              )}
              <span>
                {esp32Connected
                  ? `ESP32 Connected (${mqttTopicPrefix})`
                  : `ESP32 Disconnected (${mqttTopicPrefix})`}
              </span>
              <button
                type="button"
                onClick={() => onToggleMockMode(true)}
                className="ml-1 rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-semibold text-slate-700 transition hover:bg-slate-300"
                title="Aktifkan Simulation Mode untuk pengujian tanpa perangkat"
              >
                <Cpu className="mr-0.5 inline h-3 w-3" />
                Mock
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Global Active Safety Alarm Banner */}
      {alarm !== 'NONE' && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rose-200 bg-rose-600 px-4 py-2.5 text-white sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5 text-xs font-semibold sm:text-sm">
            <AlertTriangle className="h-4.5 w-4.5 shrink-0 animate-pulse" />
            <span>
              {alarm === 'DRY_RUN_DETECTED'
                ? 'ALARM: DRY RUN DETECTED — Tidak ada aliran air yang cukup. Pompa dimatikan otomatis demi keamanan!'
                : 'ALARM: SENSOR ERROR — Pembacaan sensor ultrasonik tidak valid. Pompa dikunci OFF.'}
            </span>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onResetAlarm}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-rose-700 shadow-xs transition hover:bg-rose-50 disabled:opacity-60"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            RESET ALARM
          </button>
        </div>
      )}
    </header>
  );
}
