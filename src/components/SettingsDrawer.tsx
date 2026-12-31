import { useMemo, useState } from 'react';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Download,
  FolderOpen,
  HardDrive,
  Pause,
  Play,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { formatCompactNumber, formatDuration, formatFileSize } from '../scene/rigMath';
import type {
  AnimationState,
  BoneRotationDeg,
  CameraPreset,
  RigReport,
  ViewOptions,
  WorldPreset,
} from '../scene/rigTypes';

export type SettingsTab = 'models' | 'world' | 'animate' | 'rig';

interface SettingsDrawerProps {
  open: boolean;
  activeTab: SettingsTab;
  report: RigReport | null;
  repoModels: string[];
  loadingRepoModel: string | null;
  options: ViewOptions;
  animState: AnimationState;
  selectedBoneIndex: number;
  boneRotation: BoneRotationDeg;
  flexActive: boolean;
  isDriveConnected: boolean;
  onClose: () => void;
  onTabChange: (tab: SettingsTab) => void;
  onLoadLocalClick: () => void;
  onOpenDrive: () => void;
  onLoadRepoModel: (fileName: string) => void;
  onUseDemoDragon: () => void;
  onOptionsChange: (partial: Partial<ViewOptions>) => void;
  onCameraPreset: (preset: CameraPreset) => void;
  onSnapToGround: () => void;
  onResetPosition: () => void;
  onSelectBone: (index: number) => void;
  onBoneRotationChange: (rot: BoneRotationDeg) => void;
  onToggleFlex: () => void;
  onResetBone: () => void;
  onResetAllBones: () => void;
  onSelectClip: (index: number) => void;
  onTogglePlay: () => void;
  onSetSpeed: (speed: number) => void;
  onToggleLoop: () => void;
  onSeek: (time: number) => void;
}

const WORLD_PRESETS: Array<{ id: WorldPreset; label: string }> = [
  { id: 'daylight', label: 'Daylight' },
  { id: 'dusk', label: 'Dusk' },
  { id: 'studio', label: 'Studio' },
];

const CAMERA_PRESETS: Array<{ id: CameraPreset; label: string }> = [
  { id: 'three-quarter', label: '3/4' },
  { id: 'front', label: 'Front' },
  { id: 'side', label: 'Side' },
  { id: 'rear', label: 'Rear' },
  { id: 'top', label: 'Top' },
];

const TABS: Array<{ id: SettingsTab; label: string }> = [
  { id: 'models', label: 'Models' },
  { id: 'world', label: 'World' },
  { id: 'animate', label: 'Animate' },
  { id: 'rig', label: 'Rig Lab' },
];

export function SettingsDrawer({
  open,
  activeTab,
  report,
  repoModels,
  loadingRepoModel,
  options,
  animState,
  selectedBoneIndex,
  boneRotation,
  flexActive,
  isDriveConnected,
  onClose,
  onTabChange,
  onLoadLocalClick,
  onOpenDrive,
  onLoadRepoModel,
  onUseDemoDragon,
  onOptionsChange,
  onCameraPreset,
  onSnapToGround,
  onResetPosition,
  onSelectBone,
  onBoneRotationChange,
  onToggleFlex,
  onResetBone,
  onResetAllBones,
  onSelectClip,
  onTogglePlay,
  onSetSpeed,
  onToggleLoop,
  onSeek,
}: SettingsDrawerProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [boneSearch, setBoneSearch] = useState('');

  const bones = report?.bones ?? [];
  const filteredBones = useMemo(() => {
    const q = boneSearch.trim().toLowerCase();
    if (!q) return bones;
    return bones.filter((b) => b.name.toLowerCase().includes(q));
  }, [bones, boneSearch]);

  const currentBone = bones.find((b) => b.index === selectedBoneIndex) ?? null;

  if (!open) return null;

  const stepBone = (delta: number) => {
    if (bones.length === 0) return;
    const next = (selectedBoneIndex + delta + bones.length) % bones.length;
    onSelectBone(next);
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-end md:items-stretch md:justify-end"
      style={{ backgroundColor: 'rgba(6, 9, 13, 0.56)' }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Settings and rig tools"
    >
      <div
        className="w-full md:w-[390px] max-h-[78vh] md:max-h-full rounded-t-2xl md:rounded-none md:border-l border-t md:border-t-0 border-white/14 bg-[#11161d] text-slate-100 flex flex-col shadow-2xl"
        style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile drag handle indicator */}
        <div className="flex justify-center pt-2.5 md:hidden">
          <div className="h-1 w-10 rounded-full bg-white/20" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold tracking-tight">Settings</h2>
            {report && (
              <p className="mt-0.5 text-[11px] text-slate-400 truncate">
                {report.modelName} · {report.verdictLabel}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="grid grid-cols-4 gap-1 border-b border-white/10 px-3 py-2">
          {TABS.map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onTabChange(t.id)}
                className={`min-h-[36px] rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-white/14 text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Scrollable Content */}
        <div className="sy-scroll flex-1 overflow-y-auto px-4 py-4 space-y-5">
          {/* MODELS TAB */}
          {activeTab === 'models' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onLoadLocalClick();
                  }}
                  className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#f59e0b] px-3 text-xs font-semibold text-[#0e1319] hover:bg-[#fbbf24] transition-colors cursor-pointer"
                >
                  <FolderOpen className="h-4 w-4" />
                  <span>Load GLB</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenDrive();
                  }}
                  className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-white/14 bg-white/6 px-3 text-xs font-medium text-slate-100 hover:bg-white/12 transition-colors cursor-pointer"
                >
                  <HardDrive className="h-4 w-4 text-slate-300" />
                  <span>{isDriveConnected ? 'Google Drive' : 'Connect Drive'}</span>
                </button>
              </div>

              {/* Repo Models folder section */}
              <div className="border-t border-white/10 pt-4">
                <h3 className="text-xs font-semibold text-slate-200">Repo Models</h3>
                {repoModels.length > 0 ? (
                  <div className="mt-2.5 space-y-1.5">
                    {repoModels.map((fileName) => {
                      const isCurrent = report?.modelName === fileName;
                      const isBusy = loadingRepoModel === fileName;
                      return (
                        <button
                          key={fileName}
                          type="button"
                          onClick={() => onLoadRepoModel(fileName)}
                          disabled={isBusy}
                          className={`flex w-full min-h-[44px] items-center justify-between gap-2 rounded-lg border px-3 text-left text-xs transition-colors cursor-pointer ${
                            isCurrent
                              ? 'border-[#f59e0b]/60 bg-[#f59e0b]/12 text-[#fbbf24]'
                              : 'border-white/10 bg-[#0b0f14] text-slate-200 hover:bg-white/8'
                          }`}
                        >
                          <span className="truncate font-medium">{fileName}</span>
                          <span className="text-[11px] shrink-0 text-slate-400">
                            {isBusy ? 'Loading…' : isCurrent ? 'Active' : 'Open'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="mt-2 text-xs leading-relaxed text-slate-400">
                    Upload your <code className="font-mono text-slate-200">.glb</code> into{' '}
                    <code className="font-mono text-slate-200">public/models/</code> on GitHub and list it in{' '}
                    <code className="font-mono text-slate-200">public/models/manifest.json</code> to load it automatically here.
                  </p>
                )}
              </div>

              {/* Built-in demo restore */}
              <div className="border-t border-white/10 pt-4">
                <button
                  type="button"
                  onClick={onUseDemoDragon}
                  className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/4 text-xs font-medium text-slate-200 hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#f59e0b]" />
                  <span>Use Built-in Demo Dragon</span>
                </button>
              </div>

              {/* PWA Install App section */}
              {!isInstalled && (isInstallable || isIOS) && (
                <div className="border-t border-white/10 pt-4">
                  <h3 className="text-xs font-semibold text-slate-200">Install App</h3>
                  <p className="mt-1 text-xs text-slate-400">
                    Add Scale Yard to your home screen for full-screen mobile play.
                  </p>
                  {isInstallable ? (
                    <button
                      type="button"
                      onClick={() => void install()}
                      className="mt-3 flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-white text-xs font-semibold text-[#0e1319] hover:bg-slate-200 transition-colors cursor-pointer"
                    >
                      <Download className="h-4 w-4" />
                      <span>Install Scale Yard</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowIOSGuide((v) => !v)}
                      className="mt-3 flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/16 bg-white/8 text-xs font-semibold text-white hover:bg-white/14 transition-colors cursor-pointer"
                    >
                      <Download className="h-4 w-4" />
                      <span>Add to Home Screen (iOS)</span>
                    </button>
                  )}
                  {showIOSGuide && (
                    <p className="mt-2.5 rounded-lg border border-white/12 bg-[#0b0f14] p-3 text-xs leading-relaxed text-slate-300">
                      1. Tap the <strong className="text-white">Share</strong> button in Safari.
                      <br />
                      2. Scroll down and choose <strong className="text-white">Add to Home Screen</strong>.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* WORLD TAB */}
          {activeTab === 'world' && (
            <div className="space-y-4">
              <div>
                <div className="text-xs font-semibold text-slate-200 mb-2">Lighting</div>
                <div className="grid grid-cols-3 gap-1 rounded-xl bg-white/6 p-1">
                  {WORLD_PRESETS.map((wp) => (
                    <button
                      key={wp.id}
                      type="button"
                      onClick={() => onOptionsChange({ worldPreset: wp.id })}
                      className={`min-h-[38px] rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        options.worldPreset === wp.id
                          ? 'bg-[#f59e0b] text-[#0e1319]'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {wp.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-200 mb-2">Camera View</div>
                <div className="grid grid-cols-5 gap-1 rounded-xl bg-white/6 p-1">
                  {CAMERA_PRESETS.map((cp) => (
                    <button
                      key={cp.id}
                      type="button"
                      onClick={() => onCameraPreset(cp.id)}
                      className="min-h-[36px] rounded-lg text-xs font-medium text-slate-300 hover:bg-white/12 hover:text-white cursor-pointer"
                    >
                      {cp.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-slate-200">Model Facing</span>
                  {report && (
                    <span className="text-[11px] font-mono text-slate-400">
                      auto {report.autoFacingYawDeg}°
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-4 gap-1 rounded-xl bg-white/6 p-1">
                  {[0, 90, 180, 270].map((deg) => (
                    <button
                      key={deg}
                      type="button"
                      onClick={() => onOptionsChange({ modelFacingYawDeg: deg })}
                      className={`min-h-[36px] rounded-lg text-xs font-mono font-medium transition-colors cursor-pointer ${
                        options.modelFacingYawDeg === deg
                          ? 'bg-[#f59e0b] text-[#0e1319]'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {deg}°
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3 border-t border-white/10 pt-4">
                <label className="flex items-center gap-3 text-xs text-slate-300">
                  <span className="w-20">Scale</span>
                  <input
                    type="range"
                    min={0.25}
                    max={3}
                    step={0.05}
                    value={options.scaleMultiplier}
                    aria-label="Model scale multiplier"
                    onChange={(e) => onOptionsChange({ scaleMultiplier: Number(e.target.value) })}
                    className="sy-slider flex-1"
                  />
                  <span className="w-10 text-right font-mono tabular-nums text-[11px]">
                    {options.scaleMultiplier.toFixed(1)}×
                  </span>
                </label>

                <label className="flex items-center gap-3 text-xs text-slate-300">
                  <span className="w-20">Roam Speed</span>
                  <input
                    type="range"
                    min={0.5}
                    max={2.5}
                    step={0.1}
                    value={options.roamSpeedMultiplier}
                    aria-label="Roam speed multiplier"
                    onChange={(e) => onOptionsChange({ roamSpeedMultiplier: Number(e.target.value) })}
                    className="sy-slider flex-1"
                  />
                  <span className="w-10 text-right font-mono tabular-nums text-[11px]">
                    {options.roamSpeedMultiplier.toFixed(1)}×
                  </span>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2 border-t border-white/10 pt-4">
                <button
                  type="button"
                  onClick={() => onOptionsChange({ showGrid: !options.showGrid })}
                  aria-pressed={options.showGrid}
                  className={`min-h-[42px] rounded-xl border text-xs font-medium cursor-pointer ${
                    options.showGrid
                      ? 'border-white/25 bg-white/14 text-white'
                      : 'border-white/12 text-slate-400'
                  }`}
                >
                  Grid: {options.showGrid ? 'On' : 'Off'}
                </button>
                <button
                  type="button"
                  onClick={() => onOptionsChange({ showAxes: !options.showAxes })}
                  aria-pressed={options.showAxes}
                  className={`min-h-[42px] rounded-xl border text-xs font-medium cursor-pointer ${
                    options.showAxes
                      ? 'border-white/25 bg-white/14 text-white'
                      : 'border-white/12 text-slate-400'
                  }`}
                >
                  Axes (Dev): {options.showAxes ? 'On' : 'Off'}
                </button>
                <button
                  type="button"
                  onClick={onSnapToGround}
                  className="min-h-[42px] rounded-xl border border-white/12 text-xs font-medium text-slate-200 hover:bg-white/10 cursor-pointer"
                >
                  Snap to Ground
                </button>
                <button
                  type="button"
                  onClick={onResetPosition}
                  className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-white/12 text-xs font-medium text-slate-200 hover:bg-white/10 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset Origin</span>
                </button>
              </div>
            </div>
          )}

          {/* ANIMATE TAB */}
          {activeTab === 'animate' && (
            <div className="space-y-4">
              {report && report.clips.length > 0 ? (
                <>
                  {animState.duration < 0.05 && (
                    <p className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-100">
                      This clip was exported as a single static pose (0.00s) with no baked motion keyframes. Live procedural wing flapping is turned on automatically so your dragon moves in flight.
                    </p>
                  )}
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={onTogglePlay}
                      aria-label={animState.isPlaying ? 'Pause animation' : 'Play animation'}
                      className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#f59e0b] text-[#0e1319] hover:bg-[#fbbf24] shrink-0 cursor-pointer"
                    >
                      {animState.isPlaying ? (
                        <Pause className="h-4 w-4" />
                      ) : (
                        <Play className="h-4 w-4 translate-x-[1px]" />
                      )}
                    </button>
                    <div className="flex-1">
                      <input
                        type="range"
                        min={0}
                        max={Math.max(animState.duration, 0.01)}
                        step={0.01}
                        value={Math.min(animState.currentTime, animState.duration || 0.01)}
                        aria-label="Animation timeline"
                        onChange={(e) => onSeek(Number(e.target.value))}
                        className="sy-slider w-full"
                      />
                      <div className="mt-1 flex justify-between text-[11px] font-mono tabular-nums text-slate-400">
                        <span>{formatDuration(animState.currentTime)}</span>
                        <span>{formatDuration(animState.duration)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex items-center justify-between rounded-xl border border-white/12 bg-[#0b0f14] px-3 py-2 text-xs text-slate-300">
                      <span>Speed</span>
                      <select
                        aria-label="Playback speed"
                        value={animState.speed}
                        onChange={(e) => onSetSpeed(Number(e.target.value))}
                        className="bg-transparent font-mono text-xs text-white focus:outline-none cursor-pointer"
                      >
                        <option value={0.25}>0.25×</option>
                        <option value={0.5}>0.5×</option>
                        <option value={1}>1.0×</option>
                        <option value={1.5}>1.5×</option>
                        <option value={2}>2.0×</option>
                      </select>
                    </label>
                    <button
                      type="button"
                      onClick={onToggleLoop}
                      aria-pressed={animState.loop}
                      className={`rounded-xl border text-xs font-medium cursor-pointer ${
                        animState.loop
                          ? 'border-white/25 bg-white/14 text-white'
                          : 'border-white/12 text-slate-400'
                      }`}
                    >
                      Loop: {animState.loop ? 'On' : 'Off'}
                    </button>
                  </div>

                  <div>
                    <div className="text-xs font-semibold text-slate-200 mb-2">
                      Clips ({report.clips.length})
                    </div>
                    <div className="space-y-1.5">
                      {report.clips.map((clip) => (
                        <button
                          key={clip.index}
                          type="button"
                          onClick={() => onSelectClip(clip.index)}
                          className={`flex w-full min-h-[42px] items-center justify-between rounded-lg border px-3 text-left text-xs transition-colors cursor-pointer ${
                            animState.activeClipIndex === clip.index
                              ? 'border-[#f59e0b]/60 bg-[#f59e0b]/15 text-[#fbbf24] font-semibold'
                              : 'border-white/10 bg-[#0b0f14] text-slate-200 hover:bg-white/8'
                          }`}
                        >
                          <span className="truncate">{clip.name}</span>
                          <span className="font-mono tabular-nums text-[11px] text-slate-400 ml-2 shrink-0">
                            {formatDuration(clip.duration)}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <div className="rounded-xl border border-white/10 bg-[#0b0f14] p-4 text-xs text-slate-300 leading-relaxed">
                  No animation clips are embedded in this model. Open{' '}
                  <button
                    type="button"
                    onClick={() => onTabChange('rig')}
                    className="font-medium text-[#fbbf24] underline cursor-pointer"
                  >
                    Rig Lab
                  </button>{' '}
                  to inspect bones and test deformation directly.
                </div>
              )}
            </div>
          )}

          {/* RIG LAB (DEV TOOLS) TAB */}
          {activeTab === 'rig' && report && (
            <div className="space-y-4">
              {/* Rig report summary */}
              <div className="rounded-xl border border-white/10 bg-[#0b0f14] p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span
                    className={`text-xs font-semibold ${
                      report.verdict === 'rigged' ? 'text-[#fbbf24]' : 'text-slate-200'
                    }`}
                  >
                    {report.verdictLabel}
                  </span>
                  {report.fileSizeBytes !== null && (
                    <span className="font-mono tabular-nums text-[11px] text-slate-400">
                      {formatFileSize(report.fileSizeBytes)}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">{report.verdictDetail}</p>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 border-t border-white/8 pt-2 text-[11px] font-mono tabular-nums text-slate-400">
                  <span>
                    Bones <strong className="text-slate-100">{report.boneCount}</strong>
                  </span>
                  <span>
                    Skinned{' '}
                    <strong className="text-slate-100">
                      {report.skinnedMeshCount}/{report.meshCount}
                    </strong>
                  </span>
                  <span>
                    Tris <strong className="text-slate-100">{formatCompactNumber(report.triangleCount)}</strong>
                  </span>
                  <span>
                    Morphs <strong className="text-slate-100">{report.morphTargetCount}</strong>
                  </span>
                  <span className="col-span-2">
                    Size{' '}
                    <strong className="text-slate-100">
                      {report.dimensions.width}×{report.dimensions.height}×{report.dimensions.depth}m
                    </strong>
                  </span>
                </div>
              </div>

              {/* Visual Debug Overlays */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onOptionsChange({ showSkeleton: !options.showSkeleton })}
                  aria-pressed={options.showSkeleton}
                  className={`min-h-[42px] rounded-xl border text-xs font-medium cursor-pointer ${
                    options.showSkeleton
                      ? 'border-[#f59e0b] bg-[#f59e0b] text-[#0e1319]'
                      : 'border-white/12 text-slate-200'
                  }`}
                >
                  Skeleton
                </button>
                <button
                  type="button"
                  onClick={() => onOptionsChange({ showJoints: !options.showJoints })}
                  disabled={!options.showSkeleton}
                  aria-pressed={options.showJoints}
                  className={`min-h-[42px] rounded-xl border text-xs font-medium disabled:opacity-40 cursor-pointer ${
                    options.showJoints && options.showSkeleton
                      ? 'border-white/25 bg-white/14 text-white'
                      : 'border-white/12 text-slate-300'
                  }`}
                >
                  Joints
                </button>
                <button
                  type="button"
                  onClick={() => onOptionsChange({ xray: !options.xray })}
                  aria-pressed={options.xray}
                  className={`min-h-[42px] rounded-xl border text-xs font-medium cursor-pointer ${
                    options.xray
                      ? 'border-white/25 bg-white/14 text-white'
                      : 'border-white/12 text-slate-200'
                  }`}
                >
                  X-Ray
                </button>
                <button
                  type="button"
                  onClick={() => onOptionsChange({ wireframe: !options.wireframe })}
                  aria-pressed={options.wireframe}
                  className={`min-h-[42px] rounded-xl border text-xs font-medium cursor-pointer ${
                    options.wireframe
                      ? 'border-white/25 bg-white/14 text-white'
                      : 'border-white/12 text-slate-200'
                  }`}
                >
                  Wireframe
                </button>
              </div>

              {/* Bone Rotation Tester */}
              {bones.length > 0 && currentBone && (
                <div className="space-y-3 border-t border-white/10 pt-4">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => stepBone(-1)}
                      aria-label="Previous bone"
                      className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/12 text-slate-300 hover:bg-white/10 cursor-pointer"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <select
                      aria-label="Select bone to test"
                      value={selectedBoneIndex}
                      onChange={(e) => onSelectBone(Number(e.target.value))}
                      className="h-10 flex-1 min-w-0 rounded-lg border border-white/12 bg-[#0b0f14] px-2.5 text-xs text-slate-100 focus:border-[#f59e0b] focus:outline-none cursor-pointer"
                    >
                      {bones.map((b) => (
                        <option key={`${b.index}-${b.name}`} value={b.index}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => stepBone(1)}
                      aria-label="Next bone"
                      className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/12 text-slate-300 hover:bg-white/10 cursor-pointer"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>

                  {(['x', 'y', 'z'] as const).map((axis) => (
                    <label key={axis} className="flex items-center gap-3 text-xs">
                      <span className="w-4 font-mono font-semibold uppercase text-slate-400">
                        {axis}
                      </span>
                      <input
                        type="range"
                        min={-120}
                        max={120}
                        step={1}
                        value={boneRotation[axis]}
                        aria-label={`Rotate ${currentBone.name} on ${axis.toUpperCase()} axis`}
                        onChange={(e) =>
                          onBoneRotationChange({
                            ...boneRotation,
                            [axis]: Number(e.target.value),
                          })
                        }
                        className="sy-slider flex-1"
                      />
                      <span className="w-10 text-right font-mono tabular-nums text-[11px] text-slate-300">
                        {boneRotation[axis]}°
                      </span>
                    </label>
                  ))}

                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={onToggleFlex}
                      aria-pressed={flexActive}
                      className={`flex min-h-[40px] items-center justify-center gap-1 rounded-lg text-xs font-medium cursor-pointer ${
                        flexActive
                          ? 'bg-[#f59e0b] text-[#0e1319]'
                          : 'border border-white/14 text-slate-100 hover:bg-white/10'
                      }`}
                    >
                      <Activity className="h-3.5 w-3.5" />
                      <span>{flexActive ? 'Stop' : 'Flex'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={onResetBone}
                      className="min-h-[40px] rounded-lg border border-white/12 text-xs text-slate-300 hover:bg-white/10 cursor-pointer"
                    >
                      Reset Bone
                    </button>
                    <button
                      type="button"
                      onClick={onResetAllBones}
                      className="min-h-[40px] rounded-lg border border-white/12 text-xs text-slate-300 hover:bg-white/10 cursor-pointer"
                    >
                      Reset Pose
                    </button>
                  </div>

                  {/* Quick searchable bone list */}
                  <div className="pt-2">
                    <div className="relative mb-2">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={boneSearch}
                        onChange={(e) => setBoneSearch(e.target.value)}
                        placeholder="Search bones…"
                        aria-label="Search bones"
                        className="w-full rounded-lg border border-white/12 bg-[#0b0f14] py-2 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#f59e0b] focus:outline-none"
                      />
                    </div>
                    <div className="sy-scroll max-h-44 overflow-y-auto space-y-0.5 rounded-lg border border-white/10 bg-[#0b0f14] p-1">
                      {filteredBones.map((b) => {
                        const active = b.index === selectedBoneIndex;
                        return (
                          <button
                            key={`${b.index}-${b.name}`}
                            type="button"
                            onClick={() => onSelectBone(b.index)}
                            className={`flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-xs cursor-pointer ${
                              active
                                ? 'bg-[#f59e0b] text-[#0e1319] font-semibold'
                                : 'text-slate-300 hover:bg-white/8'
                            }`}
                            style={{ paddingLeft: `${10 + Math.min(b.depth, 6) * 10}px` }}
                          >
                            <span className="truncate">{b.name}</span>
                            <span
                              className={`text-[10px] shrink-0 ${
                                active
                                  ? 'text-[#0e1319]/70'
                                  : b.isUsedBySkin
                                    ? 'text-slate-500'
                                    : 'text-amber-300/80'
                              }`}
                            >
                              {b.isUsedBySkin ? 'skin' : 'free'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
