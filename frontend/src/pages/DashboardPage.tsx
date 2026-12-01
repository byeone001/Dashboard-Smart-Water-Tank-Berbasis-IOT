import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Clock,
  Cpu,
  Droplet,
  Fan,
  Radio,
  ShieldAlert,
  Waves,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { WaterTankVisual } from '../components/WaterTankVisual';
import type {
  ActivityRecord,
  Esp32StatusResponse,
  NavPage,
  SensorSettings,
  TelemetryPoint,
} from '../types/iot';

interface DashboardPageProps {
  status: Esp32StatusResponse;
  settings: SensorSettings;
  esp32Connected: boolean;
  lastUpdatedAt: number | null;
  history: TelemetryPoint[];
  activities: ActivityRecord[];
  onNavigate: (page: NavPage) => void;
}

function formatDuration(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  return [hrs, mins, secs].map((v) => String(v).padStart(2, '0')).join(':');
}

export function DashboardPage({
  status,
  settings,
  esp32Connected,
  lastUpdatedAt,
  history,
  activities,
  onNavigate,
}: DashboardPageProps) {
  const { waterLevel, pumpOn, flowRate, mode, alarm, sensorConnected, wifiConnected } =
    status;

  // Water level status styling: <30% red, 30-94% yellow, >=95% green
  let waterBadge = {
    label: 'LEVEL NORMAL',
    classes: 'bg-amber-100 text-amber-800 border-amber-200',
    textColor: 'text-amber-600',
  };
  if (!sensorConnected) {
    waterBadge = {
      label: 'SENSOR ERROR',
      classes: 'bg-rose-100 text-rose-800 border-rose-200',
      textColor: 'text-rose-600',
    };
  } else if (waterLevel < settings.minWaterLevelPct) {
    waterBadge = {
      label: 'AIR SEDIKIT (RENDAH)',
      classes: 'bg-rose-100 text-rose-800 border-rose-200',
      textColor: 'text-rose-600',
    };
  } else if (waterLevel >= settings.fullWaterLevelPct) {
    waterBadge = {
      label: 'WATER TANK FULL',
      classes: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      textColor: 'text-emerald-600',
    };
  }

  const zeroFlowWarning =
    pumpOn && flowRate < settings.minFlowRateLpm;

  const flowDetected = flowRate >= settings.minFlowRateLpm;

  const lastUpdateStr = lastUpdatedAt
    ? new Date(lastUpdatedAt).toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      })
    : 'Belum ada data';

  const recentChartData = history.slice(-30);
  const recentActivities = activities.slice(0, 5);

  return (
    <div className="space-y-6">
      {/* 4 Primary Information Cards */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-4">
        {/* A. WATER LEVEL */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
                Water Level
              </p>
              <h3 className={`mt-1 text-3xl font-extrabold ${waterBadge.textColor}`}>
                {sensorConnected ? `${waterLevel.toFixed(1)}%` : 'ERR'}
              </h3>
            </div>
            <div className="rounded-xl bg-sky-50 p-2.5 text-sky-600">
              <Droplet className="h-5 w-5" />
            </div>
          </div>

          <div className="my-4 flex items-center justify-between gap-4">
            <WaterTankVisual
              levelPct={waterLevel}
              minLevelPct={settings.minWaterLevelPct}
              fullLevelPct={settings.fullWaterLevelPct}
              sensorConnected={sensorConnected}
              isFilling={pumpOn && flowDetected}
            />
            <div className="flex-1 space-y-2 text-xs">
              <div>
                <span className="text-slate-400">Status Tandon</span>
                <div
                  className={`mt-1 inline-block rounded-lg border px-2.5 py-1 text-[11px] font-bold ${waterBadge.classes}`}
                >
                  {waterBadge.label}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 p-2.5">
                <span className="text-[11px] text-slate-500">Tinggi Air</span>
                <p className="font-mono text-sm font-bold text-slate-800">
                  {sensorConnected && status.distanceCm !== undefined
                    ? `${status.distanceCm.toFixed(1)} cm`
                    : '-- cm'}
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-[11px] text-slate-500">
            <span>Min: {settings.minWaterLevelPct}%</span>
            <span>Penuh: {settings.fullWaterLevelPct}%</span>
          </div>
        </div>

        {/* B. PUMP STATUS */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
                Pump Status
              </p>
              <div className="mt-1 flex items-center gap-2.5">
                <span
                  className={`text-3xl font-extrabold ${
                    pumpOn ? 'text-emerald-600' : 'text-slate-700'
                  }`}
                >
                  {pumpOn ? 'ON' : 'OFF'}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                    mode === 'AUTO'
                      ? 'bg-sky-100 text-sky-700'
                      : 'bg-violet-100 text-violet-700'
                  }`}
                >
                  {mode}
                </span>
              </div>
            </div>
            <div
              className={`flex h-12 w-12 items-center justify-center rounded-2xl ${
                pumpOn
                  ? 'bg-emerald-100 text-emerald-600'
                  : 'bg-slate-100 text-slate-400'
              }`}
            >
              <Fan className={`h-6 w-6 ${pumpOn ? 'animate-pump-spin' : ''}`} />
            </div>
          </div>

          <div className="my-4 space-y-3">
            <div className="rounded-xl bg-slate-50 p-3">
              <span className="text-[11px] font-medium text-slate-400">
                Kondisi Operasi
              </span>
              <p
                className={`mt-0.5 text-sm font-bold ${
                  alarm !== 'NONE'
                    ? 'text-rose-600'
                    : status.pumpStatus === 'PUMP RUNNING NORMAL'
                      ? 'text-emerald-600'
                      : status.pumpStatus === 'WATER TANK FULL'
                        ? 'text-emerald-700'
                        : 'text-slate-800'
                }`}
              >
                {status.pumpStatus}
              </p>
            </div>

            <div className="flex items-center justify-between rounded-xl bg-slate-50 p-3">
              <span className="flex items-center gap-1.5 text-xs text-slate-500">
                <Clock className="h-3.5 w-3.5 text-slate-400" />
                Lama Bekerja
              </span>
              <span className="font-mono text-sm font-bold text-slate-900">
                {formatDuration(status.pumpRuntimeSeconds ?? 0)}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('control')}
            className="flex w-full items-center justify-between border-t border-slate-100 pt-3 text-xs font-semibold text-sky-600 transition hover:text-sky-700"
          >
            <span>Kelola Kontrol Pompa</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* C. WATER FLOW */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
                Water Flow
              </p>
              <h3 className="mt-1 font-mono text-3xl font-extrabold text-slate-900">
                {flowRate.toFixed(2)}{' '}
                <span className="text-base font-semibold text-slate-400">
                  L/min
                </span>
              </h3>
            </div>
            <div
              className={`rounded-xl p-2.5 ${
                flowDetected
                  ? 'bg-emerald-50 text-emerald-600'
                  : 'bg-slate-100 text-slate-400'
              }`}
            >
              <Waves className="h-5 w-5" />
            </div>
          </div>

          <div className="my-4 space-y-3">
            <div className="flex items-center justify-between rounded-xl bg-slate-50 p-3">
              <span className="text-xs text-slate-500">Deteksi Aliran Air</span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                  flowDetected
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-slate-200 text-slate-600'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    flowDetected ? 'bg-emerald-500' : 'bg-slate-400'
                  }`}
                />
                {flowDetected ? 'Air Terdeteksi' : 'Tidak Terdeteksi'}
              </span>
            </div>

            {zeroFlowWarning ? (
              <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  Peringatan: Pompa menyala namun aliran di bawah{' '}
                  <strong>{settings.minFlowRateLpm} L/min</strong>. Pemeriksaan
                  dry-run aktif!
                </span>
              </div>
            ) : (
              <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Ambang Minimum</span>
                  <span className="font-mono font-bold text-slate-800">
                    {settings.minFlowRateLpm.toFixed(1)} L/min
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between">
                  <span className="text-slate-500">Aliran Stabil</span>
                  <span className="font-mono font-bold text-slate-800">
                    {status.flowStableSeconds ?? 0}s /{' '}
                    {Math.round(settings.flowConfirmTimeMs / 1000)}s
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-[11px] text-slate-500">
            <span>Estimasi Aliran (Delta Level Air)</span>
            <span>Dry-run timeout: {settings.dryRunTimeoutMs / 1000}s</span>
          </div>
        </div>

        {/* D. SYSTEM STATUS */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
                System Status
              </p>
              <h3
                className={`mt-1 text-xl font-extrabold ${
                  esp32Connected && sensorConnected && alarm === 'NONE'
                    ? 'text-emerald-600'
                    : alarm !== 'NONE' || !esp32Connected
                      ? 'text-rose-600'
                      : 'text-amber-600'
                }`}
              >
                {!esp32Connected
                  ? 'DISCONNECTED'
                  : alarm !== 'NONE'
                    ? 'ALARM AKTIF'
                    : sensorConnected
                      ? 'SISTEM SEHAT'
                      : 'SENSOR ERROR'}
              </h3>
            </div>
            <div className="rounded-xl bg-slate-100 p-2.5 text-slate-600">
              <Cpu className="h-5 w-5" />
            </div>
          </div>

          <div className="my-4 space-y-2 text-xs">
            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2">
              <span className="flex items-center gap-2 text-slate-600">
                <Radio className="h-3.5 w-3.5" />
                ESP32 Controller
              </span>
              <span
                className={`font-bold ${
                  esp32Connected ? 'text-emerald-600' : 'text-rose-600'
                }`}
              >
                {esp32Connected ? 'Connected' : 'Disconnected'}
              </span>
            </div>

            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2">
              <span className="flex items-center gap-2 text-slate-600">
                {wifiConnected ? (
                  <Wifi className="h-3.5 w-3.5" />
                ) : (
                  <WifiOff className="h-3.5 w-3.5" />
                )}
                Koneksi Wi-Fi
              </span>
              <span
                className={`font-bold ${
                  wifiConnected ? 'text-emerald-600' : 'text-rose-600'
                }`}
              >
                {wifiConnected ? 'Connected' : 'Disconnected'}
              </span>
            </div>

            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2">
              <span className="flex items-center gap-2 text-slate-600">
                <ShieldAlert className="h-3.5 w-3.5" />
                Sensor Level & Flow
              </span>
              <span
                className={`font-bold ${
                  sensorConnected ? 'text-emerald-600' : 'text-rose-600'
                }`}
              >
                {sensorConnected ? 'Normal' : 'Error'}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-[11px] text-slate-500">
            <span>Pembaruan Terakhir</span>
            <span className="font-mono font-semibold text-slate-700">
              {lastUpdateStr}
            </span>
          </div>
        </div>
      </div>

      {/* Bottom Overview Row: Live Mini Trend & Recent Activity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h4 className="text-base font-bold text-slate-900">
                Tren Ketinggian Air & Debit Aliran
              </h4>
              <p className="text-xs text-slate-500">
                {settings.mockMode
                  ? `Simulasi lokal setiap ${settings.pollingIntervalMs / 1000} detik`
                  : 'Stream MQTT Real-Time'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('monitoring')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <Activity className="h-3.5 w-3.5 text-sky-600" />
              Grafik Lengkap
            </button>
          </div>

          {recentChartData.length === 0 ? (
            <div className="flex h-56 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center">
              <Activity className="h-8 w-8 text-slate-300" />
              <p className="mt-2 text-sm font-semibold text-slate-600">
                Belum ada data telemetri terekam
              </p>
              <p className="mt-1 max-w-sm text-xs text-slate-400">
                Hubungkan perangkat ESP32 atau aktifkan Simulation Mode untuk mulai merekam grafik realtime.
              </p>
            </div>
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={recentChartData}>
                  <defs>
                    <linearGradient id="dashLevelGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0ea5e9" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#0ea5e9" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="timeLabel" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} unit="%" />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="waterLevel"
                    name="Level Air (%)"
                    stroke="#0284c7"
                    strokeWidth={2}
                    fill="url(#dashLevelGrad)"
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Recent Activities Summary */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <h4 className="text-base font-bold text-slate-900">
              Aktivitas Terbaru
            </h4>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="text-xs font-semibold text-sky-600 hover:text-sky-700"
            >
              Lihat Semua
            </button>
          </div>

          {recentActivities.length === 0 ? (
            <div className="flex h-56 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-5 text-center">
              <p className="text-sm font-semibold text-slate-600">
                Belum ada riwayat aktivitas
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Perubahan status pompa, alarm, dan koneksi akan tercatat di sini.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {recentActivities.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-100 bg-slate-50/70 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800">
                      {item.activity}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">
                      {item.time}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] text-slate-500">
                    {item.note}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
