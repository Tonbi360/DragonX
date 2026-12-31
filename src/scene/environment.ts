import * as THREE from 'three';
import type { WorldPreset } from './rigTypes';

interface PresetColors {
  skyTop: number;
  skyHorizon: number;
  skyBottom: number;
  fog: number;
  fogDensity: number;
  groundColor: number;
  gridMajor: string;
  gridMinor: string;
  gridRing: string;
  keyColor: number;
  keyIntensity: number;
  keyPos: [number, number, number];
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  rimColor: number;
  rimIntensity: number;
  shadowOpacity: number;
}

const WORLD_PRESETS: Record<WorldPreset, PresetColors> = {
  daylight: {
    skyTop: 0x5c85b8,
    skyHorizon: 0xdbe5ee,
    skyBottom: 0xc2cbd4,
    fog: 0xdbe5ee,
    fogDensity: 0.0052,
    groundColor: 0xc9cfd6,
    gridMajor: 'rgba(30, 41, 59, 0.28)',
    gridMinor: 'rgba(30, 41, 59, 0.11)',
    gridRing: 'rgba(180, 83, 9, 0.34)',
    keyColor: 0xfff3df,
    keyIntensity: 2.35,
    keyPos: [18, 28, 22],
    hemiSky: 0xcce0f8,
    hemiGround: 0x7c828a,
    hemiIntensity: 1.05,
    rimColor: 0xaad0ff,
    rimIntensity: 0.75,
    shadowOpacity: 0.42,
  },
  dusk: {
    skyTop: 0x1a2640,
    skyHorizon: 0xd68c5e,
    skyBottom: 0x262936,
    fog: 0xa6735a,
    fogDensity: 0.006,
    groundColor: 0x2c303a,
    gridMajor: 'rgba(245, 222, 195, 0.2)',
    gridMinor: 'rgba(245, 222, 195, 0.07)',
    gridRing: 'rgba(245, 158, 11, 0.38)',
    keyColor: 0xffb36c,
    keyIntensity: 2.6,
    keyPos: [-24, 14, 22],
    hemiSky: 0x6277a8,
    hemiGround: 0x2b2421,
    hemiIntensity: 0.85,
    rimColor: 0xffc68f,
    rimIntensity: 0.95,
    shadowOpacity: 0.5,
  },
  studio: {
    skyTop: 0x1c2128,
    skyHorizon: 0x2c333d,
    skyBottom: 0x1a1e24,
    fog: 0x282e37,
    fogDensity: 0.0075,
    groundColor: 0x242a32,
    gridMajor: 'rgba(226, 232, 240, 0.16)',
    gridMinor: 'rgba(226, 232, 240, 0.055)',
    gridRing: 'rgba(245, 158, 11, 0.35)',
    keyColor: 0xfff8ee,
    keyIntensity: 2.25,
    keyPos: [16, 22, 18],
    hemiSky: 0xc2d1e5,
    hemiGround: 0x2a2f36,
    hemiIntensity: 0.95,
    rimColor: 0x93c5fd,
    rimIntensity: 0.85,
    shadowOpacity: 0.55,
  },
};

function createGridTexture(
  majorColor: string,
  minorColor: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // Minor 1m grid lines (10 cells per 10m tile)
  ctx.strokeStyle = minorColor;
  ctx.lineWidth = 1.5;
  const step = size / 10;
  for (let i = 1; i < 10; i++) {
    const p = i * step;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  // Major 10m border lines
  ctx.strokeStyle = majorColor;
  ctx.lineWidth = 3;
  ctx.strokeRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(60, 60);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.5, 'rgba(0, 0, 0, 0.28)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

export interface OpenWorldHandle {
  group: THREE.Group;
  keyLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  rimLight: THREE.DirectionalLight;
  contactShadow: THREE.Mesh;
  applyPreset: (preset: WorldPreset) => void;
  setGridVisible: (visible: boolean) => void;
  setAxesVisible: (visible: boolean) => void;
  updateContactShadow: (x: number, y: number, z: number, spanRadius: number) => void;
  dispose: () => void;
}

export function createOpenWorld(
  scene: THREE.Scene,
  maxAnisotropy: number,
  initialPreset: WorldPreset
): OpenWorldHandle {
  const group = new THREE.Group();
  group.name = 'OpenWorld_Yard';

  // Procedural sky gradient dome
  const skyUniforms = {
    uTop: { value: new THREE.Color(WORLD_PRESETS[initialPreset].skyTop) },
    uHorizon: { value: new THREE.Color(WORLD_PRESETS[initialPreset].skyHorizon) },
    uBottom: { value: new THREE.Color(WORLD_PRESETS[initialPreset].skyBottom) },
  };
  const skyGeo = new THREE.SphereGeometry(380, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTop;
      uniform vec3 uHorizon;
      uniform vec3 uBottom;
      varying vec3 vWorldDir;
      void main() {
        float h = vWorldDir.y;
        vec3 col = h >= 0.0
          ? mix(uHorizon, uTop, pow(clamp(h, 0.0, 1.0), 0.55))
          : mix(uHorizon, uBottom, pow(clamp(-h, 0.0, 1.0), 0.45));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.name = 'SkyDome';
  group.add(skyDome);

  // Vast flat open ground plane (600m x 600m, fades seamlessly into horizon fog)
  const groundGeo = new THREE.PlaneGeometry(600, 600);
  groundGeo.rotateX(-Math.PI / 2);
  const groundMat = new THREE.MeshStandardMaterial({
    color: WORLD_PRESETS[initialPreset].groundColor,
    roughness: 0.96,
    metalness: 0.02,
    envMapIntensity: 0.35,
  });
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.receiveShadow = true;
  groundMesh.name = 'GroundPlane';
  group.add(groundMesh);

  // Crisp calibrated grid overlay offset slightly above ground to prevent z-fighting
  const gridGeo = new THREE.PlaneGeometry(600, 600);
  gridGeo.rotateX(-Math.PI / 2);
  let gridTex = createGridTexture(
    WORLD_PRESETS[initialPreset].gridMajor,
    WORLD_PRESETS[initialPreset].gridMinor,
    maxAnisotropy
  );
  const gridMat = new THREE.MeshBasicMaterial({
    map: gridTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const gridMesh = new THREE.Mesh(gridGeo, gridMat);
  gridMesh.position.y = 0.012;
  gridMesh.name = 'CalibratedGrid';
  group.add(gridMesh);

  // Subtle concentric distance rings (5m, 15m, 35m) to give effortless scale in empty space
  const ringsGroup = new THREE.Group();
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xb45309,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  const ringGeos: THREE.BufferGeometry[] = [];
  for (const r of [5, 15, 35]) {
    const rg = new THREE.RingGeometry(r - 0.045, r + 0.045, 72);
    rg.rotateX(-Math.PI / 2);
    ringGeos.push(rg);
    const rm = new THREE.Mesh(rg, ringMat);
    rm.position.y = 0.018;
    ringsGroup.add(rm);
  }
  group.add(ringsGroup);

  // Origin axes (compact subtle reference lines at world origin)
  const axesHelper = new THREE.AxesHelper(1.6);
  axesHelper.position.y = 0.024;
  (axesHelper.material as THREE.Material).transparent = true;
  (axesHelper.material as THREE.Material).opacity = 0.55;
  group.add(axesHelper);

  // Soft contact shadow disc that tracks the dragon on the ground
  const shadowTex = createContactShadowTexture();
  const shadowGeo = new THREE.CircleGeometry(1, 32);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: WORLD_PRESETS[initialPreset].shadowOpacity,
    depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.022;
  contactShadow.name = 'ContactShadow';
  group.add(contactShadow);

  // Studio 3-point warm/cool outdoor rig
  const keyLight = new THREE.DirectionalLight(0xfff3df, 2.35);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 4;
  keyLight.shadow.camera.far = 90;
  const d = 14;
  keyLight.shadow.camera.left = -d;
  keyLight.shadow.camera.right = d;
  keyLight.shadow.camera.top = d;
  keyLight.shadow.camera.bottom = -d;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.02;
  scene.add(keyLight);
  scene.add(keyLight.target);

  const hemiLight = new THREE.HemisphereLight(0xcce0f8, 0x7c828a, 1.05);
  scene.add(hemiLight);

  const rimLight = new THREE.DirectionalLight(0xaad0ff, 0.75);
  rimLight.position.set(-16, 12, -20);
  scene.add(rimLight);

  scene.add(group);

  let currentPreset = initialPreset;
  let baseShadowOpacity = WORLD_PRESETS[initialPreset].shadowOpacity;

  const applyPreset = (preset: WorldPreset) => {
    currentPreset = preset;
    const p = WORLD_PRESETS[preset];
    skyUniforms.uTop.value.setHex(p.skyTop);
    skyUniforms.uHorizon.value.setHex(p.skyHorizon);
    skyUniforms.uBottom.value.setHex(p.skyBottom);

    scene.background = new THREE.Color(p.fog);
    scene.fog = new THREE.FogExp2(p.fog, p.fogDensity);

    groundMat.color.setHex(p.groundColor);
    const nextTex = createGridTexture(p.gridMajor, p.gridMinor, maxAnisotropy);
    gridMat.map = nextTex;
    gridMat.needsUpdate = true;
    gridTex.dispose();
    gridTex = nextTex;

    ringMat.color.set(preset === 'daylight' ? 0xb45309 : 0xf59e0b);
    ringMat.opacity = preset === 'daylight' ? 0.28 : 0.34;

    keyLight.color.setHex(p.keyColor);
    keyLight.intensity = p.keyIntensity;
    keyLight.position.set(p.keyPos[0], p.keyPos[1], p.keyPos[2]);

    hemiLight.color.setHex(p.hemiSky);
    hemiLight.groundColor.setHex(p.hemiGround);
    hemiLight.intensity = p.hemiIntensity;

    rimLight.color.setHex(p.rimColor);
    rimLight.intensity = p.rimIntensity;

    baseShadowOpacity = p.shadowOpacity;
    shadowMat.opacity = baseShadowOpacity;
  };

  applyPreset(initialPreset);

  const setGridVisible = (visible: boolean) => {
    gridMesh.visible = visible;
    ringsGroup.visible = visible;
  };

  const setAxesVisible = (visible: boolean) => {
    axesHelper.visible = visible;
  };

  const updateContactShadow = (x: number, y: number, z: number, spanRadius: number) => {
    contactShadow.position.set(x, 0.022, z);
    const altScale = 1 + Math.min(y, 40) * 0.035;
    const r = Math.max(1.2, spanRadius * 0.72) * altScale;
    contactShadow.scale.set(r, 1, r);
    const fade = Math.max(0.14, 1 - y * 0.028);
    shadowMat.opacity = baseShadowOpacity * fade;

    // Keep shadow frustum centered near the dragon so shadows stay crisp when roaming
    const p = WORLD_PRESETS[currentPreset];
    keyLight.position.set(x + p.keyPos[0], p.keyPos[1], z + p.keyPos[2]);
    keyLight.target.position.set(x, 0, z);
    keyLight.target.updateMatrixWorld();
  };

  const dispose = () => {
    skyGeo.dispose();
    skyMat.dispose();
    groundGeo.dispose();
    groundMat.dispose();
    gridGeo.dispose();
    gridMat.dispose();
    gridTex.dispose();
    ringGeos.forEach((g) => g.dispose());
    ringMat.dispose();
    shadowGeo.dispose();
    shadowMat.dispose();
    shadowTex.dispose();
    scene.remove(group);
    scene.remove(keyLight);
    scene.remove(keyLight.target);
    scene.remove(hemiLight);
    scene.remove(rimLight);
  };

  return {
    group,
    keyLight,
    hemiLight,
    rimLight,
    contactShadow,
    applyPreset,
    setGridVisible,
    setAxesVisible,
    updateContactShadow,
    dispose,
  };
}
