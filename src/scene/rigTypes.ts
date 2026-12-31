export type AppMode = 'inspect' | 'roam';

export type WorldPreset = 'daylight' | 'dusk' | 'studio';

export type RigVerdict = 'rigged' | 'bones-only' | 'morph-only' | 'static';

export type DockTab = 'model' | 'rig' | 'animate' | 'world';

export type CameraPreset = 'three-quarter' | 'front' | 'side' | 'top' | 'rear';

export interface BoneInfo {
  index: number;
  name: string;
  parentName: string | null;
  depth: number;
  isUsedBySkin: boolean;
}

export interface ClipInfo {
  index: number;
  name: string;
  duration: number;
  trackCount: number;
}

export interface RigReport {
  modelName: string;
  source: 'demo' | 'upload';
  fileSizeBytes: number | null;
  verdict: RigVerdict;
  verdictLabel: string;
  verdictDetail: string;
  boneCount: number;
  skeletonCount: number;
  skinnedMeshCount: number;
  meshCount: number;
  hasValidSkinWeights: boolean;
  morphTargetCount: number;
  animationCount: number;
  materialCount: number;
  vertexCount: number;
  triangleCount: number;
  dimensions: { width: number; height: number; depth: number };
  rawDimensions: { width: number; height: number; depth: number };
  autoFitScale: number;
  autoFacingYawDeg: number;
  bones: BoneInfo[];
  clips: ClipInfo[];
  warning: string | null;
}

export interface BoneRotationDeg {
  x: number;
  y: number;
  z: number;
}

export interface AnimationState {
  activeClipIndex: number;
  isPlaying: boolean;
  speed: number;
  loop: boolean;
  currentTime: number;
  duration: number;
}

export interface ViewOptions {
  showSkeleton: boolean;
  showJoints: boolean;
  wireframe: boolean;
  xray: boolean;
  showGrid: boolean;
  showAxes: boolean;
  worldPreset: WorldPreset;
  scaleMultiplier: number;
  roamSpeedMultiplier: number;
  modelFacingYawDeg: number;
}

export interface RoamState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  roll: number;
  speed: number;
  isMoving: boolean;
  isAirborne: boolean;
}

export interface RoamInput {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  sprint: boolean;
  turnLeft: boolean;
  turnRight: boolean;
  cameraYaw: number;
  analogX?: number;
  analogY?: number;
}

export interface VirtualRoamInput {
  x: number; // -1 left .. +1 right
  y: number; // -1 back .. +1 forward
  up: boolean;
  down: boolean;
  sprint: boolean;
}

export interface RoamTelemetry {
  x: number;
  y: number;
  z: number;
  speed: number;
  altitude: number;
  distanceFromOrigin: number;
  headingDeg: number;
  isAirborne: boolean;
}
