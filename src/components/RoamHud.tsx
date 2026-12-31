import { RotateCcw } from 'lucide-react';
import type { RoamTelemetry } from '../scene/rigTypes';

interface RoamHudProps {
  telemetry: RoamTelemetry;
  onResetOrigin: () => void;
  onExitRoam: () => void;
}

export function RoamHud({ telemetry, onResetOrigin, onExitRoam }: RoamHudProps) {
  return (
    <div
      className="fixed bottom-5 left-1/2 z-20 -translate-x-1/2 max-w-[96vw] rounded-xl border border-white/12 px-4 py-2 text-slate-100"
      style={{ backgroundColor: 'rgba(14, 19, 25, 0.90)' }}
    >
      <div className="flex flex-wrap lg:flex-nowrap items-center justify-center gap-x-4 gap-y-2 text-xs">
        <div className="flex items-center gap-2.5 text-slate-300 whitespace-nowrap">
          <span>
            <kbd className="font-mono text-slate-100">WASD</kbd> Move
          </span>
          <span aria-hidden="true" className="text-white/20">·</span>
          <span>
            <kbd className="font-mono text-slate-100">Space</kbd>/<kbd className="font-mono text-slate-100">C</kbd> Altitude
          </span>
          <span aria-hidden="true" className="text-white/20">·</span>
          <span>
            <kbd className="font-mono text-slate-100">Shift</kbd> Boost
          </span>
          <span aria-hidden="true" className="text-white/20 hidden sm:inline">·</span>
          <span className="hidden sm:inline">Drag to orbit</span>
        </div>

        <div className="h-4 w-px bg-white/12 hidden md:block" aria-hidden="true" />

        <div className="flex items-center gap-3 font-mono tabular-nums text-[11px] text-slate-300 whitespace-nowrap">
          <span>
            Alt <strong className="text-slate-100">{telemetry.altitude.toFixed(1)}m</strong>
          </span>
          <span>
            Spd <strong className="text-slate-100">{telemetry.speed.toFixed(1)}m/s</strong>
          </span>
          <span>
            Dist <strong className="text-slate-100">{telemetry.distanceFromOrigin.toFixed(0)}m</strong>
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onResetOrigin}
            className="flex items-center gap-1 rounded-md border border-white/12 px-2.5 py-1 text-xs text-slate-200 hover:bg-white/10 transition-colors whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Origin</span>
          </button>
          <button
            type="button"
            onClick={onExitRoam}
            className="rounded-md bg-white/12 px-2.5 py-1 text-xs font-medium text-white hover:bg-white/20 transition-colors whitespace-nowrap cursor-pointer"
          >
            Exit Roam
          </button>
        </div>
      </div>
    </div>
  );
}
