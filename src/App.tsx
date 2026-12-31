import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { WifiOff, X } from 'lucide-react';
import { DriveModal } from './components/DriveModal';
import { DropOverlay } from './components/DropOverlay';
import { InspectQuickBar } from './components/InspectQuickBar';
import { RoamHud } from './components/RoamHud';
import { SettingsDrawer, type SettingsTab } from './components/SettingsDrawer';
import { TopBar } from './components/TopBar';
import { useOnlineStatus } from './hooks/usePWAInstall';
import { DragonEngine } from './scene/dragonEngine';
import { fetchRepoModelBuffer, fetchRepoModelsManifest } from './scene/repoModels';
import { validateModelFile } from './scene/rigMath';
import type {
  AnimationState,
  AppMode,
  BoneRotationDeg,
  CameraPreset,
  RigReport,
  RoamTelemetry,
  ViewOptions,
  VirtualRoamInput,
} from './scene/rigTypes';
import { clearAccessToken, googleSignIn, initAuth, logout } from './services/googleAuth';

const INITIAL_OPTIONS: ViewOptions = {
  showSkeleton: false,
  showJoints: true,
  wireframe: false,
  xray: false,
  showGrid: true,
  showAxes: false,
  worldPreset: 'daylight',
  scaleMultiplier: 1,
  roamSpeedMultiplier: 1,
  modelFacingYawDeg: 0,
};

const INITIAL_ANIM: AnimationState = {
  activeClipIndex: -1,
  isPlaying: false,
  speed: 1,
  loop: true,
  currentTime: 0,
  duration: 0,
};

const INITIAL_TELEMETRY: RoamTelemetry = {
  x: 0,
  y: 0,
  z: 0,
  speed: 0,
  altitude: 0,
  distanceFromOrigin: 0,
  headingDeg: 0,
  isAirborne: false,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<DragonEngine | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);
  const isOnline = useOnlineStatus();

  const [report, setReport] = useState<RigReport | null>(null);
  const [mode, setMode] = useState<AppMode>('inspect');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('models');
  const [options, setOptions] = useState<ViewOptions>(INITIAL_OPTIONS);
  const [animState, setAnimState] = useState<AnimationState>(INITIAL_ANIM);
  const [telemetry, setTelemetry] = useState<RoamTelemetry>(INITIAL_TELEMETRY);
  const [contextLost, setContextLost] = useState(false);

  // Repo models state (from ./models/manifest.json)
  const [repoModels, setRepoModels] = useState<string[]>([]);
  const [loadingRepoModel, setLoadingRepoModel] = useState<string | null>(null);

  // Bone inspector state
  const [selectedBoneIndex, setSelectedBoneIndex] = useState(0);
  const [boneRotations, setBoneRotations] = useState<Record<number, BoneRotationDeg>>({});
  const [flexActive, setFlexActive] = useState(false);

  // Drag-and-drop & notice state
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'error' | 'info' | 'warn'; text: string } | null>(null);

  // Google Drive Auth state (in-memory token only)
  const [driveOpen, setDriveOpen] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // Initialize Firebase auth listener
  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, token) => {
        setUser(signedInUser);
        setAccessToken(token);
      },
      () => {
        setUser(null);
        setAccessToken(null);
      }
    );
    return unsubscribe;
  }, []);

  const loadBufferIntoEngine = useCallback(
    async (
      buffer: ArrayBuffer,
      fileName: string,
      fileSizeBytes: number,
      warning: string | null
    ) => {
      if (!engineRef.current) return;
      try {
        const nextReport = await engineRef.current.loadFromArrayBuffer(
          buffer,
          fileName,
          fileSizeBytes,
          warning
        );
        setNotice({
          kind: warning ? 'warn' : 'info',
          text: `${nextReport.modelName}: ${nextReport.verdictLabel} (${nextReport.boneCount} bones, ${nextReport.animationCount} clips).`,
        });
      } catch (err) {
        setNotice({
          kind: 'error',
          text: err instanceof Error ? err.message : 'Failed to parse this 3D file.',
        });
        throw err;
      }
    },
    []
  );

  // Initialize Three.js DragonEngine once in isolated container and check ./models/manifest.json
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    let cancelled = false;

    const engine = new DragonEngine(el, {
      onReportChange: (nextReport) => {
        setReport(nextReport);
        setOptions((prev) => ({
          ...prev,
          modelFacingYawDeg: nextReport.autoFacingYawDeg,
        }));
        setBoneRotations({});
        setFlexActive(false);
        const preferred = nextReport.bones.findIndex((b) => /head|neck|wing/i.test(b.name));
        setSelectedBoneIndex(preferred >= 0 ? preferred : 0);
        if (nextReport.warning) {
          setNotice({ kind: 'warn', text: nextReport.warning });
        }
      },
      onAnimStateChange: (nextAnim) => setAnimState(nextAnim),
      onRoamTelemetry: (nextTelem) => setTelemetry(nextTelem),
      onContextLost: (lost) => setContextLost(lost),
    });

    engineRef.current = engine;

    // Load optional GitHub repo models manifest (always 200, empty array by default)
    void (async () => {
      const manifest = await fetchRepoModelsManifest();
      if (cancelled) return;
      setRepoModels(manifest.models);

      if (manifest.default) {
        setLoadingRepoModel(manifest.default);
        try {
          const buffer = await fetchRepoModelBuffer(manifest.default);
          if (cancelled || !engineRef.current) return;
          const validation = validateModelFile(manifest.default, buffer.byteLength);
          if (!validation.ok) {
            setNotice({
              kind: 'warn',
              text: `Repo model "${manifest.default}" skipped: ${validation.error}`,
            });
            return;
          }
          await loadBufferIntoEngine(
            buffer,
            manifest.default,
            buffer.byteLength,
            validation.warning
          );
        } catch (err) {
          if (!cancelled) {
            setNotice({
              kind: 'warn',
              text:
                err instanceof Error
                  ? `Could not auto-load ${manifest.default}. Showing Demo Dragon.`
                  : 'Could not auto-load repo model. Showing Demo Dragon.',
            });
          }
        } finally {
          if (!cancelled) setLoadingRepoModel(null);
        }
      }
    })();

    return () => {
      cancelled = true;
      engine.dispose();
      engineRef.current = null;
    };
  }, [loadBufferIntoEngine]);

  // Keyboard shortcuts: Esc closes modal/drawer or exits Roam
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'Escape') {
        if (driveOpen) {
          setDriveOpen(false);
        } else if (settingsOpen) {
          setSettingsOpen(false);
        } else if (mode === 'roam') {
          engineRef.current?.setMode('inspect');
          setMode('inspect');
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, driveOpen, settingsOpen]);

  // Update body data attribute for clear state inspection
  useEffect(() => {
    document.body.dataset.mode = mode;
    document.body.dataset.verdict = report?.verdict ?? 'loading';
    document.body.dataset.model = report?.modelName ?? '';
  }, [mode, report]);

  // Auto-dismiss transient info notices so they never cover the viewport or telemetry
  useEffect(() => {
    if (!notice || notice.kind !== 'info') return;
    const timer = window.setTimeout(() => setNotice(null), 3200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const handleLoadRepoModel = useCallback(
    async (fileName: string) => {
      if (!engineRef.current) return;
      setLoadingRepoModel(fileName);
      try {
        const buffer = await fetchRepoModelBuffer(fileName);
        const validation = validateModelFile(fileName, buffer.byteLength);
        if (!validation.ok) {
          setNotice({ kind: 'error', text: validation.error ?? 'Invalid repo model file.' });
          return;
        }
        await loadBufferIntoEngine(buffer, fileName, buffer.byteLength, validation.warning);
        setSettingsOpen(false);
      } catch (err) {
        setNotice({
          kind: 'error',
          text: err instanceof Error ? err.message : `Failed to load ${fileName}.`,
        });
      } finally {
        setLoadingRepoModel(null);
      }
    },
    [loadBufferIntoEngine]
  );

  const handleLocalFile = useCallback(
    async (file: File) => {
      const validation = validateModelFile(file.name, file.size);
      if (!validation.ok) {
        setNotice({ kind: 'error', text: validation.error ?? 'Invalid file.' });
        return;
      }
      try {
        const buffer = await file.arrayBuffer();
        await loadBufferIntoEngine(buffer, file.name, file.size, validation.warning);
      } catch {
        // Error banner already set by loadBufferIntoEngine
      }
    },
    [loadBufferIntoEngine]
  );

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void handleLocalFile(file);
  };

  // Drag-and-drop handlers across full window
  const handleDragEnter = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDraggingFile(true);
  };

  const handleDragOver = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDraggingFile(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleLocalFile(file);
  };

  // Mode, options, rig, and animation handlers
  const handleModeChange = (nextMode: AppMode) => {
    setMode(nextMode);
    engineRef.current?.setMode(nextMode);
  };

  const handleOptionsChange = (partial: Partial<ViewOptions>) => {
    setOptions((prev) => {
      const next = { ...prev, ...partial };
      engineRef.current?.setOptions(partial);
      return next;
    });
  };

  const handleCameraPreset = (preset: CameraPreset) => {
    engineRef.current?.setCameraPreset(preset);
  };

  const handleSelectBone = (index: number) => {
    setSelectedBoneIndex(index);
    engineRef.current?.selectBone(index);
  };

  const handleBoneRotationChange = (rot: BoneRotationDeg) => {
    setBoneRotations((prev) => ({ ...prev, [selectedBoneIndex]: rot }));
    engineRef.current?.setBoneRotationOffset(selectedBoneIndex, rot);
  };

  const handleToggleFlex = () => {
    setFlexActive((prev) => {
      const next = !prev;
      engineRef.current?.setFlexActive(next);
      return next;
    });
  };

  const handleResetBone = () => {
    setFlexActive(false);
    setBoneRotations((prev) => {
      const copy = { ...prev };
      delete copy[selectedBoneIndex];
      return copy;
    });
    engineRef.current?.setFlexActive(false);
    engineRef.current?.resetSelectedBonePose();
  };

  const handleResetAllBones = () => {
    setFlexActive(false);
    setBoneRotations({});
    engineRef.current?.resetAllBonesPose();
  };

  const handleVirtualInputChange = useCallback((input: VirtualRoamInput) => {
    engineRef.current?.setVirtualInput(input);
  }, []);

  const openSettings = (tab?: SettingsTab) => {
    if (tab) setSettingsTab(tab);
    setSettingsOpen(true);
  };

  // Google Drive Auth handlers
  const handleGoogleSignIn = async () => {
    setIsSigningIn(true);
    setAuthNotice(null);
    try {
      const res = await googleSignIn();
      setUser(res.user);
      setAccessToken(res.accessToken);
    } catch {
      setAuthNotice('Sign-in was cancelled or blocked. Allow pop-ups and try again.');
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleGoogleSignOut = async () => {
    await logout();
    setUser(null);
    setAccessToken(null);
  };

  const handleSessionExpired = () => {
    clearAccessToken();
    setAccessToken(null);
    setAuthNotice('Your session expired. Sign in again to continue browsing Google Drive.');
  };

  const currentBoneRotation = boneRotations[selectedBoneIndex] ?? { x: 0, y: 0, z: 0 };

  return (
    <div
      className="relative h-full w-full overflow-hidden bg-[#0e1319]"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Hidden local file input for .glb / .gltf */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".glb,.gltf"
        className="hidden"
        onChange={handleFileInputChange}
      />

      {/* Dedicated isolated WebGL canvas mount */}
      <div
        ref={mountRef}
        data-testid="viewport-canvas"
        className="absolute inset-0 h-full w-full"
      />

      {/* WebGL context lost fallback */}
      {contextLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0e1319] p-6 text-center">
          <div className="max-w-sm rounded-xl border border-white/12 bg-[#141a22] p-6">
            <h2 className="text-base font-semibold text-white">Graphics context paused</h2>
            <p className="mt-2 text-xs text-slate-400">
              WebGL temporarily lost its rendering context. Reload the page to restore the 3D viewport.
            </p>
          </div>
        </div>
      )}

      {/* Clean, non-overlapping TopBar */}
      <TopBar
        report={report}
        mode={mode}
        worldPreset={options.worldPreset}
        onModeChange={handleModeChange}
        onOpenSettings={() => openSettings('models')}
      />

      {/* Static offline banner when network is unavailable */}
      {!isOnline && (
        <div
          className="fixed left-1/2 z-30 -translate-x-1/2 max-w-[min(420px,92vw)]"
          style={{ top: 'max(68px, calc(env(safe-area-inset-top) + 56px))' }}
        >
          <div
            role="status"
            className="flex items-center gap-2 rounded-lg border border-amber-400/35 bg-[#261d0f] px-3 py-1.5 text-xs text-amber-100 shadow-lg"
          >
            <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-300" />
            <span>Offline mode — cached models and local GLB files still work.</span>
          </div>
        </div>
      )}

      {/* Subtle inline notice banner (errors, warnings, transient load feedback) */}
      {notice && (
        <div
          className={`fixed left-1/2 z-30 -translate-x-1/2 max-w-[min(540px,92vw)] ${
            mode === 'roam'
              ? !isOnline
                ? 'top-[158px] lg:top-[110px]'
                : 'top-[118px] lg:top-[68px]'
              : !isOnline
                ? 'top-[110px]'
                : 'top-[68px]'
          }`}
        >
          <div
            role="status"
            className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-2 text-xs shadow-lg ${
              notice.kind === 'error'
                ? 'border-red-400/40 bg-[#2a1215] text-red-100'
                : notice.kind === 'warn'
                  ? 'border-amber-400/40 bg-[#261d0f] text-amber-100'
                  : 'border-white/14 bg-[#11161d] text-slate-100'
            }`}
          >
            <span className="leading-snug">{notice.text}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss notice"
              className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Bottom Controls: Minimal Inspect QuickBar OR Touch-Friendly Roam HUD */}
      {mode === 'inspect' ? (
        <InspectQuickBar
          hasClips={Boolean(report && report.clips.length > 0)}
          animState={animState}
          onTogglePlay={() => engineRef.current?.setAnimationPlaying(!animState.isPlaying)}
          onCameraPreset={handleCameraPreset}
          onOpenSettings={() => openSettings('rig')}
        />
      ) : (
        <RoamHud
          telemetry={telemetry}
          onVirtualInputChange={handleVirtualInputChange}
          onResetOrigin={() => engineRef.current?.resetPosition()}
          onExitRoam={() => handleModeChange('inspect')}
        />
      )}

      {/* Settings & Rig Lab Drawer (bottom sheet on mobile, right panel on desktop) */}
      <SettingsDrawer
        open={settingsOpen}
        activeTab={settingsTab}
        report={report}
        repoModels={repoModels}
        loadingRepoModel={loadingRepoModel}
        options={options}
        animState={animState}
        selectedBoneIndex={selectedBoneIndex}
        boneRotation={currentBoneRotation}
        flexActive={flexActive}
        isDriveConnected={Boolean(user && accessToken)}
        onClose={() => setSettingsOpen(false)}
        onTabChange={setSettingsTab}
        onLoadLocalClick={() => fileInputRef.current?.click()}
        onOpenDrive={() => setDriveOpen(true)}
        onLoadRepoModel={(fileName) => void handleLoadRepoModel(fileName)}
        onUseDemoDragon={() => {
          engineRef.current?.loadDemoDragon();
          setNotice({ kind: 'info', text: 'Restored the built-in rigged Demo Dragon.' });
          setSettingsOpen(false);
        }}
        onOptionsChange={handleOptionsChange}
        onCameraPreset={handleCameraPreset}
        onSnapToGround={() => engineRef.current?.snapToGround()}
        onResetPosition={() => engineRef.current?.resetPosition()}
        onSelectBone={handleSelectBone}
        onBoneRotationChange={handleBoneRotationChange}
        onToggleFlex={handleToggleFlex}
        onResetBone={handleResetBone}
        onResetAllBones={handleResetAllBones}
        onSelectClip={(idx) => engineRef.current?.selectClip(idx)}
        onTogglePlay={() => engineRef.current?.setAnimationPlaying(!animState.isPlaying)}
        onSetSpeed={(spd) => engineRef.current?.setAnimationSpeed(spd)}
        onToggleLoop={() => engineRef.current?.setAnimationLoop(!animState.loop)}
        onSeek={(t) => engineRef.current?.seekAnimation(t)}
      />

      {/* Drag-and-drop overlay */}
      <DropOverlay visible={isDraggingFile} />

      {/* Google Drive Modal */}
      <DriveModal
        open={driveOpen}
        user={user}
        accessToken={accessToken}
        isSigningIn={isSigningIn}
        authNotice={authNotice}
        onClose={() => setDriveOpen(false)}
        onSignIn={() => void handleGoogleSignIn()}
        onSignOut={() => void handleGoogleSignOut()}
        onSessionExpired={handleSessionExpired}
        onLoadModelBuffer={loadBufferIntoEngine}
      />
    </div>
  );
}
