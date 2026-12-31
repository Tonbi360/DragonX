import { SlidersHorizontal } from 'lucide-react';
import type { AppMode, RigReport, WorldPreset } from '../scene/rigTypes';

interface TopBarProps {
  report: RigReport | null;
  mode: AppMode;
  worldPreset: WorldPreset;
  onModeChange: (mode: AppMode) => void;
  onOpenSettings: () => void;
}

export function TopBar({
  report,
  mode,
  worldPreset,
  onModeChange,
  onOpenSettings,
}: TopBarProps) {
  const isLightSky = worldPreset === 'daylight';

  return (
    <header
      className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-center justify-between gap-3 px-4 sm:px-5"
      style={{ paddingTop: 'max(12px, env(safe-area-inset-top))' }}
    >
      {/* Left: compact Inspect / Roam switch (always fits cleanly on mobile) */}
      <div
        className="pointer-events-auto flex items-center rounded-xl border border-white/14 p-1 shrink-0"
        style={{ backgroundColor: 'rgba(14, 19, 25, 0.88)' }}
        role="group"
        aria-label="Viewport mode"
      >
        <button
          type="button"
          onClick={() => onModeChange('inspect')}
          className={`min-h-[36px] rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            mode === 'inspect'
              ? 'bg-[#f59e0b] text-[#0e1319]'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          Inspect
        </button>
        <button
          type="button"
          onClick={() => onModeChange('roam')}
          className={`min-h-[36px] rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            mode === 'roam'
              ? 'bg-[#f59e0b] text-[#0e1319]'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          Roam
        </button>
      </div>

      {/* Center: quiet wordmark & model name (hidden on narrow mobile to avoid overlap) */}
      <div className="hidden md:flex flex-col items-center min-w-0 max-w-[40vw] text-center">
        <span
          className={`text-sm font-semibold tracking-tight whitespace-nowrap ${
            isLightSky ? 'text-slate-900' : 'text-slate-100'
          }`}
        >
          Scale Yard
        </span>
        {report && (
          <span
            className={`text-[11px] truncate max-w-full ${
              isLightSky ? 'text-slate-700' : 'text-slate-300'
            }`}
          >
            {report.modelName}
          </span>
        )}
      </div>

      {/* Right: single clean Settings trigger (all dev tools, Drive & Load live inside) */}
      <button
        type="button"
        onClick={onOpenSettings}
        aria-label="Open settings and models"
        className="pointer-events-auto flex min-h-[44px] items-center gap-2 rounded-xl border border-white/14 px-3.5 text-xs font-medium text-slate-100 hover:bg-[#1b232e] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        style={{ backgroundColor: 'rgba(14, 19, 25, 0.88)' }}
      >
        <SlidersHorizontal className="h-4 w-4 text-[#f59e0b]" />
        <span>Settings</span>
      </button>
    </header>
  );
}
