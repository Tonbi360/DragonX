import { Pause, Play, SlidersHorizontal } from 'lucide-react';
import type { AnimationState, CameraPreset } from '../scene/rigTypes';

interface InspectQuickBarProps {
  hasClips: boolean;
  animState: AnimationState;
  onTogglePlay: () => void;
  onCameraPreset: (preset: CameraPreset) => void;
  onOpenSettings: () => void;
}

const ANGLES: Array<{ id: CameraPreset; label: string }> = [
  { id: 'three-quarter', label: '3/4' },
  { id: 'front', label: 'Front' },
  { id: 'side', label: 'Side' },
  { id: 'top', label: 'Top' },
];

export function InspectQuickBar({
  hasClips,
  animState,
  onTogglePlay,
  onCameraPreset,
  onOpenSettings,
}: InspectQuickBarProps) {
  return (
    <div
      className="fixed left-1/2 z-20 -translate-x-1/2 max-w-[calc(100vw-24px)] rounded-xl border border-white/12 px-2 py-1.5 text-slate-100"
      style={{
        bottom: 'max(16px, env(safe-area-inset-bottom))',
        backgroundColor: 'rgba(14, 19, 25, 0.88)',
      }}
    >
      <div className="flex items-center gap-1.5">
        {hasClips && (
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={animState.isPlaying ? 'Pause animation' : 'Play animation'}
            className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#f59e0b] text-[#0e1319] hover:bg-[#fbbf24] shrink-0 cursor-pointer"
          >
            {animState.isPlaying ? (
              <Pause className="h-4 w-4" />
            ) : (
              <Play className="h-4 w-4 translate-x-[1px]" />
            )}
          </button>
        )}

        <div className="flex items-center gap-0.5 rounded-lg bg-white/6 p-0.5">
          {ANGLES.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => onCameraPreset(a.id)}
              className="min-h-[32px] rounded-md px-2.5 text-xs font-medium text-slate-200 hover:bg-white/12 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              {a.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Open controls and rig tools"
          className="flex h-9 items-center gap-1.5 rounded-lg border border-white/12 px-2.5 text-xs font-medium text-slate-200 hover:bg-white/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 text-[#f59e0b]" />
          <span className="hidden sm:inline">Tools</span>
        </button>
      </div>
    </div>
  );
}
