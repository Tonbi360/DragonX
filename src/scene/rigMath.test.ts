import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyRigStatus,
  computeNormalizedFitScale,
  createInitialRoamState,
  describeGltfLoadError,
  detectModelForwardYawDeg,
  formatCompactNumber,
  formatFileSize,
  matchAnimationClipIndex,
  stepRoamState,
  validateModelFile,
} from './rigMath';

test('classifyRigStatus detects fully rigged dragon models', () => {
  const res = classifyRigStatus({
    skinnedMeshCount: 4,
    boneCount: 22,
    hasValidSkinWeights: true,
    morphTargetCount: 0,
    animationCount: 4,
    meshCount: 4,
  });
  assert.equal(res.verdict, 'rigged');
  assert.equal(res.verdictLabel, 'Rigged');
  assert.match(res.verdictDetail, /22 bones/);
  assert.match(res.verdictDetail, /4 animation clips/);
});

test('classifyRigStatus flags bones without skin weights as partial rig', () => {
  const res = classifyRigStatus({
    skinnedMeshCount: 0,
    boneCount: 14,
    hasValidSkinWeights: false,
    morphTargetCount: 0,
    animationCount: 0,
    meshCount: 1,
  });
  assert.equal(res.verdict, 'bones-only');
  assert.equal(res.verdictLabel, 'Partial Rig');
});

test('classifyRigStatus detects morph-target-only models', () => {
  const res = classifyRigStatus({
    skinnedMeshCount: 0,
    boneCount: 0,
    hasValidSkinWeights: false,
    morphTargetCount: 5,
    animationCount: 0,
    meshCount: 1,
  });
  assert.equal(res.verdict, 'morph-only');
  assert.equal(res.verdictLabel, 'Morph Targets Only');
});

test('classifyRigStatus marks unrigged meshes as static', () => {
  const res = classifyRigStatus({
    skinnedMeshCount: 0,
    boneCount: 0,
    hasValidSkinWeights: false,
    morphTargetCount: 0,
    animationCount: 0,
    meshCount: 2,
  });
  assert.equal(res.verdict, 'static');
  assert.equal(res.verdictLabel, 'Static Mesh');
});

test('computeNormalizedFitScale scales tiny and huge models sensibly', () => {
  const huge = computeNormalizedFitScale(640, 200, 500, 6.4);
  assert.equal(Number(huge.toFixed(4)), 0.01);

  const tiny = computeNormalizedFitScale(0.064, 0.02, 0.05, 6.4);
  assert.equal(Number(tiny.toFixed(2)), 100);

  const zero = computeNormalizedFitScale(0, 0, 0, 6.4);
  assert.equal(zero, 1);
});

test('validateModelFile accepts .glb/.gltf and rejects invalid files', () => {
  assert.equal(validateModelFile('dragon.glb', 2_400_000).ok, true);
  const gltfRes = validateModelFile('dragon.gltf', 500_000);
  assert.equal(gltfRes.ok, true);
  assert.ok(gltfRes.warning);

  assert.equal(validateModelFile('dragon.obj', 5000).ok, false);
  assert.equal(validateModelFile('empty.glb', 0).ok, false);
  assert.equal(validateModelFile('giant.glb', 400 * 1024 * 1024).ok, false);
});

test('formatFileSize and formatCompactNumber format cleanly', () => {
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(2048), '2.0 KB');
  assert.equal(formatFileSize(3 * 1024 * 1024), '3.0 MB');
  assert.equal(formatCompactNumber(12500), '12.5k');
  assert.equal(formatCompactNumber(2_500_000), '2.50M');
});

test('stepRoamState moves forward, climbs vertically, and stays grounded at y >= 0', () => {
  let state = createInitialRoamState();
  const baseInput = {
    forward: true,
    backward: false,
    left: false,
    right: false,
    up: false,
    down: false,
    sprint: false,
    turnLeft: false,
    turnRight: false,
    cameraYaw: Math.PI, // looking toward +Z
  };

  for (let i = 0; i < 20; i++) {
    state = stepRoamState(state, baseInput, 0.05, 1);
  }
  assert.ok(state.z > 2, `expected forward motion on +Z, got ${state.z}`);
  assert.equal(state.y, 0);
  assert.equal(state.isMoving, true);
  assert.equal(state.isAirborne, false);

  // Ascend into the air
  for (let i = 0; i < 20; i++) {
    state = stepRoamState(state, { ...baseInput, up: true }, 0.05, 1);
  }
  assert.ok(state.y > 2, `expected dragon to soar above y=2, got ${state.y}`);
  assert.equal(state.isAirborne, true);

  // Descend hard — never goes below ground plane y=0
  for (let i = 0; i < 60; i++) {
    state = stepRoamState(state, { ...baseInput, forward: false, down: true }, 0.05, 1);
  }
  assert.equal(state.y, 0);
});

test('matchAnimationClipIndex finds idle, walk, and fly clips by name', () => {
  const clips = [
    { index: 0, name: 'Breathing_Idle', duration: 3, trackCount: 10 },
    { index: 1, name: 'Wing_Flap_Soar', duration: 1.5, trackCount: 12 },
    { index: 2, name: 'Quad_Walk_Cycle', duration: 1.2, trackCount: 14 },
  ];
  assert.equal(matchAnimationClipIndex(clips, 'idle'), 0);
  assert.equal(matchAnimationClipIndex(clips, 'fly'), 1);
  assert.equal(matchAnimationClipIndex(clips, 'move'), 2);
});

test('describeGltfLoadError translates Draco compression error clearly', () => {
  const msg = describeGltfLoadError(new Error('THREE.GLTFLoader: No DRACOLoader instance provided'));
  assert.match(msg, /Draco/i);
});

test('stepRoamState supports proportional analog joystick input and clamps magnitude', () => {
  const baseInput = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    up: false,
    down: false,
    sprint: false,
    turnLeft: false,
    turnRight: false,
    cameraYaw: Math.PI, // looking toward +Z
  };

  let half = createInitialRoamState();
  let full = createInitialRoamState();
  let over = createInitialRoamState();
  for (let i = 0; i < 20; i++) {
    half = stepRoamState(half, { ...baseInput, analogX: 0, analogY: 0.5 }, 0.05, 1);
    full = stepRoamState(full, { ...baseInput, analogX: 0, analogY: 1 }, 0.05, 1);
    over = stepRoamState(over, { ...baseInput, analogX: 0, analogY: 2.5 }, 0.05, 1);
  }
  assert.ok(half.z > 0.5, 'half push moves forward');
  assert.ok(full.z > half.z * 1.5, 'full push moves significantly faster than half push');
  assert.ok(Math.abs(over.z - full.z) < 0.01, 'oversized analog input clamps to unit circle');
});

test('detectModelForwardYawDeg aligns -Z, +X, and -X dragons to +Z forward', () => {
  // Already facing +Z (Demo Dragon)
  assert.equal(
    detectModelForwardYawDeg([
      { name: 'Head', x: 0, z: 2.1 },
      { name: 'Tail_2', x: 0, z: -1.8 },
    ]),
    0
  );

  // Facing -Z (Sketchfab black_dragon.glb real coordinates)
  assert.equal(
    detectModelForwardYawDeg([
      { name: 'head_014', x: -0.28, z: -0.3 },
      { name: 'jaw_015', x: -0.3, z: -0.32 },
      { name: 'pelvis_03', x: 0, z: 0.21 },
      { name: 'tail6_036', x: -0.17, z: 0.57 },
    ]),
    180
  );

  // Facing +X -> needs -90 (270 deg) to align with +Z
  assert.equal(
    detectModelForwardYawDeg([
      { name: 'Head', x: 2, z: 0 },
      { name: 'Tail', x: -2, z: 0 },
    ]),
    270
  );

  // Ambiguous bones -> 0
  assert.equal(detectModelForwardYawDeg([{ name: 'Bone_0', x: 0, z: 0 }]), 0);
});

test('matchAnimationClipIndex picks passive idle, fly when airborne, and keeps ground pose when no walk clip exists', () => {
  const clips = [
    { index: 0, name: 'BlackDragon_skeleton|bd_airThreaten', duration: 2, trackCount: 20 },
    { index: 1, name: 'BlackDragon_skeleton|bd_flying', duration: 1.5, trackCount: 20 },
    { index: 2, name: 'BlackDragon_skeleton|bd_passive', duration: 3, trackCount: 20 },
    { index: 3, name: 'BlackDragon_skeleton|bd_roar2', duration: 2.2, trackCount: 20 },
  ];
  assert.equal(matchAnimationClipIndex(clips, 'idle'), 2);
  assert.equal(matchAnimationClipIndex(clips, 'fly'), 1);
  assert.equal(matchAnimationClipIndex(clips, 'move'), -1);
});


