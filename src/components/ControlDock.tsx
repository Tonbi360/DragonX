import { useMemo, useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  List,
  Pause,
  Play,
  RotateCcw,
  Search,
} from 'lucide-react';
import { formatCompactNumber, formatDuration, formatFileSize } from '../scene/rigMath';
import type {
  AnimationState,
  BoneRotationDeg,
  CameraPreset,
  DockTab,
  RigReport,
  ViewOptions,
  WorldPreset,
} from '../scene/rigTypes';

interface ControlDockProps {
  report: RigReport | null;
  activeTab: DockTab;
  collapsed: boolean;
  options: ViewOptions;
  animState: AnimationState;
  selectedBoneIndex: number;
  boneRotation: BoneRotationDeg;
  flexActive: boolean;
  onTabChange: (tab: DockTab) => void;
  onToggleCollapse: () => void;
  onOptionsChange: (partial: Partial<ViewOptions>) => void;
  onCameraPreset: (preset: CameraPreset) => void;
  onSnapToGround: () => void;
  onResetPosition: () => void;
  onUseDemoDragon: () => void;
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

const TABS: Array<{ id: DockTab; label: string }> = [
  { id: 'model', label: 'Model' },
  { id: 'rig', label: 'Rig' },
  { id: 'animate', label: 'Animate' },
  { id: 'world', label: 'World' },
];

const CAMERA_PRESETS: Array<{ id: CameraPreset; label: string }> = [
  { id: 'three-quarter', label: '3/4' },
  { id: 'front', label: 'Front' },
  { id: 'side', label: 'Side' },
  { id: 'rear', label: 'Rear' },
  { id: 'top', label: 'Top' },
];

const WORLD_PRESETS: Array<{ id: WorldPreset; label: string }> = [
  { id: 'daylight', label: 'Daylight' },
  { id: 'dusk', label: 'Dusk' },
  { id: 'studio', label: 'Studio' },
];

export function ControlDock({
  report,
  activeTab,
  collapsed,
  options,
  animState,
  selectedBoneIndex,
  boneRotation,
  flexActive,
  onTabChange,
  onToggleCollapse,
  onOptionsChange,
  onCameraPreset,
  onSnapToGround,
  onResetPosition,
  onUseDemoDragon,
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
}: ControlDockProps) {
  const [boneListOpen, setBoneListOpen] = useState(false);
  const [boneSearch, setBoneSearch] = useState('');

  const bones = report?.bones ?? [];
  const filteredBones = useMemo(() => {
    const q = boneSearch.trim().toLowerCase();
    if (!q) return bones;
    return bones.filter((b) => b.name.toLowerCase().includes(q));
  }, [bones, boneSearch]);

  const currentBone = bones.find((b) => b.index === selectedBoneIndex) ?? null;

  const stepBone = (delta: number) => {
    if (bones.length === 0) return;
    const next = (selectedBoneIndex + delta + bones.length) % bones.length;
    onSelectBone(next);
  };

  return (
    <div className="fixed bottom-4 left-1/2 z-20 -translate-x-1/2 w-[min(920px,calc(100vw-24px))] flex flex-col items-center">
      {/* Searchable Bone Hierarchy Drawer (only when opened inside Rig tab) */}
      {!collapsed && activeTab === 'rig' && boneListOpen && bones.length > 0 && (
        <div
          className="mb-2 w-full max-w-md self-start rounded-xl border border-white/14 p-3 text-slate-100 shadow-2xl"
          style={{ backgroundColor: 'rgba(14, 19, 25, 0.94)' }}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={boneSearch}
                onChange={(e) => setBoneSearch(e.target.value)}
                placeholder="Search bones…"
                aria-label="Search bones"
                className="w-full rounded-md border border-white/12 bg-[#0b0f14] py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#f59e0b] focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => setBoneListOpen(false)}
              className="rounded-md px-2.5 py-1.5 text-xs text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              Done
            </button>
          </div>
          <div className="sy-scroll max-h-48 overflow-y-auto space-y-0.5 pr-1">
            {filteredBones.map((b) => {
              const active = b.index === selectedBoneIndex;
              return (
                <button
                  key={`${b.index}-${b.name}`}
                  type="button"
                  onClick={() => onSelectBone(b.index)}
                  className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#f59e0b] text-[#0e1319] font-semibold'
                      : 'text-slate-200 hover:bg-white/8'
                  }`}
                  style={{ paddingLeft: `${8 + Math.min(b.depth, 7) * 10}px` }}
                >
                  <span className="truncate">{b.name}</span>
                  <span
                    className={`text-[10px] shrink-0 ${
                      active
                        ? 'text-[#0e1319]/75'
                        : b.isUsedBySkin
                          ? 'text-slate-400'
                          : 'text-amber-300/80'
                    }`}
                  >
                    {b.isUsedBySkin ? 'skinned' : 'unweighted'}
                  </span>
                </button>
              );
            })}
            {filteredBones.length === 0 && (
              <p className="py-3 text-center text-xs text-slate-500">
                No matching bones found
              </p>
            )}
          </div>
        </div>
      )}

      {/* Collapse / Expand Handle */}
      <button
        type="button"
        onClick={onToggleCollapse}
        aria-expanded={!collapsed}
        className="mb-1.5 flex items-center gap-1.5 rounded-md border border-white/12 px-3 py-1 text-[11px] font-medium text-slate-200 hover:bg-[#1a222d] transition-colors cursor-pointer"
        style={{ backgroundColor: 'rgba(14, 19, 25, 0.88)' }}
      >
        {collapsed ? (
          <>
            <ChevronUp className="h-3 w-3 text-[#f59e0b]" />
            <span>Show Controls</span>
          </>
        ) : (
          <>
            <ChevronDown className="h-3 w-3 text-slate-400" />
            <span>Hide Controls</span>
          </>
        )}
      </button>

      {/* Main Dock Panel */}
      {!collapsed && (
        <section
          aria-label="Scene and rig controls"
          className="w-full rounded-xl border border-white/12 text-slate-100 shadow-2xl overflow-hidden"
          style={{ backgroundColor: 'rgba(14, 19, 25, 0.91)' }}
        >
          {/* Tab Bar */}
          <div className="flex items-center justify-between gap-2 border-b border-white/10 px-3 py-1.5">
            <div className="flex items-center gap-1" role="tablist" aria-label="Control sections">
              {TABS.map((t) => {
                const isActive = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => onTabChange(t.id)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-white/12 text-white'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            {report && (
              <div className="hidden md:flex items-center gap-2 text-[11px] text-slate-400 font-mono tabular-nums whitespace-nowrap">
                <span>
                  {formatCompactNumber(report.triangleCount)} tris
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {report.animationCount} {report.animationCount === 1 ? 'clip' : 'clips'}
                </span>
                {report.fileSizeBytes !== null && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{formatFileSize(report.fileSizeBytes)}</span>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Tab Body */}
          <div className="px-4 py-3">
            {/* MODEL TAB */}
            {activeTab === 'model' && report && (
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                  <div className="min-w-0">
                    <span
                      className={`text-xs font-semibold ${
                        report.verdict === 'rigged'
                          ? 'text-[#fbbf24]'
                          : report.verdict === 'bones-only'
                            ? 'text-orange-400'
                            : 'text-slate-200'
                      }`}
                    >
                      {report.verdictLabel}
                    </span>
                    <span className="mx-2 text-white/20" aria-hidden="true">·</span>
                    <span className="text-xs text-slate-300">{report.verdictDetail}</span>
                  </div>
                  {report.source === 'upload' && (
                    <button
                      type="button"
                      onClick={onUseDemoDragon}
                      className="text-xs font-medium text-[#fbbf24] hover:underline whitespace-nowrap cursor-pointer"
                    >
                      Restore Demo Dragon
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/8 pt-2.5">
                  {/* Compact unboxed metrics */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono tabular-nums text-slate-400">
                    <span>
                      Bones <strong className="text-slate-100">{report.boneCount}</strong>
                    </span>
                    <span>
                      Skinned <strong className="text-slate-100">{report.skinnedMeshCount}/{report.meshCount}</strong>
                    </span>
                    <span>
                      Morphs <strong className="text-slate-100">{report.morphTargetCount}</strong>
                    </span>
                    <span>
                      Size{' '}
                      <strong className="text-slate-100">
                        {report.dimensions.width}×{report.dimensions.height}×{report.dimensions.depth}m
                      </strong>
                    </span>
                  </div>

                  {/* Camera preset selector + Ground */}
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-0.5 rounded-md bg-white/6 p-0.5">
                      {CAMERA_PRESETS.map((cp) => (
                        <button
                          key={cp.id}
                          type="button"
                          onClick={() => onCameraPreset(cp.id)}
                          className="rounded px-2 py-1 text-[11px] text-slate-300 hover:bg-white/12 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
                        >
                          {cp.label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={onSnapToGround}
                      className="rounded-md border border-white/12 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/10 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Ground
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* RIG TAB */}
            {activeTab === 'rig' && (
              <div className="flex flex-col gap-3">
                {/* Top row: visual overlay toggles + bone switcher */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onOptionsChange({ showSkeleton: !options.showSkeleton })}
                      aria-pressed={options.showSkeleton}
                      className={`rounded-md px-2.5 py-1.5 text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                        options.showSkeleton
                          ? 'bg-[#f59e0b] text-[#0e1319] border-[#f59e0b]'
                          : 'border-white/12 text-slate-200 hover:bg-white/8'
                      }`}
                    >
                      Skeleton
                    </button>
                    <button
                      type="button"
                      onClick={() => onOptionsChange({ xray: !options.xray })}
                      aria-pressed={options.xray}
                      className={`rounded-md px-2.5 py-1.5 text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                        options.xray
                          ? 'bg-white/18 text-white border-white/30'
                          : 'border-white/12 text-slate-200 hover:bg-white/8'
                      }`}
                    >
                      X-Ray
                    </button>
                    <button
                      type="button"
                      onClick={() => onOptionsChange({ wireframe: !options.wireframe })}
                      aria-pressed={options.wireframe}
                      className={`rounded-md px-2.5 py-1.5 text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                        options.wireframe
                          ? 'bg-white/18 text-white border-white/30'
                          : 'border-white/12 text-slate-200 hover:bg-white/8'
                      }`}
                    >
                      Wireframe
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onOptionsChange({ showJoints: !options.showJoints })
                      }
                      disabled={!options.showSkeleton}
                      aria-pressed={options.showJoints}
                      className={`rounded-md px-2.5 py-1.5 text-xs font-medium border transition-colors whitespace-nowrap disabled:opacity-40 cursor-pointer ${
                        options.showJoints && options.showSkeleton
                          ? 'bg-white/16 text-white border-white/25'
                          : 'border-white/12 text-slate-300 hover:bg-white/8'
                      }`}
                    >
                      Joints
                    </button>
                  </div>

                  {bones.length > 0 && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setBoneListOpen((v) => !v)}
                        className={`flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          boneListOpen
                            ? 'border-[#f59e0b]/60 bg-[#f59e0b]/15 text-[#fbbf24]'
                            : 'border-white/12 text-slate-200 hover:bg-white/8'
                        }`}
                      >
                        <List className="h-3.5 w-3.5" />
                        <span>Bones ({bones.length})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => stepBone(-1)}
                        aria-label="Previous bone"
                        className="rounded-md border border-white/12 p-1.5 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                      </button>
                      <select
                        aria-label="Select bone to test"
                        value={selectedBoneIndex}
                        onChange={(e) => onSelectBone(Number(e.target.value))}
                        className="max-w-[170px] rounded-md border border-white/12 bg-[#0b0f14] px-2 py-1.5 text-xs text-slate-100 focus:border-[#f59e0b] focus:outline-none cursor-pointer"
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
                        className="rounded-md border border-white/12 p-1.5 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
                      >
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Bottom row: Bone Rotation Sliders + Flex Test */}
                {bones.length > 0 && currentBone ? (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-white/8 pt-2.5">
                    {(['x', 'y', 'z'] as const).map((axis) => (
                      <label
                        key={axis}
                        className="flex flex-1 min-w-[130px] items-center gap-2 text-xs"
                      >
                        <span className="w-3 font-mono font-semibold uppercase text-slate-400">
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
                        <span className="w-9 text-right font-mono tabular-nums text-[11px] text-slate-300">
                          {boneRotation[axis]}°
                        </span>
                      </label>
                    ))}

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={onToggleFlex}
                        aria-pressed={flexActive}
                        className={`flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          flexActive
                            ? 'bg-[#f59e0b] text-[#0e1319]'
                            : 'border border-white/14 text-slate-100 hover:bg-white/10'
                        }`}
                      >
                        <Activity className="h-3.5 w-3.5" />
                        <span>{flexActive ? 'Stop Flex' : 'Test Flex'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={onResetBone}
                        className="rounded-md border border-white/12 px-2 py-1.5 text-xs text-slate-300 hover:bg-white/10 hover:text-white whitespace-nowrap cursor-pointer"
                      >
                        Reset Bone
                      </button>
                      <button
                        type="button"
                        onClick={onResetAllBones}
                        className="rounded-md border border-white/12 px-2 py-1.5 text-xs text-slate-300 hover:bg-white/10 hover:text-white whitespace-nowrap cursor-pointer"
                      >
                        Reset Pose
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="border-t border-white/8 pt-2.5 text-xs text-slate-400">
                    No skeleton bones were found in this model. Toggle Wireframe or X-Ray above to inspect the geometry.
                  </p>
                )}
              </div>
            )}

            {/* ANIMATE TAB */}
            {activeTab === 'animate' && (
              <div>
                {report && report.clips.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={onTogglePlay}
                      aria-label={animState.isPlaying ? 'Pause animation' : 'Play animation'}
                      className="flex h-8 w-8 items-center justify-center rounded-md bg-[#f59e0b] text-[#0e1319] hover:bg-[#fbbf24] transition-colors shrink-0 cursor-pointer"
                    >
                      {animState.isPlaying ? (
                        <Pause className="h-3.5 w-3.5" />
                      ) : (
                        <Play className="h-3.5 w-3.5 translate-x-[1px]" />
                      )}
                    </button>

                    <div className="flex items-center gap-1 overflow-x-auto max-w-[300px]">
                      {report.clips.map((clip) => (
                        <button
                          key={clip.index}
                          type="button"
                          onClick={() => onSelectClip(clip.index)}
                          className={`rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                            animState.activeClipIndex === clip.index
                              ? 'bg-white/16 text-white'
                              : 'text-slate-400 hover:bg-white/8 hover:text-slate-100'
                          }`}
                        >
                          {clip.name}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-1 min-w-[160px] items-center gap-2">
                      <span className="font-mono tabular-nums text-[11px] text-slate-400 w-10">
                        {formatDuration(animState.currentTime)}
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={Math.max(animState.duration, 0.01)}
                        step={0.01}
                        value={Math.min(animState.currentTime, animState.duration || 0.01)}
                        aria-label="Animation timeline"
                        onChange={(e) => onSeek(Number(e.target.value))}
                        className="sy-slider flex-1"
                      />
                      <span className="font-mono tabular-nums text-[11px] text-slate-400 w-10 text-right">
                        {formatDuration(animState.duration)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <label className="flex items-center gap-1.5 text-[11px] text-slate-300">
                        <span>Speed</span>
                        <select
                          aria-label="Playback speed"
                          value={animState.speed}
                          onChange={(e) => onSetSpeed(Number(e.target.value))}
                          className="rounded-md border border-white/12 bg-[#0b0f14] px-1.5 py-1 font-mono text-[11px] text-slate-100 focus:border-[#f59e0b] focus:outline-none cursor-pointer"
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
                        className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                          animState.loop
                            ? 'border-white/25 bg-white/14 text-white'
                            : 'border-white/12 text-slate-400 hover:text-white'
                        }`}
                      >
                        Loop
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                    <span>
                      This model has no embedded animation clips. You can still test its rig using manual bone sliders in the Rig tab.
                    </span>
                    <button
                      type="button"
                      onClick={() => onTabChange('rig')}
                      className="font-medium text-[#fbbf24] hover:underline whitespace-nowrap cursor-pointer"
                    >
                      Open Rig Tab
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* WORLD TAB */}
            {activeTab === 'world' && (
              <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
                <div className="flex items-center gap-1 rounded-md bg-white/6 p-0.5" role="group" aria-label="Lighting preset">
                  {WORLD_PRESETS.map((wp) => (
                    <button
                      key={wp.id}
                      type="button"
                      onClick={() => onOptionsChange({ worldPreset: wp.id })}
                      className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        options.worldPreset === wp.id
                          ? 'bg-[#f59e0b] text-[#0e1319]'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {wp.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onOptionsChange({ showGrid: !options.showGrid })}
                    aria-pressed={options.showGrid}
                    className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      options.showGrid
                        ? 'border-white/25 bg-white/14 text-white'
                        : 'border-white/12 text-slate-400 hover:text-white'
                    }`}
                  >
                    Grid
                  </button>
                  <button
                    type="button"
                    onClick={() => onOptionsChange({ showAxes: !options.showAxes })}
                    aria-pressed={options.showAxes}
                    className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      options.showAxes
                        ? 'border-white/25 bg-white/14 text-white'
                        : 'border-white/12 text-slate-400 hover:text-white'
                    }`}
                  >
                    Axes
                  </button>
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-300 min-w-[155px]">
                  <span className="whitespace-nowrap">Scale</span>
                  <input
                    type="range"
                    min={0.25}
                    max={3}
                    step={0.05}
                    value={options.scaleMultiplier}
                    aria-label="Model scale multiplier"
                    onChange={(e) =>
                      onOptionsChange({ scaleMultiplier: Number(e.target.value) })
                    }
                    className="sy-slider flex-1"
                  />
                  <span className="w-9 text-right font-mono tabular-nums text-[11px]">
                    {options.scaleMultiplier.toFixed(1)}×
                  </span>
                </label>

                <label className="flex items-center gap-2 text-xs text-slate-300 min-w-[155px]">
                  <span className="whitespace-nowrap">Roam Spd</span>
                  <input
                    type="range"
                    min={0.5}
                    max={2.5}
                    step={0.1}
                    value={options.roamSpeedMultiplier}
                    aria-label="Roam speed multiplier"
                    onChange={(e) =>
                      onOptionsChange({ roamSpeedMultiplier: Number(e.target.value) })
                    }
                    className="sy-slider flex-1"
                  />
                  <span className="w-9 text-right font-mono tabular-nums text-[11px]">
                    {options.roamSpeedMultiplier.toFixed(1)}×
                  </span>
                </label>

                <button
                  type="button"
                  onClick={onResetPosition}
                  className="flex items-center gap-1 rounded-md border border-white/12 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-white/10 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Origin</span>
                </button>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
