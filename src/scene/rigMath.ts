import type { ClipInfo, RigVerdict, RoamInput, RoamState } from './rigTypes';

export interface RigClassificationInput {
  skinnedMeshCount: number;
  boneCount: number;
  hasValidSkinWeights: boolean;
  morphTargetCount: number;
  animationCount: number;
  meshCount: number;
}

export interface RigClassificationResult {
  verdict: RigVerdict;
  verdictLabel: string;
  verdictDetail: string;
}

/**
 * Classifies whether an imported 3D model is properly rigged for skeletal
 * animation, partially wired, morph-driven, or static.
 */
export function classifyRigStatus(input: RigClassificationInput): RigClassificationResult {
  const {
    skinnedMeshCount,
    boneCount,
    hasValidSkinWeights,
    morphTargetCount,
    animationCount,
  } = input;

  if (skinnedMeshCount > 0 && boneCount > 0 && hasValidSkinWeights) {
    const animNote =
      animationCount > 0
        ? `Includes ${animationCount} animation ${animationCount === 1 ? 'clip' : 'clips'}.`
        : 'No clips included — use bone sliders or Test Flex to check deformation.';
    return {
      verdict: 'rigged',
      verdictLabel: 'Rigged',
      verdictDetail: `${boneCount} ${boneCount === 1 ? 'bone' : 'bones'} bound to ${skinnedMeshCount} skinned ${skinnedMeshCount === 1 ? 'mesh' : 'meshes'}. ${animNote}`,
    };
  }

  if (boneCount > 0 || skinnedMeshCount > 0) {
    return {
      verdict: 'bones-only',
      verdictLabel: 'Partial Rig',
      verdictDetail:
        skinnedMeshCount === 0
          ? `Found ${boneCount} ${boneCount === 1 ? 'bone node' : 'bone nodes'}, but no skinned mesh is bound to them.`
          : 'Found a skinned mesh, but bone weights appear empty or zeroed out.',
    };
  }

  if (morphTargetCount > 0) {
    return {
      verdict: 'morph-only',
      verdictLabel: 'Morph Targets Only',
      verdictDetail: `No skeleton found, but ${morphTargetCount} blend-shape morph ${morphTargetCount === 1 ? 'target is' : 'targets are'} present.`,
    };
  }

  return {
    verdict: 'static',
    verdictLabel: 'Static Mesh',
    verdictDetail:
      animationCount > 0
        ? `No skeleton or skin weights found. Contains ${animationCount} node-level animation ${animationCount === 1 ? 'clip' : 'clips'}.`
        : 'No bones, skin weights, or morph targets were detected in this file.',
  };
}

/**
 * Computes a uniform auto-scale factor so arbitrarily scaled GLB exports
 * (millimeter, centimeter, or kilometer units) fit comfortably in the yard.
 */
export function computeNormalizedFitScale(
  width: number,
  height: number,
  depth: number,
  targetSpan = 6.2
): number {
  const maxDim = Math.max(width, height, depth);
  if (!Number.isFinite(maxDim) || maxDim <= 1e-6) {
    return 1;
  }
  const scale = targetSpan / maxDim;
  return Math.min(Math.max(scale, 0.0001), 10000);
}

export interface FileValidationResult {
  ok: boolean;
  error: string | null;
  warning: string | null;
  extension: string;
}

const MAX_RECOMMENDED_BYTES = 120 * 1024 * 1024; // 120 MB
const MAX_ALLOWED_BYTES = 350 * 1024 * 1024; // 350 MB

export function validateModelFile(fileName: string, byteSize: number): FileValidationResult {
  const trimmed = fileName.trim();
  const dotIdx = trimmed.lastIndexOf('.');
  const extension = dotIdx >= 0 ? trimmed.slice(dotIdx).toLowerCase() : '';

  if (extension !== '.glb' && extension !== '.gltf') {
    return {
      ok: false,
      error: `Unsupported file type "${extension || 'unknown'}". Please select a .glb or .gltf model file.`,
      warning: null,
      extension,
    };
  }

  if (byteSize <= 0) {
    return {
      ok: false,
      error: 'The selected file is empty.',
      warning: null,
      extension,
    };
  }

  if (byteSize > MAX_ALLOWED_BYTES) {
    return {
      ok: false,
      error: `This file is too large (${formatFileSize(byteSize)}). Try a model under 350 MB.`,
      warning: null,
      extension,
    };
  }

  let warning: string | null = null;
  if (extension === '.gltf') {
    warning =
      'Standalone .gltf files with external .bin or texture files cannot resolve local sibling paths — prefer a packed .glb file if textures look missing.';
  } else if (byteSize > MAX_RECOMMENDED_BYTES) {
    warning = `Large file (${formatFileSize(byteSize)}) — loading and posing may take a moment.`;
  }

  return { ok: true, error: null, warning, extension };
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatCompactNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 10_000) return `${(value / 1_000).toFixed(1)}k`;
  return Math.round(value).toLocaleString('en-US');
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0.00s';
  return `${seconds.toFixed(2)}s`;
}

export function clampAngleDeg(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  return Math.max(-180, Math.min(180, Math.round(deg)));
}

export function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function radToDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function dampValue(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

export function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  const diff = normalizeAngle(target - current);
  return normalizeAngle(current + diff * (1 - Math.exp(-lambda * dt)));
}

export function createInitialRoamState(): RoamState {
  return {
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    pitch: 0,
    roll: 0,
    speed: 0,
    isMoving: false,
    isAirborne: false,
  };
}

/**
 * Steps dragon open-space movement kinematics. Supports both grounded gliding/walking
 * and vertical soaring (Space/C) with smooth exponential inertia and turn banking.
 */
export function stepRoamState(
  prev: RoamState,
  input: RoamInput,
  dtRaw: number,
  speedMultiplier = 1
): RoamState {
  const dt = Math.min(Math.max(dtRaw, 0), 0.1);
  const clampedMult = Math.min(Math.max(speedMultiplier, 0.25), 3);

  let forwardInput = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
  let strafeInput = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  if (input.analogX !== undefined || input.analogY !== undefined) {
    forwardInput += input.analogY ?? 0;
    strafeInput += input.analogX ?? 0;
  }
  const inputMag = Math.hypot(forwardInput, strafeInput);
  if (inputMag > 1) {
    forwardInput /= inputMag;
    strafeInput /= inputMag;
  }
  const verticalInput = (input.up ? 1 : 0) - (input.down ? 1 : 0);
  const yawTurnInput = (input.turnLeft ? 1 : 0) - (input.turnRight ? 1 : 0);

  let nextYaw = prev.yaw + yawTurnInput * 1.9 * dt;

  // Camera-relative movement direction (camera looks along -sin(yaw), -cos(yaw) in Three.js XZ)
  const sinCam = Math.sin(input.cameraYaw);
  const cosCam = Math.cos(input.cameraYaw);
  const moveX = -sinCam * forwardInput + cosCam * strafeInput;
  const moveZ = -cosCam * forwardInput - sinCam * strafeInput;

  const moveLen = Math.hypot(moveX, moveZ);
  const strength = Math.min(1, moveLen);
  const dirX = moveLen > 0.001 ? moveX / moveLen : 0;
  const dirZ = moveLen > 0.001 ? moveZ / moveLen : 0;

  const isAirborneNow = prev.y > 0.15 || verticalInput > 0;
  const baseMaxSpeed = isAirborneNow ? 15 : 8.5;
  const maxSpeed = baseMaxSpeed * (input.sprint ? 1.85 : 1) * clampedMult;
  const maxVertSpeed = 8.5 * (input.sprint ? 1.45 : 1) * clampedMult;

  const targetVx = dirX * maxSpeed * strength;
  const targetVz = dirZ * maxSpeed * strength;
  const targetVy = verticalInput * maxVertSpeed;

  const horizDamp = moveLen > 0.001 ? 5.2 : 6.0;
  const vertDamp = verticalInput !== 0 ? 5.5 : 4.2;

  const vx = dampValue(prev.vx, targetVx, horizDamp, dt);
  const vz = dampValue(prev.vz, targetVz, horizDamp, dt);
  const vy = dampValue(prev.vy, targetVy, vertDamp, dt);

  let x = prev.x + vx * dt;
  let z = prev.z + vz * dt;
  let y = prev.y + vy * dt;

  if (y <= 0) {
    y = 0;
  }
  const maxAlt = 85;
  if (y > maxAlt) {
    y = maxAlt;
  }

  // Keep within a very generous 260m open world radius
  const maxRadius = 260;
  const dist = Math.hypot(x, z);
  if (dist > maxRadius) {
    const k = maxRadius / dist;
    x *= k;
    z *= k;
  }

  const horizSpeed = Math.hypot(vx, vz);
  let targetRoll = 0;
  if (moveLen > 0.001) {
    // Dragon local forward is +Z (head faces +Z)
    const desiredHeading = Math.atan2(dirX, dirZ);
    const turnDiff = normalizeAngle(desiredHeading - nextYaw);
    nextYaw = dampAngle(nextYaw, desiredHeading, isAirborneNow ? 4.8 : 6.8, dt);
    targetRoll = Math.max(-0.48, Math.min(0.48, -turnDiff * (isAirborneNow ? 0.55 : 0.16)));
  }

  const targetPitch = isAirborneNow
    ? Math.max(-0.42, Math.min(0.42, -vy / Math.max(maxVertSpeed, 1) * 0.32 - (horizSpeed / 25) * 0.06))
    : 0;

  const roll = dampValue(prev.roll, targetRoll, 6.0, dt);
  const pitch = dampValue(prev.pitch, targetPitch, 5.5, dt);

  return {
    x,
    y,
    z,
    vx,
    vy: y === 0 && vy < 0 ? 0 : vy,
    vz,
    yaw: normalizeAngle(nextYaw),
    pitch,
    roll,
    speed: Math.hypot(horizSpeed, y === 0 && vy < 0 ? 0 : vy),
    isMoving: horizSpeed > 0.35 || Math.abs(vy) > 0.25,
    isAirborne: y > 0.2,
  };
}

export interface NamedBonePosition {
  name: string;
  x: number;
  z: number;
}

/**
 * Estimates the cardinal Y rotation (0, 90, 180, or 270 degrees) needed so that
 * a model whose head faces -Z, +X, or -X aligns with local forward (+Z).
 * Returns 0 when head/tail bones cannot be reliably identified.
 */
export function detectModelForwardYawDeg(bones: NamedBonePosition[]): number {
  const headPoints = bones.filter((b) => /(?:^|[_.\s-])(head|snout|jaw|beak|nose|skull)(?:$|[_.\s0-9-])/i.test(b.name));
  const tailPoints = bones.filter((b) => /(?:^|[_.\s-])(tail|tail\d+|pelvis|rump|hips)(?:$|[_.\s0-9-])/i.test(b.name));

  // Fallback: if no head bone matched, try neck
  const frontPoints =
    headPoints.length > 0
      ? headPoints
      : bones.filter((b) => /neck/i.test(b.name));
  const backPoints =
    tailPoints.length > 0
      ? tailPoints
      : bones.filter((b) => /spine1|spine_01|hip/i.test(b.name));

  if (frontPoints.length === 0 || backPoints.length === 0) return 0;

  // Prefer explicit tail bones over pelvis when both exist
  const pureTail = backPoints.filter((b) => /tail/i.test(b.name));
  const usedBack = pureTail.length > 0 ? pureTail : backPoints;

  const avg = (pts: NamedBonePosition[]) => ({
    x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
    z: pts.reduce((s, p) => s + p.z, 0) / pts.length,
  });

  const front = avg(frontPoints);
  const back = avg(usedBack);
  const dx = front.x - back.x;
  const dz = front.z - back.z;
  if (Math.hypot(dx, dz) < 0.05) return 0;

  // Current forward angle in Three.js XZ where +Z is 0 rad and +X is +PI/2
  const currentAngleDeg = radToDeg(Math.atan2(dx, dz));
  // Rotation needed to bring currentAngleDeg -> 0 deg (+Z), snapped to 90 deg steps
  const snapped = Math.round(-currentAngleDeg / 90) * 90;
  return ((snapped % 360) + 360) % 360;
}

/**
 * Picks the best animation clip index from an uploaded model for a roam state.
 */
export function matchAnimationClipIndex(
  clips: ClipInfo[],
  intent: 'idle' | 'move' | 'fly'
): number {
  if (clips.length === 0) return -1;

  const patterns: Record<typeof intent, RegExp[]> = {
    fly: [/fly/i, /flap/i, /glide/i, /soar/i, /air(?!threat)/i, /wing/i],
    move: [/walk/i, /run/i, /gallop/i, /move/i, /trot/i, /crawl/i, /stride/i],
    idle: [/idle/i, /passive/i, /stand/i, /breath/i, /rest/i, /hover/i],
  };

  for (const re of patterns[intent]) {
    const found = clips.find((c) => re.test(c.name));
    if (found) return found.index;
  }

  if (intent === 'fly') {
    const moveMatch = clips.find((c) => /walk|run|move|air/i.test(c.name));
    if (moveMatch) return moveMatch.index;
  }

  if (intent === 'move') {
    // Winged dragons often only ship with flying clips (no walk clip)
    const flyMatch = clips.find((c) => /fly|flap|glide|soar/i.test(c.name));
    if (flyMatch) return flyMatch.index;
  }

  return -1;
}

/**
 * Classifies common GLTFLoader errors into plain-language guidance.
 */
export function describeGltfLoadError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  if (/DRACO|KHR_draco_mesh_compression/i.test(raw)) {
    return 'This GLB uses Draco mesh compression, which requires an external decoder. Re-export it from Blender or your 3D tool with Draco compression turned off.';
  }
  if (/meshopt|EXT_meshopt_compression/i.test(raw)) {
    return 'This GLB uses Meshopt compression. Re-export it uncompressed as standard GLB to inspect it here.';
  }
  if (/basis|KTX2|KHR_texture_basisu/i.test(raw)) {
    return 'This GLB uses KTX2/Basis compressed textures. Re-export it with PNG or JPEG textures embedded.';
  }
  if (/invalid|magic|Unexpected token|JSON/i.test(raw)) {
    return 'Could not read this file as a valid GLB/GLTF model. Verify the file finished downloading cleanly.';
  }
  return raw ? `Could not load model: ${raw}` : 'Could not load this 3D model file.';
}
