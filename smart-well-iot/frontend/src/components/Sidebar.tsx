import {
  Activity,
  Droplets,
  Gauge,
  History,
  LayoutDashboard,
  Power,
  Settings,
  X,
} from 'lucide-react';
import type { NavPage } from '../types/iot';

interface SidebarProps {
  activePage: NavPage;
  onSelectPage: (page: NavPage) => void;
  esp32Connected: boolean;
  mockMode: boolean;
  alarmActive: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: NavPage;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'monitoring', label: 'Monitoring Air', icon: Activity },
  { id: 'control', label: 'Kontrol Pompa', icon: Power },
  { id: 'history', label: 'Riwayat Aktivitas', icon: History },
  { id: 'settings', label: 'Pengaturan Sensor', icon: Settings },
];

export function Sidebar({
  activePage,
  onSelectPage,
  esp32Connected,
  mockMode,
  alarmActive,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/60 backdrop-blur-xs lg:hidden"
          onClick={onCloseMobile}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-68 flex-col bg-slate-900 text-slate-100 transition-transform duration-200 ease-out lg:static lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/20 text-sky-400 ring-1 ring-sky-400/30">
              <Droplets className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-wide text-white">
                SMART WELL
              </h1>
              <p className="text-[11px] font-medium tracking-wider text-slate-400">
                IoT DASHBOARD
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
            aria-label="Tutup menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 space-y-1.5 px-3 py-5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectPage(item.id);
                  onCloseMobile();
                }}
                className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-sky-500 text-white shadow-md shadow-sky-500/20'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4.5 w-4.5 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.id === 'control' && alarmActive && (
                  <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-rose-400 ring-2 ring-rose-500/40" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom Device Status Card */}
        <div className="border-t border-slate-800 p-4">
          <div className="rounded-xl bg-slate-800/80 p-3.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-xs font-medium text-slate-300">
                <Gauge className="h-3.5 w-3.5 text-sky-400" />
                Sumber Data
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  mockMode
                    ? 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-400/30'
                    : esp32Connected
                      ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/30'
                      : 'bg-rose-500/15 text-rose-300 ring-1 ring-rose-400/30'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    mockMode
                      ? 'bg-amber-400'
                      : esp32Connected
                        ? 'bg-emerald-400'
                        : 'bg-rose-400'
                  }`}
                />
                {mockMode
                  ? 'SIMULASI'
                  : esp32Connected
                    ? 'ESP32 LIVE'
                    : 'OFFLINE'}
              </span>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
              {mockMode
                ? 'Menjalankan simulasi lokal tanpa perangkat ESP32 fisik.'
                : esp32Connected
                  ? 'Kontrol keselamatan aktif langsung pada firmware ESP32.'
                  : 'Menunggu koneksi REST API dari perangkat ESP32.'}
            </p>
          </div>
        </div>
      </aside>
    </>
  );
}
