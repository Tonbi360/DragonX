import { FolderOpen, HardDrive } from 'lucide-react';
import type { AppMode, RigReport, WorldPreset } from '../scene/rigTypes';

interface TopBarProps {
  report: RigReport | null;
  mode: AppMode;
  worldPreset: WorldPreset;
  isDriveConnected: boolean;
  onModeChange: (mode: AppMode) => void;
  onLoadLocalClick: () => void;
  onOpenDrive: () => void;
}

export function TopBar({
  report,
  mode,
  worldPreset,
  isDriveConnected,
  onModeChange,
  onLoadLocalClick,
  onOpenDrive,
}: TopBarProps) {
  const isLightSky = worldPreset === 'daylight';
  const verdictTone =
    report?.verdict === 'rigged'
      ? isLightSky
        ? 'text-[#92400e]'
        : 'text-[#fbbf24]'
      : report?.verdict === 'bones-only'
        ? isLightSky
          ? 'text-[#9a3412]'
          : 'text-[#fb923c]'
        : isLightSky
          ? 'text-slate-600'
          : 'text-slate-300';

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-center justify-between gap-4 px-5 py-4">
      {/* Left: minimal wordmark + unboxed 1-line model readout */}
      <div className="pointer-events-auto min-w-0">
        <div
          className={`text-[15px] font-semibold tracking-tight whitespace-nowrap ${
            isLightSky ? 'text-slate-900' : 'text-slate-100'
          }`}
        >
          Scale Yard
        </div>
        {report && (
          <div
            className={`mt-0.5 flex items-center gap-1.5 text-[12px] truncate max-w-[44vw] ${
              isLightSky ? 'text-slate-700' : 'text-slate-300'
            }`}
          >
            <span className="truncate font-medium">{report.modelName}</span>
            <span aria-hidden="true">·</span>
            <span className={`font-medium whitespace-nowrap ${verdictTone}`}>
              {report.verdictLabel}
            </span>
            <span aria-hidden="true" className="hidden sm:inline">
              ·
            </span>
            <span className="hidden sm:inline font-mono tabular-nums whitespace-nowrap">
              {report.boneCount} {report.boneCount === 1 ? 'bone' : 'bones'}
            </span>
          </div>
        )}
      </div>

      {/* Right: compact mode switch + Drive + Load GLB */}
      <div className="pointer-events-auto flex items-center gap-2 shrink-0">
        <div
          className="flex items-center rounded-lg border border-white/12 p-0.5"
          style={{ backgroundColor: 'rgba(14, 19, 25, 0.88)' }}
          role="group"
          aria-label="Viewport mode"
        >
          <button
            type="button"
            onClick={() => onModeChange('inspect')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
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
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              mode === 'roam'
                ? 'bg-[#f59e0b] text-[#0e1319]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Roam
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenDrive}
          className="flex items-center gap-1.5 rounded-lg border border-white/12 px-3 py-2 text-xs font-medium text-slate-100 hover:bg-[#1e2631] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          style={{ backgroundColor: 'rgba(14, 19, 25, 0.88)' }}
          aria-label="Open Google Drive models"
        >
          <HardDrive className="h-3.5 w-3.5 text-slate-300" />
          <span className="hidden sm:inline">
            {isDriveConnected ? 'Drive' : 'Google Drive'}
          </span>
        </button>

        <button
          type="button"
          onClick={onLoadLocalClick}
          className="flex items-center gap-1.5 rounded-lg bg-[#f59e0b] px-3.5 py-2 text-xs font-semibold text-[#0e1319] hover:bg-[#fbbf24] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <FolderOpen className="h-3.5 w-3.5" />
          <span>Load GLB</span>
        </button>
      </div>
    </header>
  );
}
