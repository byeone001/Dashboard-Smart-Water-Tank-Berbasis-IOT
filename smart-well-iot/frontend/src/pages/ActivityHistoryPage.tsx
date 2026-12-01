import { useMemo, useState } from 'react';
import { Download, History, Search, Trash2 } from 'lucide-react';
import type { ActivityRecord } from '../types/iot';

interface ActivityHistoryPageProps {
  activities: ActivityRecord[];
  onClearActivities: () => void;
}

function getActivityBadgeStyle(activity: string): string {
  const lower = activity.toLowerCase();
  if (
    lower.includes('dry run') ||
    lower.includes('error') ||
    lower.includes('disconnected')
  ) {
    return 'bg-rose-100 text-rose-700 border-rose-200';
  }
  if (
    lower.includes('full') ||
    lower.includes('flow') ||
    lower.includes('connected') ||
    lower.includes('reset')
  ) {
    return 'bg-emerald-100 text-emerald-700 border-emerald-200';
  }
  if (lower.includes('started')) {
    return 'bg-sky-100 text-sky-700 border-sky-200';
  }
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

export function ActivityHistoryPage({
  activities,
  onClearActivities,
}: ActivityHistoryPageProps) {
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<string>('ALL');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activities.filter((item) => {
      if (filterType !== 'ALL') {
        if (filterType === 'ALARM') {
          const isAlarm =
            item.activity.toLowerCase().includes('dry run') ||
            item.activity.toLowerCase().includes('error') ||
            item.activity.toLowerCase().includes('disconnected');
          if (!isAlarm) return false;
        } else if (filterType === 'PUMP') {
          if (!item.activity.toLowerCase().includes('pump')) return false;
        }
      }
      if (!q) return true;
      return (
        item.activity.toLowerCase().includes(q) ||
        item.note.toLowerCase().includes(q) ||
        item.date.toLowerCase().includes(q)
      );
    });
  }, [activities, search, filterType]);

  const handleExportCsv = () => {
    const headers = [
      'Tanggal',
      'Waktu',
      'Aktivitas',
      'Status Pompa',
      'Level Air (%)',
      'Keterangan',
      'Sumber',
    ];
    const rows = filtered.map((r) => [
      r.date,
      r.time,
      `"${r.activity.replace(/"/g, '""')}"`,
      r.pumpStatus,
      r.waterLevel.toFixed(1),
      `"${r.note.replace(/"/g, '""')}"`,
      r.source,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smart-well-activity-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative min-w-56 flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari aktivitas atau keterangan..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-xs text-slate-800 outline-none focus:border-sky-500 focus:bg-white"
            />
          </div>

          <div className="flex items-center gap-1.5">
            {[
              { id: 'ALL', label: 'Semua' },
              { id: 'PUMP', label: 'Pompa' },
              { id: 'ALARM', label: 'Alarm & Error' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterType(tab.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  filterType === tab.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            disabled={activities.length === 0}
            onClick={onClearActivities}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-rose-600 transition hover:bg-rose-50 disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Hapus Log
          </button>
        </div>
      </div>

      {/* Activity Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-12 text-center">
            <History className="h-10 w-10 text-slate-300" />
            <p className="mt-3 text-sm font-semibold text-slate-700">
              Belum ada catatan aktivitas yang sesuai
            </p>
            <p className="mt-1 max-w-md text-xs text-slate-500">
              Setiap kejadian seperti Pump Started, Pump Stopped, Water Flow
              Detected, Dry Run Detected, Water Tank Full, Sensor Error, dan
              koneksi ESP32 akan tercatat otomatis di tabel ini.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                  <th className="px-4 py-3.5">Tanggal</th>
                  <th className="px-4 py-3.5">Waktu</th>
                  <th className="px-4 py-3.5">Aktivitas</th>
                  <th className="px-4 py-3.5">Status Pompa</th>
                  <th className="px-4 py-3.5">Level Air</th>
                  <th className="px-4 py-3.5">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((item) => (
                  <tr
                    key={item.id}
                    className="transition-colors hover:bg-slate-50/80"
                  >
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-slate-600">
                      {item.date}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-slate-600">
                      {item.time}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold ${getActivityBadgeStyle(
                          item.activity
                        )}`}
                      >
                        {item.activity}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          item.pumpStatus === 'ON'
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {item.pumpStatus}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono font-semibold text-slate-800">
                      {item.waterLevel.toFixed(1)}%
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      <span>{item.note}</span>
                      {item.source === 'simulation' && (
                        <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                          SIM
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
