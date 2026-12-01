import { useMemo, useState } from 'react';
import { BarChart3, Clock, Trash2 } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  SensorSettings,
  TelemetryPoint,
  TimeRangeFilter,
} from '../types/iot';

interface MonitoringPageProps {
  history: TelemetryPoint[];
  settings: SensorSettings;
  onClearHistory: () => void;
}

const TIME_FILTERS: Array<{ id: TimeRangeFilter; label: string; ms: number }> = [
  { id: '1h', label: '1 jam terakhir', ms: 60 * 60 * 1000 },
  { id: '6h', label: '6 jam terakhir', ms: 6 * 60 * 60 * 1000 },
  { id: '24h', label: '24 jam terakhir', ms: 24 * 60 * 60 * 1000 },
  { id: '7d', label: '7 hari terakhir', ms: 7 * 24 * 60 * 60 * 1000 },
];

function EmptyChartState({ rangeLabel, mockMode }: { rangeLabel: string; mockMode: boolean }) {
  return (
    <div className="flex h-64 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center">
      <BarChart3 className="h-9 w-9 text-slate-300" />
      <p className="mt-2.5 text-sm font-semibold text-slate-700">
        Data historis belum tersedia untuk rentang {rangeLabel}
      </p>
      <p className="mt-1 max-w-md text-xs text-slate-500">
        {mockMode
          ? 'Grafik akan terisi otomatis seiring berjalannya Simulation Mode setiap beberapa detik.'
          : 'Dashboard tidak membuat data palsu. Sambungkan ESP32 asli agar telemetri sensor terekam secara realtime.'}
      </p>
    </div>
  );
}

export function MonitoringPage({
  history,
  settings,
  onClearHistory,
}: MonitoringPageProps) {
  const [range, setRange] = useState<TimeRangeFilter>('1h');

  const selectedFilter =
    TIME_FILTERS.find((f) => f.id === range) ?? TIME_FILTERS[0];

  const filteredData = useMemo(() => {
    const cutoff = Date.now() - selectedFilter.ms;
    return history.filter((pt) => pt.timestamp >= cutoff);
  }, [history, selectedFilter.ms]);

  return (
    <div className="space-y-6">
      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 flex items-center gap-1.5 text-xs font-semibold text-slate-500">
            <Clock className="h-4 w-4 text-sky-600" />
            Rentang Waktu:
          </span>
          {TIME_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setRange(f.id)}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                range === f.id
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-500">
            Total titik data:{' '}
            <strong className="font-mono text-slate-800">
              {filteredData.length}
            </strong>
          </span>
          {history.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-rose-50 hover:text-rose-600"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Bersihkan Data
            </button>
          )}
        </div>
      </div>

      {/* 4 Monitoring Charts */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {/* 1. Grafik Water Level (%) */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <div className="mb-4">
            <h3 className="text-base font-bold text-slate-900">
              1. Grafik Water Level (%)
            </h3>
            <p className="text-xs text-slate-500">
              Persentase kapasitas air tandon terhadap waktu
            </p>
          </div>
          {filteredData.length === 0 ? (
            <EmptyChartState
              rangeLabel={selectedFilter.label}
              mockMode={settings.mockMode}
            />
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={filteredData}>
                  <defs>
                    <linearGradient id="levelFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0ea5e9" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#0ea5e9" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="timeLabel" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="waterLevel"
                    name="Water Level (%)"
                    stroke="#0284c7"
                    strokeWidth={2}
                    fill="url(#levelFill)"
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* 2. Grafik Water Flow (L/min) */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <div className="mb-4">
            <h3 className="text-base font-bold text-slate-900">
              2. Grafik Water Flow (L/min)
            </h3>
            <p className="text-xs text-slate-500">
              Estimasi debit aliran air berdasarkan kenaikan level tandon (ambang minimum {settings.minFlowRateLpm} L/min)
            </p>
          </div>
          {filteredData.length === 0 ? (
            <EmptyChartState
              rangeLabel={selectedFilter.label}
              mockMode={settings.mockMode}
            />
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={filteredData}>
                  <defs>
                    <linearGradient id="flowFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="timeLabel" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis unit=" L/m" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip />
                  <ReferenceLine
                    y={settings.minFlowRateLpm}
                    stroke="#f59e0b"
                    strokeDasharray="4 4"
                    label={{
                      value: `Min ${settings.minFlowRateLpm}`,
                      position: 'insideTopRight',
                      fontSize: 10,
                      fill: '#b45309',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="flowRate"
                    name="Debit Air (L/min)"
                    stroke="#059669"
                    strokeWidth={2}
                    fill="url(#flowFill)"
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* 3. Grafik Histori Kondisi Pompa */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <div className="mb-4">
            <h3 className="text-base font-bold text-slate-900">
              3. Grafik Histori Kondisi Pompa
            </h3>
            <p className="text-xs text-slate-500">
              Status operasi pompa (1 = ON, 0 = OFF)
            </p>
          </div>
          {filteredData.length === 0 ? (
            <EmptyChartState
              rangeLabel={selectedFilter.label}
              mockMode={settings.mockMode}
            />
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={filteredData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="timeLabel" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis
                    domain={[0, 1]}
                    ticks={[0, 1]}
                    tickFormatter={(v) => (v === 1 ? 'ON' : 'OFF')}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                  />
                  <Tooltip
                    formatter={(value) => [value === 1 ? 'ON' : 'OFF', 'Pompa']}
                  />
                  <Area
                    type="stepAfter"
                    dataKey="pumpOn"
                    name="Kondisi Pompa"
                    stroke="#6366f1"
                    strokeWidth={2}
                    fill="#6366f1"
                    fillOpacity={0.2}
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* 4. Grafik Perubahan Ketinggian Air Berdasarkan Waktu */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <div className="mb-4">
            <h3 className="text-base font-bold text-slate-900">
              4. Perubahan Ketinggian Air vs Batas Hysteresis
            </h3>
            <p className="text-xs text-slate-500">
              Perbandingan level air terhadap batas minimum ({settings.minWaterLevelPct}%) dan penuh ({settings.fullWaterLevelPct}%)
            </p>
          </div>
          {filteredData.length === 0 ? (
            <EmptyChartState
              rangeLabel={selectedFilter.label}
              mockMode={settings.mockMode}
            />
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={filteredData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="timeLabel" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip />
                  <ReferenceLine
                    y={settings.fullWaterLevelPct}
                    stroke="#10b981"
                    strokeDasharray="4 4"
                    label={{
                      value: `Full ${settings.fullWaterLevelPct}%`,
                      position: 'insideBottomRight',
                      fontSize: 10,
                      fill: '#047857',
                    }}
                  />
                  <ReferenceLine
                    y={settings.minWaterLevelPct}
                    stroke="#f43f5e"
                    strokeDasharray="4 4"
                    label={{
                      value: `Min ${settings.minWaterLevelPct}%`,
                      position: 'insideTopRight',
                      fontSize: 10,
                      fill: '#be123c',
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="waterLevel"
                    name="Ketinggian Air (%)"
                    stroke="#0f172a"
                    strokeWidth={2.5}
                    dot={false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
