import * as THREE from 'three';

export interface DemoDragonBundle {
  root: THREE.Group;
  animations: THREE.AnimationClip[];
  dispose: () => void;
}

interface BoneSpec {
  name: string;
  parent: string | null;
  worldPos: [number, number, number];
}

const BONE_SPECS: BoneSpec[] = [
  { name: 'Root', parent: null, worldPos: [0, 0, 0] },
  { name: 'Pelvis', parent: 'Root', worldPos: [0, 1.38, -0.35] },
  { name: 'Spine', parent: 'Pelvis', worldPos: [0, 1.5, 0.25] },
  { name: 'Chest', parent: 'Spine', worldPos: [0, 1.62, 0.85] },
  { name: 'Neck_1', parent: 'Chest', worldPos: [0, 1.92, 1.34] },
  { name: 'Neck_2', parent: 'Neck_1', worldPos: [0, 2.28, 1.72] },
  { name: 'Head', parent: 'Neck_2', worldPos: [0, 2.48, 2.12] },
  { name: 'Jaw', parent: 'Head', worldPos: [0, 2.34, 2.22] },
  { name: 'WingL_Shoulder', parent: 'Chest', worldPos: [0.46, 1.88, 0.72] },
  { name: 'WingL_Elbow', parent: 'WingL_Shoulder', worldPos: [1.72, 2.38, 0.42] },
  { name: 'WingL_Tip', parent: 'WingL_Elbow', worldPos: [3.55, 2.52, -0.28] },
  { name: 'WingR_Shoulder', parent: 'Chest', worldPos: [-0.46, 1.88, 0.72] },
  { name: 'WingR_Elbow', parent: 'WingR_Shoulder', worldPos: [-1.72, 2.38, 0.42] },
  { name: 'WingR_Tip', parent: 'WingR_Elbow', worldPos: [-3.55, 2.52, -0.28] },
  { name: 'Tail_1', parent: 'Pelvis', worldPos: [0, 1.32, -0.95] },
  { name: 'Tail_2', parent: 'Tail_1', worldPos: [0, 1.1, -1.65] },
  { name: 'Tail_3', parent: 'Tail_2', worldPos: [0, 0.84, -2.35] },
  { name: 'Tail_4', parent: 'Tail_3', worldPos: [0, 0.56, -3.02] },
  { name: 'LegFL', parent: 'Chest', worldPos: [0.44, 1.24, 0.86] },
  { name: 'LegFR', parent: 'Chest', worldPos: [-0.44, 1.24, 0.86] },
  { name: 'LegBL', parent: 'Pelvis', worldPos: [0.46, 1.22, -0.34] },
  { name: 'LegBR', parent: 'Pelvis', worldPos: [-0.46, 1.22, -0.34] },
];

type WeightFn = (x: number, y: number, z: number) => Array<[number, number]>;

function makeSkinnedGeometry(
  raw: THREE.BufferGeometry,
  weightFn: WeightFn
): THREE.BufferGeometry {
  const geo = raw.index ? raw.toNonIndexed() : raw.clone();
  raw.dispose();

  if (!geo.getAttribute('normal')) {
    geo.computeVertexNormals();
  }
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  if (!geo.getAttribute('uv')) {
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uvs[i * 2] = pos.getX(i) * 0.5;
      uvs[i * 2 + 1] = pos.getY(i) * 0.5 + pos.getZ(i) * 0.5;
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  }

  const skinIndices = new Uint16Array(pos.count * 4);
  const skinWeights = new Float32Array(pos.count * 4);

  for (let i = 0; i < pos.count; i++) {
    const pairs = weightFn(pos.getX(i), pos.getY(i), pos.getZ(i))
      .filter(([, w]) => w > 0.0001)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);

    let sum = 0;
    for (const [, w] of pairs) sum += w;
    if (sum <= 0) {
      skinIndices[i * 4] = 0;
      skinWeights[i * 4] = 1;
      continue;
    }
    for (let k = 0; k < pairs.length; k++) {
      skinIndices[i * 4 + k] = pairs[k][0];
      skinWeights[i * 4 + k] = pairs[k][1] / sum;
    }
  }

  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  return geo;
}

function mergeSkinnedParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVerts = 0;
  for (const p of parts) totalVerts += p.getAttribute('position').count;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const skinIndices = new Uint16Array(totalVerts * 4);
  const skinWeights = new Float32Array(totalVerts * 4);

  let offset = 0;
  for (const p of parts) {
    const count = p.getAttribute('position').count;
    positions.set((p.getAttribute('position') as THREE.BufferAttribute).array as Float32Array, offset * 3);
    normals.set((p.getAttribute('normal') as THREE.BufferAttribute).array as Float32Array, offset * 3);
    uvs.set((p.getAttribute('uv') as THREE.BufferAttribute).array as Float32Array, offset * 2);
    skinIndices.set((p.getAttribute('skinIndex') as THREE.Uint16BufferAttribute).array as Uint16Array, offset * 4);
    skinWeights.set((p.getAttribute('skinWeight') as THREE.Float32BufferAttribute).array as Float32Array, offset * 4);
    offset += count;
    p.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  merged.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  return merged;
}

function createScaleTextures(): { bumpMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const size = 256;
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;
  bctx.fillStyle = '#505050';
  bctx.fillRect(0, 0, size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;
  rctx.fillStyle = '#a8a8a8';
  rctx.fillRect(0, 0, size, size);

  const rows = 16;
  const cols = 12;
  const cellW = size / cols;
  const cellH = size / rows;

  for (let r = -1; r <= rows + 1; r++) {
    const offset = r % 2 === 0 ? 0 : cellW * 0.5;
    for (let c = -1; c <= cols + 1; c++) {
      const cx = c * cellW + offset;
      const cy = r * cellH;
      const grad = bctx.createRadialGradient(cx, cy - cellH * 0.15, 1, cx, cy, cellW * 0.62);
      grad.addColorStop(0, '#dcdcdc');
      grad.addColorStop(0.65, '#8a8a8a');
      grad.addColorStop(1, '#262626');
      bctx.fillStyle = grad;
      bctx.beginPath();
      bctx.ellipse(cx, cy, cellW * 0.52, cellH * 0.62, 0, 0, Math.PI * 2);
      bctx.fill();

      const rgrad = rctx.createRadialGradient(cx, cy, 1, cx, cy, cellW * 0.55);
      rgrad.addColorStop(0, '#787878');
      rgrad.addColorStop(1, '#d8d8d8');
      rctx.fillStyle = rgrad;
      rctx.beginPath();
      rctx.ellipse(cx, cy, cellW * 0.48, cellH * 0.58, 0, 0, Math.PI * 2);
      rctx.fill();
    }
  }

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3, 3);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(3, 3);

  return { bumpMap, roughnessMap };
}

function makeTubeBetween(
  pts: Array<[number, number, number]>,
  radii: number[],
  radialSegs = 10,
  tubularSegs = 12
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const frames = curve.computeFrenetFrames(tubularSegs, false);

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    const p = curve.getPointAt(t);
    const rf = t * (radii.length - 1);
    const r0 = Math.floor(rf);
    const r1 = Math.min(radii.length - 1, r0 + 1);
    const radius = radii[r0] + (radii[r1] - radii[r0]) * (rf - r0);
    const N = frames.normals[i];
    const B = frames.binormals[i];

    for (let j = 0; j <= radialSegs; j++) {
      const v = (j / radialSegs) * Math.PI * 2;
      const sin = Math.sin(v);
      const cos = -Math.cos(v);
      const vx = p.x + radius * (cos * N.x + sin * B.x);
      const vy = p.y + radius * (cos * N.y + sin * B.y);
      const vz = p.z + radius * (cos * N.z + sin * B.z);
      positions.push(vx, vy, vz);
      uvs.push(t * 2, j / radialSegs);
    }
  }

  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * (radialSegs + 1) + j;
      const b = (i + 1) * (radialSegs + 1) + j;
      const c = (i + 1) * (radialSegs + 1) + (j + 1);
      const d = i * (radialSegs + 1) + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function makeWingTriangle(
  a: [number, number, number],
  b: [number, number, number],
  c: [number, number, number]
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array([a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]]);
  const uvs = new Float32Array([0, 0, 1, 0, 0.5, 1]);
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

function smoothBlend(value: number, minV: number, maxV: number): number {
  const t = Math.max(0, Math.min(1, (value - minV) / (maxV - minV)));
  return t * t * (3 - 2 * t);
}

function qTrack(
  boneName: string,
  times: number[],
  eulersDeg: Array<[number, number, number]>
): THREE.QuaternionKeyframeTrack {
  const values: number[] = [];
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  for (const [rx, ry, rz] of eulersDeg) {
    e.set(
      THREE.MathUtils.degToRad(rx),
      THREE.MathUtils.degToRad(ry),
      THREE.MathUtils.degToRad(rz),
      'XYZ'
    );
    q.setFromEuler(e);
    values.push(q.x, q.y, q.z, q.w);
  }
  return new THREE.QuaternionKeyframeTrack(`${boneName}.quaternion`, times, values);
}

function createAnimations(bones: Map<string, THREE.Bone>): THREE.AnimationClip[] {
  const pelvis = bones.get('Pelvis')!;
  const py = pelvis.position.y;
  const px = pelvis.position.x;
  const pz = pelvis.position.z;

  // 1. Idle (calm breathing, gentle wing settle, slow tail sway)
  const idle = new THREE.AnimationClip('Idle', 3.6, [
    new THREE.VectorKeyframeTrack(
      'Pelvis.position',
      [0, 0.9, 1.8, 2.7, 3.6],
      [px, py, pz, px, py + 0.04, pz, px, py, pz, px, py + 0.04, pz, px, py, pz]
    ),
    qTrack('Spine', [0, 1.8, 3.6], [
      [0, 0, 0],
      [3, 0, 0],
      [0, 0, 0],
    ]),
    qTrack('Chest', [0, 1.8, 3.6], [
      [0, 0, 0],
      [-3, 0, 0],
      [0, 0, 0],
    ]),
    qTrack('Neck_1', [0, 1.8, 3.6], [
      [0, -4, 0],
      [-4, 4, 0],
      [0, -4, 0],
    ]),
    qTrack('Neck_2', [0, 1.8, 3.6], [
      [2, -3, 0],
      [-5, 3, 0],
      [2, -3, 0],
    ]),
    qTrack('Head', [0, 1.2, 2.4, 3.6], [
      [0, -5, 0],
      [4, 2, 0],
      [-3, 6, 0],
      [0, -5, 0],
    ]),
    qTrack('Jaw', [0, 1.8, 3.6], [
      [0, 0, 0],
      [6, 0, 0],
      [0, 0, 0],
    ]),
    qTrack('WingL_Shoulder', [0, 1.8, 3.6], [
      [0, 0, -6],
      [2, 0, 4],
      [0, 0, -6],
    ]),
    qTrack('WingR_Shoulder', [0, 1.8, 3.6], [
      [0, 0, 6],
      [2, 0, -4],
      [0, 0, 6],
    ]),
    qTrack('WingL_Elbow', [0, 1.8, 3.6], [
      [0, 0, -10],
      [0, 0, -4],
      [0, 0, -10],
    ]),
    qTrack('WingR_Elbow', [0, 1.8, 3.6], [
      [0, 0, 10],
      [0, 0, 4],
      [0, 0, 10],
    ]),
    qTrack('Tail_1', [0, 1.8, 3.6], [
      [0, -9, 0],
      [0, 9, 0],
      [0, -9, 0],
    ]),
    qTrack('Tail_2', [0, 1.8, 3.6], [
      [0, -12, 0],
      [0, 12, 0],
      [0, -12, 0],
    ]),
    qTrack('Tail_3', [0, 1.8, 3.6], [
      [0, -10, 0],
      [0, 10, 0],
      [0, -10, 0],
    ]),
    qTrack('Tail_4', [0, 1.8, 3.6], [
      [0, -12, 0],
      [0, 12, 0],
      [0, -12, 0],
    ]),
  ]);

  // 2. Fly (strong rhythmic wing flaps, tucked legs, undulating tail)
  const fly = new THREE.AnimationClip('Fly', 1.4, [
    new THREE.VectorKeyframeTrack(
      'Pelvis.position',
      [0, 0.35, 0.7, 1.05, 1.4],
      [px, py - 0.14, pz, px, py + 0.18, pz, px, py + 0.08, pz, px, py - 0.18, pz, px, py - 0.14, pz]
    ),
    qTrack('WingL_Shoulder', [0, 0.35, 0.7, 1.05, 1.4], [
      [10, 0, 38],
      [-8, -6, 12],
      [-14, -4, -36],
      [6, 4, -8],
      [10, 0, 38],
    ]),
    qTrack('WingR_Shoulder', [0, 0.35, 0.7, 1.05, 1.4], [
      [10, 0, -38],
      [-8, 6, -12],
      [-14, 4, 36],
      [6, -4, 8],
      [10, 0, -38],
    ]),
    qTrack('WingL_Elbow', [0, 0.35, 0.7, 1.05, 1.4], [
      [0, 0, -18],
      [0, 0, 22],
      [0, 0, -24],
      [0, 0, 12],
      [0, 0, -18],
    ]),
    qTrack('WingR_Elbow', [0, 0.35, 0.7, 1.05, 1.4], [
      [0, 0, 18],
      [0, 0, -22],
      [0, 0, 24],
      [0, 0, -12],
      [0, 0, 18],
    ]),
    qTrack('LegFL', [0, 0.7, 1.4], [
      [38, 0, 0],
      [46, 0, 0],
      [38, 0, 0],
    ]),
    qTrack('LegFR', [0, 0.7, 1.4], [
      [38, 0, 0],
      [46, 0, 0],
      [38, 0, 0],
    ]),
    qTrack('LegBL', [0, 0.7, 1.4], [
      [48, 0, 0],
      [56, 0, 0],
      [48, 0, 0],
    ]),
    qTrack('LegBR', [0, 0.7, 1.4], [
      [48, 0, 0],
      [56, 0, 0],
      [48, 0, 0],
    ]),
    qTrack('Neck_1', [0, 0.7, 1.4], [
      [12, 0, 0],
      [4, 0, 0],
      [12, 0, 0],
    ]),
    qTrack('Head', [0, 0.7, 1.4], [
      [-10, 0, 0],
      [-2, 0, 0],
      [-10, 0, 0],
    ]),
    qTrack('Tail_1', [0, 0.35, 0.7, 1.05, 1.4], [
      [-6, 0, 0],
      [8, 0, 0],
      [10, 0, 0],
      [-6, 0, 0],
      [-6, 0, 0],
    ]),
    qTrack('Tail_2', [0, 0.35, 0.7, 1.05, 1.4], [
      [4, 0, 0],
      [-8, 0, 0],
      [8, 0, 0],
      [10, 0, 0],
      [4, 0, 0],
    ]),
    qTrack('Tail_3', [0, 0.35, 0.7, 1.05, 1.4], [
      [8, 0, 0],
      [4, 0, 0],
      [-10, 0, 0],
      [6, 0, 0],
      [8, 0, 0],
    ]),
  ]);

  // 3. Walk (four-legged gait, counter-swaying tail and neck)
  const walk = new THREE.AnimationClip('Walk', 1.6, [
    new THREE.VectorKeyframeTrack(
      'Pelvis.position',
      [0, 0.4, 0.8, 1.2, 1.6],
      [px, py, pz, px, py + 0.08, pz, px, py, pz, px, py + 0.08, pz, px, py, pz]
    ),
    qTrack('LegFL', [0, 0.4, 0.8, 1.2, 1.6], [
      [-24, 0, 0],
      [0, 0, 0],
      [22, 0, 0],
      [-6, 0, 0],
      [-24, 0, 0],
    ]),
    qTrack('LegBR', [0, 0.4, 0.8, 1.2, 1.6], [
      [-24, 0, 0],
      [0, 0, 0],
      [22, 0, 0],
      [-6, 0, 0],
      [-24, 0, 0],
    ]),
    qTrack('LegFR', [0, 0.4, 0.8, 1.2, 1.6], [
      [22, 0, 0],
      [-6, 0, 0],
      [-24, 0, 0],
      [0, 0, 0],
      [22, 0, 0],
    ]),
    qTrack('LegBL', [0, 0.4, 0.8, 1.2, 1.6], [
      [22, 0, 0],
      [-6, 0, 0],
      [-24, 0, 0],
      [0, 0, 0],
      [22, 0, 0],
    ]),
    qTrack('Spine', [0, 0.8, 1.6], [
      [0, -4, 0],
      [0, 4, 0],
      [0, -4, 0],
    ]),
    qTrack('Tail_1', [0, 0.8, 1.6], [
      [0, 12, 0],
      [0, -12, 0],
      [0, 12, 0],
    ]),
    qTrack('Tail_2', [0, 0.8, 1.6], [
      [0, 14, 0],
      [0, -14, 0],
      [0, 14, 0],
    ]),
    qTrack('Neck_1', [0, 0.4, 0.8, 1.2, 1.6], [
      [4, 4, 0],
      [-3, 0, 0],
      [4, -4, 0],
      [-3, 0, 0],
      [4, 4, 0],
    ]),
    qTrack('WingL_Shoulder', [0, 0.8, 1.6], [
      [0, 0, 2],
      [0, 0, 8],
      [0, 0, 2],
    ]),
    qTrack('WingR_Shoulder', [0, 0.8, 1.6], [
      [0, 0, -2],
      [0, 0, -8],
      [0, 0, -2],
    ]),
  ]);

  // 4. Roar (dramatic chest rear, jaw wide open, wings flared wide)
  const roar = new THREE.AnimationClip('Roar', 2.4, [
    qTrack('Spine', [0, 0.5, 1.4, 2.4], [
      [0, 0, 0],
      [-14, 0, 0],
      [-12, 0, 0],
      [0, 0, 0],
    ]),
    qTrack('Chest', [0, 0.5, 1.4, 2.4], [
      [0, 0, 0],
      [-12, 0, 0],
      [-10, 0, 0],
      [0, 0, 0],
    ]),
    qTrack('Neck_1', [0, 0.45, 0.8, 1.5, 2.4], [
      [0, 0, 0],
      [-18, 0, 0],
      [14, -8, 0],
      [10, 8, 0],
      [0, 0, 0],
    ]),
    qTrack('Head', [0, 0.5, 0.9, 1.5, 2.4], [
      [0, 0, 0],
      [-24, 0, 0],
      [-18, -10, 0],
      [-16, 10, 0],
      [0, 0, 0],
    ]),
    qTrack('Jaw', [0, 0.45, 1.5, 2.4], [
      [0, 0, 0],
      [42, 0, 0],
      [36, 0, 0],
      [0, 0, 0],
    ]),
    qTrack('WingL_Shoulder', [0, 0.5, 1.4, 2.4], [
      [0, 0, 0],
      [-12, 0, 32],
      [-10, 0, 28],
      [0, 0, 0],
    ]),
    qTrack('WingR_Shoulder', [0, 0.5, 1.4, 2.4], [
      [0, 0, 0],
      [-12, 0, -32],
      [-10, 0, -28],
      [0, 0, 0],
    ]),
    qTrack('Tail_1', [0, 0.6, 1.2, 1.8, 2.4], [
      [0, 0, 0],
      [0, 18, 0],
      [0, -18, 0],
      [0, 10, 0],
      [0, 0, 0],
    ]),
  ]);

  return [idle, fly, walk, roar];
}

export function createDemoDragon(): DemoDragonBundle {
  const root = new THREE.Group();
  root.name = 'DemoDragon_Rigged';

  const boneMap = new Map<string, THREE.Bone>();
  const bones: THREE.Bone[] = [];
  const boneIndex = new Map<string, number>();

  BONE_SPECS.forEach((spec, idx) => {
    const bone = new THREE.Bone();
    bone.name = spec.name;
    boneIndex.set(spec.name, idx);
    boneMap.set(spec.name, bone);
    bones.push(bone);

    if (spec.parent) {
      const parentSpec = BONE_SPECS.find((s) => s.name === spec.parent)!;
      const parentBone = boneMap.get(spec.parent)!;
      bone.position.set(
        spec.worldPos[0] - parentSpec.worldPos[0],
        spec.worldPos[1] - parentSpec.worldPos[1],
        spec.worldPos[2] - parentSpec.worldPos[2]
      );
      parentBone.add(bone);
    } else {
      bone.position.set(spec.worldPos[0], spec.worldPos[1], spec.worldPos[2]);
      root.add(bone);
    }
  });

  const idx = (name: string) => boneIndex.get(name)!;

  // Weight helper functions for smooth joint deformation
  const torsoWeight: WeightFn = (_x, _y, z) => {
    if (z <= -0.55) {
      const t = smoothBlend(z, -0.55, -1.25);
      return [
        [idx('Pelvis'), 1 - t],
        [idx('Tail_1'), t],
      ];
    }
    if (z <= 0.45) {
      const t = smoothBlend(z, -0.35, 0.35);
      return [
        [idx('Pelvis'), 1 - t],
        [idx('Spine'), t],
      ];
    }
    const t = smoothBlend(z, 0.35, 1.05);
    return [
      [idx('Spine'), 1 - t],
      [idx('Chest'), t],
    ];
  };

  const neckWeight: WeightFn = (_x, _y, z) => {
    if (z <= 1.25) {
      const t = smoothBlend(z, 0.9, 1.32);
      return [
        [idx('Chest'), 1 - t],
        [idx('Neck_1'), t],
      ];
    }
    if (z <= 1.78) {
      const t = smoothBlend(z, 1.28, 1.76);
      return [
        [idx('Neck_1'), 1 - t],
        [idx('Neck_2'), t],
      ];
    }
    const t = smoothBlend(z, 1.76, 2.15);
    return [
      [idx('Neck_2'), 1 - t],
      [idx('Head'), t],
    ];
  };

  const tailWeight: WeightFn = (_x, _y, z) => {
    if (z >= -0.85) {
      const t = smoothBlend(-z, 0.45, 0.95);
      return [
        [idx('Pelvis'), 1 - t],
        [idx('Tail_1'), t],
      ];
    }
    if (z >= -1.6) {
      const t = smoothBlend(-z, 0.95, 1.6);
      return [
        [idx('Tail_1'), 1 - t],
        [idx('Tail_2'), t],
      ];
    }
    if (z >= -2.35) {
      const t = smoothBlend(-z, 1.6, 2.35);
      return [
        [idx('Tail_2'), 1 - t],
        [idx('Tail_3'), t],
      ];
    }
    const t = smoothBlend(-z, 2.35, 3.0);
    return [
      [idx('Tail_3'), 1 - t],
      [idx('Tail_4'), t],
    ];
  };

  const wingWeight = (side: 'L' | 'R'): WeightFn => (x) => {
    const ax = Math.abs(x);
    const s = idx(side === 'L' ? 'WingL_Shoulder' : 'WingR_Shoulder');
    const e = idx(side === 'L' ? 'WingL_Elbow' : 'WingR_Elbow');
    const tip = idx(side === 'L' ? 'WingL_Tip' : 'WingR_Tip');
    if (ax < 0.55) {
      const t = smoothBlend(ax, 0.25, 0.65);
      return [
        [idx('Chest'), 1 - t],
        [s, t],
      ];
    }
    if (ax < 1.85) {
      const t = smoothBlend(ax, 1.35, 2.0);
      return [
        [s, 1 - t],
        [e, t],
      ];
    }
    const t = smoothBlend(ax, 2.8, 3.6);
    return [
      [e, 1 - t],
      [tip, t],
    ];
  };

  const solidBone = (name: string): WeightFn => () => [[idx(name), 1]];

  const scaleParts: THREE.BufferGeometry[] = [];
  const hornParts: THREE.BufferGeometry[] = [];
  const membraneParts: THREE.BufferGeometry[] = [];
  const eyeParts: THREE.BufferGeometry[] = [];

  // Torso (Pelvis -> Spine -> Chest)
  scaleParts.push(
    makeSkinnedGeometry(
      makeTubeBetween(
        [
          [0, 1.38, -0.78],
          [0, 1.44, -0.25],
          [0, 1.54, 0.3],
          [0, 1.66, 0.85],
          [0, 1.76, 1.24],
        ],
        [0.32, 0.44, 0.42, 0.52, 0.34],
        12,
        16
      ),
      torsoWeight
    )
  );

  // Ventral belly plates (under-chest & spine)
  for (let i = 0; i < 6; i++) {
    const z = -0.5 + i * 0.3;
    const y = 1.06 + i * 0.032 + (i > 3 ? 0.06 : 0);
    const w = 0.26 + Math.sin((i / 5) * Math.PI) * 0.14;
    const plate = new THREE.BoxGeometry(w * 2, 0.08, 0.26);
    plate.rotateX(-0.08);
    plate.translate(0, y, z);
    hornParts.push(makeSkinnedGeometry(plate, torsoWeight));
  }

  // Neck
  scaleParts.push(
    makeSkinnedGeometry(
      makeTubeBetween(
        [
          [0, 1.72, 1.05],
          [0, 1.92, 1.34],
          [0, 2.26, 1.72],
          [0, 2.48, 2.08],
        ],
        [0.31, 0.26, 0.23, 0.21],
        10,
        14
      ),
      neckWeight
    )
  );

  // Tail
  scaleParts.push(
    makeSkinnedGeometry(
      makeTubeBetween(
        [
          [0, 1.36, -0.68],
          [0, 1.3, -1.05],
          [0, 1.08, -1.68],
          [0, 0.82, -2.35],
          [0, 0.54, -3.05],
          [0, 0.38, -3.55],
        ],
        [0.32, 0.27, 0.21, 0.15, 0.09, 0.04],
        10,
        20
      ),
      tailWeight
    )
  );

  // Tail spade (diamond blade tip)
  const spade = new THREE.ConeGeometry(0.18, 0.58, 4);
  spade.scale(1.15, 1, 0.28);
  spade.rotateX(-Math.PI / 2 - 0.3);
  spade.translate(0, 0.34, -3.72);
  hornParts.push(makeSkinnedGeometry(spade, solidBone('Tail_4')));

  // Dorsal spine ridges along back, neck, and tail
  const crestPoints: Array<{ pos: [number, number, number]; scale: number; bone: WeightFn }> = [
    { pos: [0, 2.52, 1.88], scale: 0.9, bone: solidBone('Neck_2') },
    { pos: [0, 2.26, 1.54], scale: 1.0, bone: solidBone('Neck_1') },
    { pos: [0, 2.08, 1.15], scale: 1.25, bone: solidBone('Chest') },
    { pos: [0, 2.1, 0.72], scale: 1.35, bone: solidBone('Chest') },
    { pos: [0, 1.98, 0.28], scale: 1.2, bone: solidBone('Spine') },
    { pos: [0, 1.88, -0.18], scale: 1.1, bone: solidBone('Pelvis') },
    { pos: [0, 1.72, -0.68], scale: 0.95, bone: solidBone('Pelvis') },
    { pos: [0, 1.54, -1.16], scale: 0.85, bone: solidBone('Tail_1') },
    { pos: [0, 1.32, -1.68], scale: 0.75, bone: solidBone('Tail_2') },
    { pos: [0, 1.04, -2.28], scale: 0.65, bone: solidBone('Tail_3') },
    { pos: [0, 0.76, -2.88], scale: 0.52, bone: solidBone('Tail_4') },
  ];
  for (const c of crestPoints) {
    const spike = new THREE.ConeGeometry(0.065 * c.scale, 0.34 * c.scale, 5);
    spike.rotateX(-0.42);
    spike.translate(c.pos[0], c.pos[1] + 0.08 * c.scale, c.pos[2]);
    hornParts.push(makeSkinnedGeometry(spike, c.bone));
  }

  // Head & sculpted snout
  const cranium = new THREE.BoxGeometry(0.46, 0.34, 0.56);
  cranium.translate(0, 2.52, 2.2);
  scaleParts.push(makeSkinnedGeometry(cranium, solidBone('Head')));

  const snout = new THREE.CylinderGeometry(0.125, 0.22, 0.64, 6);
  snout.scale(1.12, 1, 0.86);
  snout.rotateX(Math.PI / 2 + 0.04);
  snout.translate(0, 2.49, 2.66);
  scaleParts.push(makeSkinnedGeometry(snout, solidBone('Head')));

  // Brow ridges
  for (const sign of [-1, 1]) {
    const brow = new THREE.BoxGeometry(0.12, 0.07, 0.36);
    brow.rotateY(sign * 0.14);
    brow.rotateX(-0.12);
    brow.translate(sign * 0.18, 2.67, 2.3);
    hornParts.push(makeSkinnedGeometry(brow, solidBone('Head')));

    // Eyes
    const eye = new THREE.SphereGeometry(0.052, 8, 8);
    eye.translate(sign * 0.21, 2.57, 2.34);
    eyeParts.push(makeSkinnedGeometry(eye, solidBone('Head')));

    // Swept curved horns
    const horn = makeTubeBetween(
      [
        [sign * 0.16, 2.66, 2.1],
        [sign * 0.28, 2.86, 1.84],
        [sign * 0.34, 2.98, 1.5],
        [sign * 0.29, 3.06, 1.24],
      ],
      [0.075, 0.058, 0.036, 0.012],
      7,
      10
    );
    hornParts.push(makeSkinnedGeometry(horn, solidBone('Head')));

    // Cheek spines
    const cheek = new THREE.ConeGeometry(0.045, 0.26, 5);
    cheek.rotateX(-Math.PI * 0.56);
    cheek.rotateZ(-sign * 0.28);
    cheek.translate(sign * 0.26, 2.46, 2.02);
    hornParts.push(makeSkinnedGeometry(cheek, solidBone('Head')));
  }

  // Articulated Lower Jaw (hinged cleanly inside the skull underside)
  const jaw = new THREE.BoxGeometry(0.32, 0.11, 0.62);
  jaw.translate(0, 2.35, 2.52);
  scaleParts.push(makeSkinnedGeometry(jaw, solidBone('Jaw')));

  const chinSpike = new THREE.ConeGeometry(0.045, 0.2, 5);
  chinSpike.rotateX(Math.PI * 0.65);
  chinSpike.translate(0, 2.29, 2.38);
  hornParts.push(makeSkinnedGeometry(chinSpike, solidBone('Jaw')));

  // Four sculpted grounded legs (front & back pairs, feet flush at y = 0)
  const legDefs: Array<{ x: number; z: number; bone: string; isBack: boolean }> = [
    { x: 0.44, z: 0.86, bone: 'LegFL', isBack: false },
    { x: -0.44, z: 0.86, bone: 'LegFR', isBack: false },
    { x: 0.46, z: -0.34, bone: 'LegBL', isBack: true },
    { x: -0.46, z: -0.34, bone: 'LegBR', isBack: true },
  ];

  for (const leg of legDefs) {
    const sign = Math.sign(leg.x);
    const legGeo = makeTubeBetween(
      leg.isBack
        ? [
            [leg.x - sign * 0.14, 1.44, leg.z + 0.04],
            [leg.x + sign * 0.08, 0.94, leg.z + 0.12],
            [leg.x + sign * 0.08, 0.46, leg.z - 0.14],
            [leg.x + sign * 0.08, 0.1, leg.z + 0.08],
          ]
        : [
            [leg.x - sign * 0.14, 1.5, leg.z],
            [leg.x + sign * 0.08, 0.92, leg.z - 0.12],
            [leg.x + sign * 0.08, 0.44, leg.z + 0.06],
            [leg.x + sign * 0.08, 0.1, leg.z + 0.1],
          ],
      leg.isBack ? [0.22, 0.17, 0.11, 0.13] : [0.19, 0.14, 0.1, 0.12],
      8,
      12
    );
    scaleParts.push(makeSkinnedGeometry(legGeo, solidBone(leg.bone)));

    // Grounded paw pad flush at y = 0
    const paw = new THREE.BoxGeometry(0.24, 0.12, 0.34);
    paw.translate(leg.x + sign * 0.08, 0.06, leg.z + 0.16);
    scaleParts.push(makeSkinnedGeometry(paw, solidBone(leg.bone)));

    // Three talons per foot
    for (const tx of [-0.08, 0, 0.08]) {
      const talon = new THREE.ConeGeometry(0.032, 0.18, 5);
      talon.rotateX(Math.PI / 2 + 0.12);
      talon.translate(leg.x + sign * 0.08 + tx, 0.045, leg.z + 0.36);
      hornParts.push(makeSkinnedGeometry(talon, solidBone(leg.bone)));
    }
  }

  // Articulated Wings (Left & Right)
  for (const side of ['L', 'R'] as const) {
    const sign = side === 'L' ? 1 : -1;
    const wf = wingWeight(side);
    const sh: [number, number, number] = [sign * 0.46, 1.88, 0.72];
    const el: [number, number, number] = [sign * 1.72, 2.38, 0.42];
    const tip: [number, number, number] = [sign * 3.55, 2.52, -0.28];
    const mid1: [number, number, number] = [sign * 2.7, 2.15, -0.95];
    const mid2: [number, number, number] = [sign * 1.85, 1.9, -1.15];
    const rootBack: [number, number, number] = [sign * 0.42, 1.56, -0.25];
    const elbowBack: [number, number, number] = [sign * 1.15, 1.86, -0.68];

    // Main leading wing spar
    scaleParts.push(
      makeSkinnedGeometry(
        makeTubeBetween(
          [
            [sign * 0.36, 1.82, 0.74],
            sh,
            el,
            tip,
          ],
          [0.14, 0.12, 0.085, 0.03],
          7,
          14
        ),
        wf
      )
    );

    // Secondary wing finger ribs
    scaleParts.push(
      makeSkinnedGeometry(makeTubeBetween([el, mid1], [0.055, 0.018], 6, 8), wf)
    );
    scaleParts.push(
      makeSkinnedGeometry(makeTubeBetween([el, mid2], [0.05, 0.016], 6, 8), wf)
    );

    // Wing thumb claw at elbow
    const wclaw = new THREE.ConeGeometry(0.05, 0.28, 5);
    wclaw.rotateX(Math.PI / 2 - 0.35);
    wclaw.rotateZ(-sign * 0.2);
    wclaw.translate(el[0], el[1] + 0.08, el[2] + 0.14);
    hornParts.push(makeSkinnedGeometry(wclaw, solidBone(side === 'L' ? 'WingL_Elbow' : 'WingR_Elbow')));

    // Wing membrane panels
    const panelList: Array<[[number, number, number], [number, number, number], [number, number, number]]> = [
      [sh, el, elbowBack],
      [sh, elbowBack, rootBack],
      [el, mid2, elbowBack],
      [el, mid1, mid2],
      [el, tip, mid1],
    ];
    for (const [a, b, c] of panelList) {
      membraneParts.push(makeSkinnedGeometry(makeWingTriangle(a, b, c), wf));
    }
  }

  // PBR Materials with clear roughness & metalness contrast
  const { bumpMap, roughnessMap } = createScaleTextures();

  const scaleMat = new THREE.MeshStandardMaterial({
    color: 0x3a4350,
    roughness: 0.74,
    metalness: 0.2,
    bumpMap,
    bumpScale: 0.035,
    roughnessMap,
    envMapIntensity: 0.9,
  });

  const hornMat = new THREE.MeshStandardMaterial({
    color: 0xd6c3a1,
    roughness: 0.42,
    metalness: 0.26,
    envMapIntensity: 1.0,
  });

  const membraneMat = new THREE.MeshStandardMaterial({
    color: 0x6b3a2e,
    roughness: 0.68,
    metalness: 0.05,
    side: THREE.DoubleSide,
    envMapIntensity: 0.65,
  });

  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.95,
    roughness: 0.15,
    metalness: 0.1,
  });

  const meshes: THREE.SkinnedMesh[] = [];
  const specs: Array<{ name: string; geo: THREE.BufferGeometry; mat: THREE.Material }> = [
    { name: 'Dragon_Scales', geo: mergeSkinnedParts(scaleParts), mat: scaleMat },
    { name: 'Dragon_Horns_Plates', geo: mergeSkinnedParts(hornParts), mat: hornMat },
    { name: 'Dragon_Wing_Membranes', geo: mergeSkinnedParts(membraneParts), mat: membraneMat },
    { name: 'Dragon_Eyes', geo: mergeSkinnedParts(eyeParts), mat: eyeMat },
  ];

  // Update bone world matrices BEFORE computing bind inverses inside Skeleton/bind!
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  for (const s of specs) {
    const sm = new THREE.SkinnedMesh(s.geo, s.mat);
    sm.name = s.name;
    sm.castShadow = true;
    sm.receiveShadow = true;
    sm.frustumCulled = false;
    sm.bind(skeleton);
    root.add(sm);
    meshes.push(sm);
  }
  const animations = createAnimations(boneMap);

  const dispose = () => {
    for (const m of meshes) {
      m.geometry.dispose();
    }
    scaleMat.dispose();
    hornMat.dispose();
    membraneMat.dispose();
    eyeMat.dispose();
    bumpMap.dispose();
    roughnessMap.dispose();
  };

  return { root, animations, dispose };
}
