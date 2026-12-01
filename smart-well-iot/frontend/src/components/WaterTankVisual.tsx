interface WaterTankVisualProps {
  levelPct: number;
  minLevelPct: number;
  fullLevelPct: number;
  sensorConnected: boolean;
  isFilling: boolean;
}

export function WaterTankVisual({
  levelPct,
  minLevelPct,
  fullLevelPct,
  sensorConnected,
  isFilling,
}: WaterTankVisualProps) {
  const clamped = Math.min(100, Math.max(0, levelPct));

  let liquidColor = 'bg-amber-400';
  let liquidWaveFill = '#f59e0b';
  let borderColor = 'border-amber-300';

  if (!sensorConnected) {
    liquidColor = 'bg-slate-300';
    liquidWaveFill = '#94a3b8';
    borderColor = 'border-rose-300';
  } else if (clamped < minLevelPct) {
    liquidColor = 'bg-rose-500';
    liquidWaveFill = '#f43f5e';
    borderColor = 'border-rose-300';
  } else if (clamped >= fullLevelPct) {
    liquidColor = 'bg-emerald-500';
    liquidWaveFill = '#10b981';
    borderColor = 'border-emerald-300';
  }

  return (
    <div
      className={`relative flex h-40 w-28 shrink-0 flex-col justify-end overflow-hidden rounded-2xl border-2 bg-slate-100 shadow-inner transition-colors duration-300 sm:h-44 sm:w-32 ${borderColor}`}
    >
      <div
        className={`relative w-full transition-all duration-700 ease-out ${liquidColor} ${borderColor}`}
        style={{ height: `${sensorConnected ? clamped : 0}%` }}
      >
        {/* Animated wave crest */}
        {sensorConnected && clamped > 2 && clamped < 100 && (
          <div className="pointer-events-none absolute -top-3 left-0 h-4 w-[200%] overflow-hidden">
            <svg
              viewBox="0 0 200 20"
              preserveAspectRatio="none"
              className={`h-full w-full ${
                isFilling ? 'animate-wave-fast' : 'animate-wave-slow'
              }`}
            >
              <path
                d="M0,10 C25,0 50,20 75,10 C100,0 125,20 150,10 C175,0 190,15 200,10 L200,20 L0,20 Z"
                fill={liquidWaveFill}
              />
            </svg>
          </div>
        )}
      </div>

      {/* Full level marker line */}
      <div
        className="pointer-events-none absolute right-0 left-0 border-t border-dashed border-emerald-600/60"
        style={{ bottom: `${fullLevelPct}%` }}
      >
        <span className="absolute -top-3.5 right-1 rounded bg-white/85 px-1 text-[9px] font-bold text-emerald-700">
          {fullLevelPct}%
        </span>
      </div>

      {/* Low level marker line */}
      <div
        className="pointer-events-none absolute right-0 left-0 border-t border-dashed border-rose-600/60"
        style={{ bottom: `${minLevelPct}%` }}
      >
        <span className="absolute -top-3.5 right-1 rounded bg-white/85 px-1 text-[9px] font-bold text-rose-700">
          {minLevelPct}%
        </span>
      </div>

      {/* Center percentage label */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <span className="rounded-lg bg-white/85 px-2.5 py-1 text-sm font-extrabold text-slate-900 shadow-xs backdrop-blur-xs">
          {sensorConnected ? `${clamped.toFixed(0)}%` : 'ERR'}
        </span>
      </div>
    </div>
  );
}
