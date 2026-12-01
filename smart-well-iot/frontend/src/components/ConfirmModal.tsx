import { AlertCircle, Power, ShieldCheck, X } from 'lucide-react';

interface ConfirmModalProps {
  open: boolean;
  waterLevel: number;
  fullLevelPct: number;
  dryRunTimeoutSec: number;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  waterLevel,
  fullLevelPct,
  dryRunTimeoutSec,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-100 text-amber-600">
              <Power className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Konfirmasi START PUMP
              </h3>
              <p className="text-xs text-slate-500">
                Pastikan sumber air sumur dan jalur pipa siap beroperasi
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-2.5 rounded-xl bg-slate-50 p-3.5 text-xs text-slate-700">
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Level Air Tandon Saat Ini</span>
            <span className="font-bold text-slate-900">
              {waterLevel.toFixed(1)}%
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Batas Cutoff Penuh</span>
            <span className="font-bold text-emerald-700">{fullLevelPct}%</span>
          </div>
          <div className="flex items-start gap-2 border-t border-slate-200 pt-2.5 text-slate-600">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
            <span>
              Proteksi otomatis aktif: jika tidak ada aliran air dalam{' '}
              <strong>{dryRunTimeoutSec} detik</strong>, ESP32 akan mematikan
              pompa otomatis (DRY RUN DETECTED).
            </span>
          </div>
          <div className="flex items-start gap-2 text-slate-600">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>
              Mode MANUAL tidak mengabaikan proteksi tandon penuh maupun dry-run.
            </span>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700"
          >
            <Power className="h-4 w-4" />
            Ya, Nyalakan Pompa
          </button>
        </div>
      </div>
    </div>
  );
}
