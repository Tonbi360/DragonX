import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createDemoDragon } from './demoDragon';
import { createOpenWorld, type OpenWorldHandle } from './environment';
import {
  classifyRigStatus,
  computeNormalizedFitScale,
  createInitialRoamState,
  dampAngle,
  dampValue,
  degToRad,
  describeGltfLoadError,
  detectModelForwardYawDeg,
  matchAnimationClipIndex,
  radToDeg,
  stepRoamState,
} from './rigMath';
import type {
  AnimationState,
  AppMode,
  BoneInfo,
  BoneRotationDeg,
  CameraPreset,
  ClipInfo,
  RigReport,
  RoamState,
  RoamTelemetry,
  ViewOptions,
  VirtualRoamInput,
  WorldPreset,
} from './rigTypes';

export interface EngineCallbacks {
  onReportChange: (report: RigReport) => void;
  onAnimStateChange: (state: AnimationState) => void;
  onRoamTelemetry: (telemetry: RoamTelemetry) => void;
  onContextLost: (lost: boolean) => void;
}

interface MaterialBackup {
  mesh: THREE.Mesh;
  material: THREE.Material | THREE.Material[];
}

const DEFAULT_OPTIONS: ViewOptions = {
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

// Reusable scratch objects to prevent per-frame GC allocation
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _vecForward = new THREE.Vector3();
const _vecUp = new THREE.Vector3();
const _vecRight = new THREE.Vector3();
const _vecPivot0 = new THREE.Vector3();
const _vecPivotNow = new THREE.Vector3();
const _vecTarget0 = new THREE.Vector3();
const _vecWork = new THREE.Vector3();
const _quatA = new THREE.Quaternion();
const _quatB = new THREE.Quaternion();
const _quatPivot0 = new THREE.Quaternion();
const _quatPivotNow = new THREE.Quaternion();
const _quatDelta = new THREE.Quaternion();
const _eulerA = new THREE.Euler();
const _mat4 = new THREE.Matrix4();
const _colorDefault = new THREE.Color(0xf59e0b);
const _colorSelected = new THREE.Color(0x22d3ee);
const _colorDim = new THREE.Color(0x94a3b8);

interface ProceduralLimb {
  upper: THREE.Bone;
  lower: THREE.Bone | null;
  detachedFoot: THREE.Bone | null;
  side: 1 | -1;
}

interface ProceduralBoneRig {
  wingUpper: Array<{ bone: THREE.Bone; side: 1 | -1 }>;
  wingFore: Array<{ bone: THREE.Bone; side: 1 | -1 }>;
  wingDetachedHands: Array<{ bone: THREE.Bone; shoulder: THREE.Bone; side: 1 | -1 }>;
  frontLegs: ProceduralLimb[];
  backLegs: ProceduralLimb[];
  spine: THREE.Bone[];
  neck: THREE.Bone[];
  jaw: THREE.Bone[];
  tail: THREE.Bone[];
}

function createEmptyProceduralRig(): ProceduralBoneRig {
  return {
    wingUpper: [],
    wingFore: [],
    wingDetachedHands: [],
    frontLegs: [],
    backLegs: [],
    spine: [],
    neck: [],
    jaw: [],
    tail: [],
  };
}

function detectBoneSide(name: string, worldX: number): 1 | -1 {
  if (/(\.l|[_-]l|wingl|arml|handl|shoulderl|elbowl|wristl|hipl|thighl|legl|anklel|frontl|backl|footl|left)(?=[_0-9]|$)/i.test(name)) {
    return 1;
  }
  if (/(\.r|[_-]r|wingr|armr|handr|shoulderr|elbowr|wristr|hipr|thighr|legr|ankler|frontr|backr|footr|right)(?=[_0-9]|$)/i.test(name)) {
    return -1;
  }
  return worldX >= 0 ? 1 : -1;
}

function extractSegmentOrder(name: string): number {
  const m = name.match(/(?:tail|neck|spine)\s*[_.-]?\s*(\d+)/i);
  if (m) return parseInt(m[1], 10);
  if (/pelvis|hips|root/i.test(name)) return 0;
  if (/chest|thorax/i.test(name)) return 99;
  if (/head|skull/i.test(name)) return 100;
  return 50;
}

function isDescendantOf(child: THREE.Object3D, ancestor: THREE.Object3D): boolean {
  let p: THREE.Object3D | null = child.parent;
  while (p) {
    if (p === ancestor) return true;
    p = p.parent;
  }
  return false;
}

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class DragonEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private world: OpenWorldHandle;
  private isSoftwareGl: boolean;

  private actorGroup: THREE.Group;
  private modelPivot: THREE.Group;
  private modelFacingGroup: THREE.Group;
  private currentModelRoot: THREE.Object3D | null = null;
  private currentModelDispose: (() => void) | null = null;

  private skeletonHelper: THREE.SkeletonHelper | null = null;
  private jointMarkers: THREE.InstancedMesh | null = null;
  private jointGeo: THREE.SphereGeometry;
  private jointMat: THREE.MeshBasicMaterial;
  private xrayMat: THREE.MeshStandardMaterial;
  private wireMat: THREE.MeshBasicMaterial;
  private materialBackups: MaterialBackup[] = [];

  private bones: THREE.Bone[] = [];
  private boneRestQuats: Map<string, THREE.Quaternion> = new Map();
  private boneOffsets: Map<number, BoneRotationDeg> = new Map();
  private selectedBoneIndex = -1;
  private flexActive = false;
  private flexElapsed = 0;

  // Procedural wing/limb/spine/tail/neck animation cache for rigged dragons with static (0s) clips
  private proceduralPhase = 0;
  private walkPhase = 0;
  private breathPhase = 0;
  private smoothedFlapAmp = 0;
  private proceduralHeaveY = 0;
  private staticPoseBaseQuats: Map<string, THREE.Quaternion> = new Map();
  private staticPoseBasePositions: Map<string, THREE.Vector3> = new Map();
  private proceduralBones: ProceduralBoneRig = createEmptyProceduralRig();

  private mixer: THREE.AnimationMixer | null = null;
  private clips: THREE.AnimationClip[] = [];
  private clipInfos: ClipInfo[] = [];
  private activeAction: THREE.AnimationAction | null = null;
  private animState: AnimationState = {
    activeClipIndex: -1,
    isPlaying: false,
    speed: 1,
    loop: true,
    currentTime: 0,
    duration: 0,
  };

  private report: RigReport | null = null;
  private autoFitScale = 1;
  private groundOffsetY = 0;
  private modelSpanRadius = 3;
  private options: ViewOptions = { ...DEFAULT_OPTIONS };
  private mode: AppMode = 'inspect';

  // Camera smooth transition state
  private camTransition: {
    targetPos: THREE.Vector3;
    targetLook: THREE.Vector3;
  } | null = null;

  // Roam state & input
  private roamState: RoamState = createInitialRoamState();
  private roamCameraYaw = Math.PI; // Start looking at dragon from front-quarter
  private roamCameraPitch = 0.24;
  private roamCameraDist = 11.5;
  private roamDragging = false;
  private activeDragPointerId: number | null = null;
  private lastDragX = 0;
  private lastDragY = 0;
  private keys = new Set<string>();
  private virtualInput: VirtualRoamInput = { x: 0, y: 0, up: false, down: false, sprint: false };
  private lastRoamAutoClip = -1;

  // Loop & timing
  private frameId = 0;
  private disposed = false;
  private clock = new THREE.Clock();
  private lastAnimEmit = 0;
  private lastRoamEmit = 0;
  private resizeObserver: ResizeObserver;
  private gltfLoader = new GLTFLoader();

  // Bound event listeners
  private onKeyDownBound: (e: KeyboardEvent) => void;
  private onKeyUpBound: (e: KeyboardEvent) => void;
  private onPointerDownBound: (e: PointerEvent) => void;
  private onPointerMoveBound: (e: PointerEvent) => void;
  private onPointerUpBound: (e: PointerEvent) => void;
  private onWheelBound: (e: WheelEvent) => void;
  private onContextLostBound: (e: Event) => void;
  private onContextRestoredBound: () => void;

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    // Mandatory studio environment map for PBR reflections on every device
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 700);
    this.camera.position.set(6.8, 4.2, 7.6);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.065;
    this.controls.minDistance = 1.2;
    this.controls.maxDistance = 85;
    this.controls.maxPolarAngle = Math.PI * 0.492;
    this.controls.target.set(0, 1.5, 0);
    this.controls.addEventListener('start', () => {
      this.camTransition = null;
    });

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.world = createOpenWorld(this.scene, maxAniso, this.options.worldPreset);
    this.world.setAxesVisible(this.options.showAxes);

    this.actorGroup = new THREE.Group();
    this.actorGroup.name = 'ActorRoot';
    this.scene.add(this.actorGroup);

    this.modelPivot = new THREE.Group();
    this.modelPivot.name = 'ModelPivot';
    this.actorGroup.add(this.modelPivot);

    this.modelFacingGroup = new THREE.Group();
    this.modelFacingGroup.name = 'ModelFacingGroup';
    this.modelPivot.add(this.modelFacingGroup);

    // Inspection helper materials
    this.jointGeo = new THREE.SphereGeometry(0.052, 8, 8);
    this.jointMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      opacity: 0.92,
    });
    this.xrayMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.6,
      metalness: 0.1,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.wireMat = new THREE.MeshBasicMaterial({
      color: 0x1e293b,
      wireframe: true,
    });

    // Resize observer
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    // Listeners
    this.onKeyDownBound = (e) => this.handleKeyDown(e);
    this.onKeyUpBound = (e) => this.handleKeyUp(e);
    this.onPointerDownBound = (e) => this.handlePointerDown(e);
    this.onPointerMoveBound = (e) => this.handlePointerMove(e);
    this.onPointerUpBound = (e) => {
      if (this.activeDragPointerId === e.pointerId) {
        this.roamDragging = false;
        this.activeDragPointerId = null;
      }
    };
    this.onWheelBound = (e) => this.handleWheel(e);
    this.onContextLostBound = (e) => {
      e.preventDefault();
      this.callbacks.onContextLost(true);
    };
    this.onContextRestoredBound = () => {
      this.callbacks.onContextLost(false);
    };

    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDownBound);
    window.addEventListener('pointermove', this.onPointerMoveBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    this.renderer.domElement.addEventListener('wheel', this.onWheelBound, { passive: true });
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLostBound);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestoredBound);

    // Load the built-in rigged demo dragon immediately
    this.loadDemoDragon();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Start paced render loop
    this.clock.getDelta();
    this.renderFrame();
    this.scheduleNextTick();
  }

  private scheduleNextTick(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (this.disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
          if (state === gl.UNSIGNALED) {
            this.frameId = window.setTimeout(poll, 6);
          } else {
            if (sync) gl.deleteSync(sync);
            this.frameId = window.setTimeout(() => {
              this.tick();
            }, 80);
          }
        };
        this.frameId = window.setTimeout(poll, 6);
      } else {
        this.frameId = window.setTimeout(() => this.tick(), 90);
      }
    } else {
      this.frameId = window.requestAnimationFrame(() => this.tick());
    }
  }

  private tick(): void {
    if (this.disposed) return;
    const dt = Math.min(this.clock.getDelta(), 0.08);
    const now = performance.now();

    // Advance animation mixer
    const isStaticClip = !this.activeAction || this.animState.duration < 0.05;
    if (this.mixer && this.animState.isPlaying && this.activeAction && !isStaticClip) {
      this.mixer.update(dt * this.animState.speed);
      if (this.animState.duration > 0) {
        const t = this.activeAction.time % this.animState.duration;
        this.animState.currentTime = t < 0 ? t + this.animState.duration : t;
      }
      if (now - this.lastAnimEmit > 140) {
        this.lastAnimEmit = now;
        this.callbacks.onAnimStateChange({ ...this.animState });
      }
    }

    // Bring rigged dragons with single-frame static (0.00s) clips to life procedurally
    if (isStaticClip && (this.mode === 'roam' || this.animState.isPlaying)) {
      this.applyProceduralDragonMotion(dt);
    } else if (Math.abs(this.proceduralHeaveY) > 0.001) {
      this.proceduralHeaveY = dampValue(this.proceduralHeaveY, 0, 8, dt);
      this.modelFacingGroup.position.y = this.proceduralHeaveY;
    }

    // Apply live bone rotation offsets and optional Flex Test oscillation
    if (this.flexActive && this.selectedBoneIndex >= 0 && this.selectedBoneIndex < this.bones.length) {
      this.flexElapsed += dt;
    }
    this.applyBoneOverrides();

    // Advance Roam physics & chase cam OR Inspect orbit controls
    if (this.mode === 'roam') {
      this.updateRoam(dt, now);
    } else {
      if (this.camTransition) {
        const k = 7.5;
        this.camera.position.x = dampValue(this.camera.position.x, this.camTransition.targetPos.x, k, dt);
        this.camera.position.y = dampValue(this.camera.position.y, this.camTransition.targetPos.y, k, dt);
        this.camera.position.z = dampValue(this.camera.position.z, this.camTransition.targetPos.z, k, dt);
        this.controls.target.x = dampValue(this.controls.target.x, this.camTransition.targetLook.x, k, dt);
        this.controls.target.y = dampValue(this.controls.target.y, this.camTransition.targetLook.y, k, dt);
        this.controls.target.z = dampValue(this.controls.target.z, this.camTransition.targetLook.z, k, dt);

        if (
          this.camera.position.distanceTo(this.camTransition.targetPos) < 0.04 &&
          this.controls.target.distanceTo(this.camTransition.targetLook) < 0.04
        ) {
          this.camTransition = null;
        }
      }
      this.controls.update();
    }

    // Update skeleton joint markers AFTER actor transform & pose updates so they never lag
    if (this.jointMarkers && this.jointMarkers.visible) {
      this.updateJointMarkers();
    }

    this.world.updateContactShadow(
      this.roamState.x,
      this.roamState.y,
      this.roamState.z,
      this.modelSpanRadius * this.options.scaleMultiplier
    );

    this.renderFrame();
    this.scheduleNextTick();
  }

  private rotateBoneAroundWorldAxis(bone: THREE.Bone, worldAxis: THREE.Vector3, angle: number): void {
    if (!bone.parent || Math.abs(angle) < 0.0001) return;
    bone.parent.getWorldQuaternion(_quatB).invert();
    _vecC.copy(worldAxis).applyQuaternion(_quatB).normalize();
    _quatA.setFromAxisAngle(_vecC, angle);
    bone.quaternion.premultiply(_quatA);
  }

  private applyProceduralDragonMotion(dt: number): void {
    const {
      wingUpper,
      wingFore,
      wingDetachedHands,
      frontLegs,
      backLegs,
      spine,
      neck,
      jaw,
      tail,
    } = this.proceduralBones;
    if (
      wingUpper.length === 0 &&
      wingFore.length === 0 &&
      wingDetachedHands.length === 0 &&
      frontLegs.length === 0 &&
      backLegs.length === 0 &&
      spine.length === 0 &&
      neck.length === 0 &&
      tail.length === 0
    ) {
      return;
    }

    // Restore exact snapshot of the active pose first so transforms NEVER drift or accumulate
    const baseMap = this.staticPoseBaseQuats.size > 0 ? this.staticPoseBaseQuats : this.boneRestQuats;
    for (const bone of this.bones) {
      const q = baseMap.get(bone.uuid);
      if (q) bone.quaternion.copy(q);
      const p = this.staticPoseBasePositions.get(bone.uuid);
      if (p) bone.position.copy(p);
    }

    this.actorGroup.updateMatrixWorld(true);
    _vecForward.set(0, 0, 1).applyQuaternion(this.actorGroup.quaternion).normalize();
    _vecUp.set(0, 1, 0).applyQuaternion(this.actorGroup.quaternion).normalize();
    _vecRight.set(1, 0, 0).applyQuaternion(this.actorGroup.quaternion).normalize();

    const activeName = this.clipInfos[this.animState.activeClipIndex]?.name ?? '';
    const isAirborneClip = /fly|flap|glide|soar|air/i.test(activeName);
    const isFlyingState = this.roamState.isAirborne || (this.mode !== 'roam' && isAirborneClip);
    const horizSpeed = this.mode === 'roam' ? Math.hypot(this.roamState.vx, this.roamState.vz) : 0;
    const isWalkingState = !isFlyingState && this.mode === 'roam' && horizSpeed > 0.28;
    const animSpeed = Math.max(0.25, this.animState.speed);

    // Independent slow breathing rhythm (never locked to wingbeat metronome)
    this.breathPhase += dt * (isFlyingState ? 2.6 : isWalkingState ? 2.2 : 1.55) * animSpeed;
    const breathWave = Math.sin(this.breathPhase);

    // Capture rest world poses of wing shoulders & detached IK hands BEFORE rotating spine/chest
    const wingSnapshot: Array<{
      pivot0: THREE.Vector3;
      quat0: THREE.Quaternion;
      hand0: THREE.Vector3;
    }> = [];
    for (let i = 0; i < wingDetachedHands.length; i++) {
      const dh = wingDetachedHands[i];
      wingSnapshot.push({
        pivot0: dh.shoulder.getWorldPosition(new THREE.Vector3()),
        quat0: dh.shoulder.getWorldQuaternion(new THREE.Quaternion()),
        hand0: dh.bone.getWorldPosition(new THREE.Vector3()),
      });
    }

    // Capture rest world poses of detached IK feet BEFORE rotating spine/legs
    const captureLegSnap = (legs: ProceduralLimb[]) =>
      legs.map((leg) => ({
        pivot0: leg.upper.getWorldPosition(new THREE.Vector3()),
        foot0: leg.detachedFoot ? leg.detachedFoot.getWorldPosition(new THREE.Vector3()) : null,
      }));
    const frontLegSnap = captureLegSnap(frontLegs);
    const backLegSnap = captureLegSnap(backLegs);

    // Turn look-ahead (negative roll corresponds to left turn -> positive yaw around worldUp)
    const turnLook = this.mode === 'roam' ? THREE.MathUtils.clamp(-this.roamState.roll * 1.15, -0.55, 0.55) : 0;
    const vy = this.mode === 'roam' ? this.roamState.vy : 0;

    let targetHeaveY = 0;

    if (isFlyingState) {
      // Dynamic flight regime: climb (strong deep beat), cruise (steady), dive/descend (graceful glide)
      const isClimbing = vy > 0.55;
      const isGliding = vy < -0.55;
      const targetAmp = isGliding ? 0.08 : isClimbing ? 0.56 : 0.44;
      const targetRate = isGliding ? 2.4 : isClimbing ? 5.3 : 4.2 + Math.min(1.6, this.roamState.speed * 0.08);
      const dihedralBias = isGliding ? 0.26 : isClimbing ? -0.04 : 0.02;

      this.smoothedFlapAmp = dampValue(this.smoothedFlapAmp, targetAmp, 4.5, dt);
      this.proceduralPhase += dt * targetRate * animSpeed;

      // Asymmetric power stroke: faster, harder downstroke + slower graceful upstroke recovery
      const p = this.proceduralPhase;
      const rawBeat = Math.sin(p) + 0.24 * Math.sin(2 * p - 0.65);
      const wingAngle = rawBeat * this.smoothedFlapAmp + dihedralBias;
      const foreWhip = Math.sin(p - 0.72) * (this.smoothedFlapAmp * 0.34);

      // Weighty body heave & pitch counter-synced to the downstroke
      const flapRatio = this.smoothedFlapAmp / 0.44;
      targetHeaveY = -Math.sin(p - 0.45) * 0.17 * flapRatio;

      // Spine breathing & power-stroke flex
      if (spine.length > 0) {
        const chestFlex = (Math.sin(p - 0.25) * 0.048 * flapRatio + breathWave * 0.016) / Math.max(1, spine.length * 0.5);
        for (let i = 0; i < spine.length; i++) {
          this.rotateBoneAroundWorldAxis(spine[i], _vecRight, chestFlex * (0.4 + 0.6 * (i / Math.max(1, spine.length - 1))));
          this.rotateBoneAroundWorldAxis(spine[i], _vecUp, turnLook * 0.045);
        }
        this.actorGroup.updateMatrixWorld(true);
      }

      // Upper wings (symmetric flap around worldForward)
      for (const w of wingUpper) {
        this.rotateBoneAroundWorldAxis(w.bone, _vecForward, w.side * wingAngle);
      }

      // Secondary forearm whip when the hand is properly parented inside the wing chain
      if (wingDetachedHands.length === 0) {
        this.actorGroup.updateMatrixWorld(true);
        for (const w of wingFore) {
          this.rotateBoneAroundWorldAxis(w.bone, _vecForward, w.side * foreWhip);
        }
      }

      // Head & neck look into turns, pitch slightly with climb/dive, counteract wing heave
      if (neck.length > 0) {
        const nCount = Math.max(1, neck.length);
        const climbTilt = THREE.MathUtils.clamp(-vy * 0.032, -0.14, 0.12);
        for (let i = 0; i < neck.length; i++) {
          const t = (i + 1) / nCount;
          const bob = Math.sin(p - 0.55 - i * 0.28) * (0.045 * flapRatio) / nCount;
          const idleDrift = Math.sin(this.breathPhase * 0.61 + i * 0.4) * 0.02 / nCount;
          this.rotateBoneAroundWorldAxis(neck[i], _vecRight, bob + (climbTilt / nCount));
          this.rotateBoneAroundWorldAxis(neck[i], _vecUp, (turnLook * (0.45 + 0.55 * t)) / nCount + idleDrift);
        }
      }

      // Subtle living jaw movement during flight
      if (jaw.length > 0) {
        const jawOpen = Math.max(0, Math.sin(this.breathPhase * 0.72 - 0.5)) * 0.055;
        for (const j of jaw) {
          this.rotateBoneAroundWorldAxis(j, _vecRight, jawOpen);
        }
      }

      // Living 15-segment whip tail: progressive traveling wave + rudder bend opposite the turn
      if (tail.length > 0) {
        const denom = Math.max(1, tail.length - 1);
        for (let i = 0; i < tail.length; i++) {
          const t = i / denom;
          const waveAmp = (0.011 + t * t * 0.055) * (0.65 + 0.35 * flapRatio);
          const yawWave = Math.sin(p * 0.88 - i * 0.42) * waveAmp;
          const pitchWave = Math.cos(p * 0.88 - i * 0.42) * waveAmp * 0.45;
          const rudder = (-turnLook * (0.08 + t * 0.14)) / Math.max(3, tail.length * 0.35);
          this.rotateBoneAroundWorldAxis(tail[i], _vecUp, yawWave + rudder);
          this.rotateBoneAroundWorldAxis(tail[i], _vecRight, pitchWave);
        }
      }
    } else if (isWalkingState) {
      // Grounded quadruped diagonal gait (FL+BR alternate with FR+BL)
      this.smoothedFlapAmp = dampValue(this.smoothedFlapAmp, 0, 5.5, dt);
      const strideStrength = THREE.MathUtils.clamp(horizSpeed / 6.0, 0.25, 1.0);
      this.walkPhase += dt * Math.max(2.2, horizSpeed * 1.18) * animSpeed;
      const wp = this.walkPhase;

      // Double-frequency body weight bob (>= 0 so feet never sink below ground!)
      targetHeaveY = Math.abs(Math.sin(wp)) * 0.048 * strideStrength;

      // Spine lateral sway, subtle roll & breathing
      if (spine.length > 0) {
        for (let i = 0; i < spine.length; i++) {
          const t = i / Math.max(1, spine.length - 1);
          const lateral = Math.sin(wp) * 0.022 * strideStrength * (0.5 + 0.5 * t);
          const rollSway = Math.cos(wp) * 0.024 * strideStrength;
          const breathPitch = breathWave * 0.014;
          this.rotateBoneAroundWorldAxis(spine[i], _vecUp, lateral + turnLook * 0.04);
          this.rotateBoneAroundWorldAxis(spine[i], _vecForward, rollSway);
          this.rotateBoneAroundWorldAxis(spine[i], _vecRight, breathPitch);
        }
        this.actorGroup.updateMatrixWorld(true);
      }

      // Subtle folded-wing jostle reacting to each heavy footstep
      const wingJostle = Math.sin(wp * 2.0 - 0.5) * 0.038 * strideStrength + breathWave * 0.016;
      for (const w of wingUpper) {
        this.rotateBoneAroundWorldAxis(w.bone, _vecForward, w.side * wingJostle);
      }

      // Animate diagonal leg pairs (FL+BR = wp, FR+BL = wp + PI)
      const applyWalkLegs = (
        legs: ProceduralLimb[],
        snaps: Array<{ pivot0: THREE.Vector3; foot0: THREE.Vector3 | null }>,
        isFront: boolean
      ) => {
        for (let i = 0; i < legs.length; i++) {
          const leg = legs[i];
          const phaseOffset = isFront
            ? (leg.side === 1 ? 0 : Math.PI)
            : (leg.side === 1 ? Math.PI : 0);
          const legPhase = wp + phaseOffset;
          const swing = Math.sin(legPhase) * (isFront ? 0.30 : 0.28) * strideStrength;
          // Forward swing occurs where d(swing)/dt = cos(legPhase) > 0; stance stays flat at 0
          const isSwing = Math.max(0, Math.cos(legPhase));
          const kneeBend = isSwing * (isFront ? 0.26 : 0.24) * strideStrength;

          // Negative angle around +X (worldRight) swings a downward leg forward (+Z)
          this.rotateBoneAroundWorldAxis(leg.upper, _vecRight, -swing);
          if (leg.lower) {
            this.rotateBoneAroundWorldAxis(leg.lower, _vecRight, kneeBend);
          }

          // Keep detached IK foot in sync with upper leg swing & lift off ground during swing
          if (leg.detachedFoot && leg.detachedFoot.parent && snaps[i]?.foot0) {
            const snap = snaps[i];
            const legHeight = Math.max(0.25, Math.abs(snap.pivot0.y - snap.foot0!.y));
            const forwardOffset = Math.sin(swing) * legHeight * 0.92;
            const liftOffset = isSwing * legHeight * 0.24 * strideStrength;
            _vecWork.copy(snap.foot0!);
            _vecWork.addScaledVector(_vecForward, forwardOffset);
            _vecWork.addScaledVector(_vecUp, liftOffset);
            // Keep world Y >= baseline foot Y so foot never sinks through the floor
            if (_vecWork.y < snap.foot0!.y) {
              _vecWork.y = snap.foot0!.y;
            }
            leg.detachedFoot.parent.worldToLocal(_vecWork);
            leg.detachedFoot.position.copy(_vecWork);
            this.rotateBoneAroundWorldAxis(leg.detachedFoot, _vecRight, isSwing * 0.16 * strideStrength);
          }
        }
      };

      applyWalkLegs(frontLegs, frontLegSnap, true);
      applyWalkLegs(backLegs, backLegSnap, false);

      // Head counterbalance stride bob + look into turn
      if (neck.length > 0) {
        const nCount = Math.max(1, neck.length);
        for (let i = 0; i < neck.length; i++) {
          const t = (i + 1) / nCount;
          const bob = Math.sin(wp * 2.0 - 0.65 - i * 0.22) * (0.05 * strideStrength) / nCount;
          this.rotateBoneAroundWorldAxis(neck[i], _vecRight, bob);
          this.rotateBoneAroundWorldAxis(neck[i], _vecUp, (turnLook * (0.35 + 0.65 * t)) / nCount);
        }
      }

      // Grounded tail counterbalance wave (mostly horizontal yaw so tip sweeps above ground)
      if (tail.length > 0) {
        const denom = Math.max(1, tail.length - 1);
        for (let i = 0; i < tail.length; i++) {
          const t = i / denom;
          const amp = (0.014 + t * 0.044) * (0.6 + 0.4 * strideStrength);
          const sway = Math.sin(wp - 0.4 - i * 0.36) * amp;
          this.rotateBoneAroundWorldAxis(tail[i], _vecUp, sway);
        }
      }
    } else {
      // Grounded living idle: feet planted solid on y = 0, slow heavy breathing, lazy tail & head drift
      this.smoothedFlapAmp = dampValue(this.smoothedFlapAmp, 0, 5.0, dt);
      this.proceduralPhase += dt * 1.45 * animSpeed;
      targetHeaveY = 0;

      if (spine.length > 0) {
        for (let i = 0; i < spine.length; i++) {
          const weight = 0.35 + 0.65 * (i / Math.max(1, spine.length - 1));
          this.rotateBoneAroundWorldAxis(spine[i], _vecRight, breathWave * 0.022 * weight);
        }
      }

      // Subtle breathing settle on folded wings
      const wingBreath = breathWave * 0.022;
      for (const w of wingUpper) {
        this.rotateBoneAroundWorldAxis(w.bone, _vecForward, w.side * wingBreath);
      }

      // Organic head/neck drift using two non-harmonic frequencies so it never looks robotic
      if (neck.length > 0) {
        const nCount = Math.max(1, neck.length);
        const yawDrift = Math.sin(this.breathPhase * 0.41) * 0.11 + Math.sin(this.breathPhase * 0.27) * 0.05;
        const pitchDrift = breathWave * 0.045 + Math.cos(this.breathPhase * 0.33) * 0.028;
        for (let i = 0; i < neck.length; i++) {
          this.rotateBoneAroundWorldAxis(neck[i], _vecUp, yawDrift / nCount);
          this.rotateBoneAroundWorldAxis(neck[i], _vecRight, pitchDrift / nCount);
        }
      }

      if (jaw.length > 0) {
        const jawPart = Math.max(0, Math.sin(this.breathPhase * 0.55 - 0.8)) * 0.05;
        for (const j of jaw) {
          this.rotateBoneAroundWorldAxis(j, _vecRight, jawPart);
        }
      }

      // Lazy tail sweep (horizontal yaw so it stays clear of the ground plane)
      if (tail.length > 0) {
        const denom = Math.max(1, tail.length - 1);
        for (let i = 0; i < tail.length; i++) {
          const t = i / denom;
          const sway = Math.sin(this.breathPhase * 0.78 - i * 0.44) * (0.006 + t * t * 0.036);
          this.rotateBoneAroundWorldAxis(tail[i], _vecUp, sway);
        }
      }
    }

    // Rigidly re-anchor detached IK wing_hand bones to their shoulder's exact post-spine + flap world transform
    if (wingDetachedHands.length > 0) {
      this.actorGroup.updateMatrixWorld(true);
      for (let i = 0; i < wingDetachedHands.length; i++) {
        const dh = wingDetachedHands[i];
        const snap = wingSnapshot[i];
        if (!dh.bone.parent || !snap) continue;
        dh.shoulder.getWorldPosition(_vecPivotNow);
        dh.shoulder.getWorldQuaternion(_quatPivotNow);
        _quatPivot0.copy(snap.quat0).invert();
        _quatDelta.multiplyQuaternions(_quatPivotNow, _quatPivot0);

        _vecTarget0.copy(snap.hand0).sub(snap.pivot0).applyQuaternion(_quatDelta).add(_vecPivotNow);
        dh.bone.parent.worldToLocal(_vecTarget0);
        dh.bone.position.copy(_vecTarget0);

        // Apply same world rotation delta to the hand's local quaternion
        dh.bone.parent.getWorldQuaternion(_quatA).invert();
        dh.bone.getWorldQuaternion(_quatPivot0);
        _quatPivotNow.multiplyQuaternions(_quatDelta, _quatPivot0);
        dh.bone.quaternion.multiplyQuaternions(_quatA, _quatPivotNow);
      }
    }

    // Smoothly apply body heave (always >= 0 on the ground so the dragon never sinks into the grid)
    this.proceduralHeaveY = dampValue(this.proceduralHeaveY, targetHeaveY, 7.5, dt);
    if (!isFlyingState && this.proceduralHeaveY < 0) {
      this.proceduralHeaveY = 0;
    }
    this.modelFacingGroup.position.y = this.proceduralHeaveY;
  }

  private renderFrame(): void {
    this.renderer.render(this.scene, this.camera);
  }

  private applyBoneOverrides(): void {
    if (this.bones.length === 0) return;

    const hasOffsets = this.boneOffsets.size > 0 || this.flexActive;
    if (!hasOffsets) return;

    for (let i = 0; i < this.bones.length; i++) {
      const bone = this.bones[i];
      const offset = this.boneOffsets.get(i);
      const isFlexTarget = this.flexActive && i === this.selectedBoneIndex;
      if (!offset && !isFlexTarget) continue;

      let ox = offset?.x ?? 0;
      let oy = offset?.y ?? 0;
      let oz = offset?.z ?? 0;

      if (isFlexTarget) {
        const wave = Math.sin(this.flexElapsed * 3.2) * 32;
        ox += wave * 0.65;
        oz += Math.cos(this.flexElapsed * 3.2) * 24;
      }

      _eulerA.set(degToRad(ox), degToRad(oy), degToRad(oz), 'XYZ');
      _quatA.setFromEuler(_eulerA);

      if (this.animState.isPlaying && this.activeAction) {
        // Additive offset on top of active animation frame
        bone.quaternion.multiply(_quatA);
      } else {
        const rest = this.boneRestQuats.get(bone.uuid);
        if (rest) {
          _quatB.copy(rest).multiply(_quatA);
          bone.quaternion.copy(_quatB);
        }
      }
    }
  }

  private updateJointMarkers(): void {
    if (!this.jointMarkers) return;
    this.actorGroup.updateMatrixWorld(true);
    const scaleBase = Math.max(0.45, Math.min(2.2, this.modelSpanRadius * 0.14));
    for (let i = 0; i < this.bones.length; i++) {
      const bone = this.bones[i];
      bone.getWorldPosition(_vecA);
      const isSel = i === this.selectedBoneIndex;
      const s = isSel ? scaleBase * 1.65 : scaleBase * 0.78;
      _vecB.set(s, s, s);
      _quatA.identity();
      _mat4.compose(_vecA, _quatA, _vecB);
      this.jointMarkers.setMatrixAt(i, _mat4);
      this.jointMarkers.setColorAt(i, isSel ? _colorSelected : _colorDefault);
    }
    this.jointMarkers.instanceMatrix.needsUpdate = true;
    if (this.jointMarkers.instanceColor) {
      this.jointMarkers.instanceColor.needsUpdate = true;
    }
  }

  private updateRoam(dt: number, now: number): void {
    const turnInput =
      (this.keys.has('KeyQ') ? 1 : 0) - (this.keys.has('KeyE') ? 1 : 0);
    if (turnInput !== 0) {
      this.roamCameraYaw += turnInput * 1.8 * dt;
    }

    const input = {
      forward: this.keys.has('KeyW') || this.keys.has('ArrowUp'),
      backward: this.keys.has('KeyS') || this.keys.has('ArrowDown'),
      left: this.keys.has('KeyA') || this.keys.has('ArrowLeft'),
      right: this.keys.has('KeyD') || this.keys.has('ArrowRight'),
      up: this.keys.has('Space') || this.virtualInput.up,
      down: this.keys.has('KeyC') || this.keys.has('ControlLeft') || this.virtualInput.down,
      sprint: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.virtualInput.sprint,
      turnLeft: false,
      turnRight: false,
      cameraYaw: this.roamCameraYaw,
      analogX: this.virtualInput.x,
      analogY: this.virtualInput.y,
    };

    this.roamState = stepRoamState(
      this.roamState,
      input,
      dt,
      this.options.roamSpeedMultiplier
    );

    this.actorGroup.position.set(this.roamState.x, this.roamState.y, this.roamState.z);
    this.actorGroup.rotation.set(this.roamState.pitch, this.roamState.yaw, this.roamState.roll, 'YXZ');

    // Auto-select matching animation clip if the model has clips
    if (this.clipInfos.length > 0) {
      const intent = this.roamState.isAirborne
        ? 'fly'
        : this.roamState.isMoving
          ? 'move'
          : 'idle';
      let match = matchAnimationClipIndex(this.clipInfos, intent);
      // When grounded with no dedicated walk clip, return to standing idle pose so procedural walk stays upright
      if (match < 0 && !this.roamState.isAirborne) {
        match = matchAnimationClipIndex(this.clipInfos, 'idle');
      }
      if (match >= 0 && match !== this.lastRoamAutoClip) {
        this.lastRoamAutoClip = match;
        this.playClipInternal(match, true);
      }
    }

    // Gently align chase camera behind the dragon while moving if not manually dragging
    if (!this.roamDragging && this.roamState.isMoving && Math.hypot(this.roamState.vx, this.roamState.vz) > 1.2) {
      const behindYaw = this.roamState.yaw + Math.PI;
      this.roamCameraYaw = dampAngle(this.roamCameraYaw, behindYaw, 1.35, dt);
    }

    // Smooth third-person chase camera framing
    const targetLookY = this.roamState.y + Math.max(1.2, this.modelSpanRadius * 0.45);
    _vecA.set(this.roamState.x, targetLookY, this.roamState.z);

    const cosP = Math.cos(this.roamCameraPitch);
    const sinP = Math.sin(this.roamCameraPitch);
    const portraitBoost =
      this.camera.aspect < 1 ? Math.min(2.05, 1.05 / Math.max(this.camera.aspect, 0.48)) : 1;
    const effectiveDist = this.roamCameraDist * portraitBoost;
    _vecB.set(
      this.roamState.x + Math.sin(this.roamCameraYaw) * cosP * effectiveDist,
      Math.max(0.85, targetLookY + sinP * effectiveDist),
      this.roamState.z + Math.cos(this.roamCameraYaw) * cosP * effectiveDist
    );

    const camK = 7.0;
    this.camera.position.x = dampValue(this.camera.position.x, _vecB.x, camK, dt);
    this.camera.position.y = dampValue(this.camera.position.y, _vecB.y, camK, dt);
    this.camera.position.z = dampValue(this.camera.position.z, _vecB.z, camK, dt);

    _vecC.copy(this.controls.target);
    _vecC.x = dampValue(_vecC.x, _vecA.x, camK + 2, dt);
    _vecC.y = dampValue(_vecC.y, _vecA.y, camK + 2, dt);
    _vecC.z = dampValue(_vecC.z, _vecA.z, camK + 2, dt);
    this.controls.target.copy(_vecC);
    this.camera.lookAt(_vecC);

    if (now - this.lastRoamEmit > 120) {
      this.lastRoamEmit = now;
      this.callbacks.onRoamTelemetry({
        x: this.roamState.x,
        y: this.roamState.y,
        z: this.roamState.z,
        speed: this.roamState.speed,
        altitude: this.roamState.y,
        distanceFromOrigin: Math.hypot(this.roamState.x, this.roamState.z),
        headingDeg: Math.round(((radToDeg(this.roamState.yaw) % 360) + 360) % 360),
        isAirborne: this.roamState.isAirborne,
      });
    }
  }

  private clearCurrentModel(): void {
    this.flexActive = false;
    this.flexElapsed = 0;
    this.boneOffsets.clear();
    this.selectedBoneIndex = -1;
    this.lastRoamAutoClip = -1;

    if (this.mixer) {
      this.mixer.stopAllAction();
      if (this.currentModelRoot) {
        this.mixer.uncacheRoot(this.currentModelRoot);
      }
      this.mixer = null;
    }
    this.activeAction = null;
    this.clips = [];
    this.clipInfos = [];

    if (this.skeletonHelper) {
      this.scene.remove(this.skeletonHelper);
      this.skeletonHelper.dispose();
      this.skeletonHelper = null;
    }
    if (this.jointMarkers) {
      this.scene.remove(this.jointMarkers);
      this.jointMarkers.dispose();
      this.jointMarkers = null;
    }

    this.restoreOriginalMaterials();
    this.materialBackups = [];

    if (this.currentModelRoot) {
      this.modelFacingGroup.remove(this.currentModelRoot);
    }
    if (this.currentModelDispose) {
      this.currentModelDispose();
      this.currentModelDispose = null;
    } else if (this.currentModelRoot) {
      this.currentModelRoot.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats) {
            mat?.dispose();
          }
        }
      });
    }
    this.currentModelRoot = null;
    this.bones = [];
    this.boneRestQuats.clear();
    this.staticPoseBaseQuats.clear();
    this.staticPoseBasePositions.clear();
    this.proceduralBones = createEmptyProceduralRig();
    this.proceduralPhase = 0;
    this.walkPhase = 0;
    this.breathPhase = 0;
    this.smoothedFlapAmp = 0;
    this.proceduralHeaveY = 0;

    // Reset transforms so the next model's rawBox is always measured in true unscaled units
    this.modelPivot.scale.setScalar(1);
    this.modelPivot.position.set(0, 0, 0);
    this.modelFacingGroup.position.set(0, 0, 0);
    this.modelFacingGroup.rotation.set(0, 0, 0);
    this.actorGroup.position.set(0, 0, 0);
    this.actorGroup.rotation.set(0, 0, 0);
    this.actorGroup.updateMatrixWorld(true);
  }

  private inspectAndMountModel(
    modelRoot: THREE.Object3D,
    animations: THREE.AnimationClip[],
    meta: {
      modelName: string;
      source: 'demo' | 'upload';
      fileSizeBytes: number | null;
      warning?: string | null;
      disposeFn?: () => void;
    }
  ): void {
    this.clearCurrentModel();

    this.currentModelRoot = modelRoot;
    this.currentModelDispose = meta.disposeFn ?? null;
    this.modelFacingGroup.rotation.set(0, 0, 0);
    this.modelFacingGroup.add(modelRoot);

    // Collect geometry, skeleton, bone, and skin-weight stats
    const boneSet = new Set<THREE.Bone>();
    const skinUsedBoneSet = new Set<THREE.Bone>();
    const skeletonSet = new Set<THREE.Skeleton>();
    const materialSet = new Set<THREE.Material>();

    let meshCount = 0;
    let skinnedMeshCount = 0;
    let vertexCount = 0;
    let triangleCount = 0;
    let morphTargetCount = 0;
    let hasValidSkinWeights = false;

    modelRoot.traverse((obj) => {
      if ((obj as THREE.Bone).isBone) {
        boneSet.add(obj as THREE.Bone);
      }

      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        meshCount += 1;
        mesh.castShadow = true;
        mesh.receiveShadow = true;

        this.materialBackups.push({ mesh, material: mesh.material });
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          if (mat) materialSet.add(mat);
        }

        const geo = mesh.geometry;
        if (geo) {
          const posAttr = geo.getAttribute('position');
          if (posAttr) vertexCount += posAttr.count;
          if (geo.index) {
            triangleCount += geo.index.count / 3;
          } else if (posAttr) {
            triangleCount += posAttr.count / 3;
          }
          if (geo.morphAttributes?.position) {
            morphTargetCount += geo.morphAttributes.position.length;
          }
        }

        if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
          const sm = obj as THREE.SkinnedMesh;
          skinnedMeshCount += 1;
          sm.frustumCulled = false;

          if (sm.skeleton) {
            skeletonSet.add(sm.skeleton);
            for (const b of sm.skeleton.bones) {
              boneSet.add(b);
              skinUsedBoneSet.add(b);
            }
          }

          const sw = geo?.getAttribute('skinWeight');
          if (sw && sw.count > 0) {
            const sampleLimit = Math.min(sw.count, 500);
            for (let i = 0; i < sampleLimit; i++) {
              const sum = sw.getX(i) + sw.getY(i) + sw.getZ(i) + sw.getW(i);
              if (sum > 0.001) {
                hasValidSkinWeights = true;
                break;
              }
            }
          }
        }
      }
    });

    const bones = Array.from(boneSet);
    this.bones = bones;
    for (const b of bones) {
      this.boneRestQuats.set(b.uuid, b.quaternion.clone());
    }

    const boneInfos: BoneInfo[] = bones.map((b, index) => {
      let depth = 0;
      let p = b.parent;
      while (p && boneSet.has(p as THREE.Bone)) {
        depth += 1;
        p = p.parent;
      }
      const parentName = b.parent && boneSet.has(b.parent as THREE.Bone) ? b.parent.name || 'Unnamed Bone' : null;
      return {
        index,
        name: b.name || `Bone_${index}`,
        parentName,
        depth,
        isUsedBySkin: skinUsedBoneSet.has(b),
      };
    });

    // Compute raw bounds and auto-normalize scale & bottom-center pivot
    modelRoot.updateMatrixWorld(true);
    const rawBox = new THREE.Box3().setFromObject(modelRoot);
    const rawSize = rawBox.getSize(new THREE.Vector3());
    const rawCenter = rawBox.getCenter(new THREE.Vector3());

    this.autoFitScale = computeNormalizedFitScale(rawSize.x, rawSize.y, rawSize.z, 6.4);
    this.groundOffsetY = -rawBox.min.y;

    modelRoot.position.set(-rawCenter.x, this.groundOffsetY, -rawCenter.z);

    // Auto-detect which way the dragon's head faces and align it with local forward (+Z)
    modelRoot.updateMatrixWorld(true);
    const boneCoords = bones.map((b) => {
      b.getWorldPosition(_vecA);
      return { name: b.name || '', x: _vecA.x, z: _vecA.z };
    });
    const autoFacingYawDeg = detectModelForwardYawDeg(boneCoords);
    this.options.modelFacingYawDeg = autoFacingYawDeg;
    this.modelFacingGroup.rotation.set(0, degToRad(autoFacingYawDeg), 0);

    this.applyModelScale();

    this.actorGroup.updateMatrixWorld(true);
    const fittedBox = new THREE.Box3().setFromObject(this.modelPivot);
    const fittedSize = fittedBox.getSize(new THREE.Vector3());
    this.modelSpanRadius = Math.max(1.5, Math.max(fittedSize.x * 0.62, fittedSize.z * 0.55));
    this.roamCameraDist = Math.max(9.5, this.modelSpanRadius * 3.15);

    // Classify procedural bones for wings, quadruped legs, spine, neck, jaw, and tail (used when clips are static 0s poses)
    const wingUpper: Array<{ bone: THREE.Bone; side: 1 | -1 }> = [];
    const wingFore: Array<{ bone: THREE.Bone; side: 1 | -1 }> = [];
    const candidateHands: Array<{ bone: THREE.Bone; side: 1 | -1 }> = [];
    const frontUppers: Array<{ bone: THREE.Bone; side: 1 | -1 }> = [];
    const frontLowers: Array<{ bone: THREE.Bone; side: 1 | -1 }> = [];
    const frontFeet: Array<{ bone: THREE.Bone; side: 1 | -1 }> = [];
    const backUppers: Array<{ bone: THREE.Bone; side: 1 | -1 }> = [];
    const backLowers: Array<{ bone: THREE.Bone; side: 1 | -1 }> = [];
    const backFeet: Array<{ bone: THREE.Bone; side: 1 | -1 }> = [];
    const spine: THREE.Bone[] = [];
    const neck: THREE.Bone[] = [];
    const jaw: THREE.Bone[] = [];
    const tail: THREE.Bone[] = [];

    for (const b of bones) {
      const name = b.name || '';
      if (/end|tip|finger|thumb|pinky|middle|pointer|claw|toe|membrane|web|pole|ik|target|ctrl|eye|lid|tongue/i.test(name)) {
        continue;
      }
      b.getWorldPosition(_vecA);
      const side = detectBoneSide(name, _vecA.x);

      if (/wing/i.test(name)) {
        if (/upper|shoulder|humerus/i.test(name) || (/wing.*arm/i.test(name) && !/fore/i.test(name))) {
          wingUpper.push({ bone: b, side });
        } else if (/hand/i.test(name)) {
          candidateHands.push({ bone: b, side });
        } else if (/fore|elbow|wrist/i.test(name)) {
          wingFore.push({ bone: b, side });
        }
      } else if (/foot[_-]?front|front[_-]?foot/i.test(name)) {
        frontFeet.push({ bone: b, side });
      } else if (/foot[_-]?back|back[_-]?foot|rear[_-]?foot|hind[_-]?foot/i.test(name)) {
        backFeet.push({ bone: b, side });
      } else if (/upperarm|frontleg|front_leg/i.test(name)) {
        frontUppers.push({ bone: b, side });
      } else if (/forearm/i.test(name)) {
        frontLowers.push({ bone: b, side });
      } else if (/thigh|femur|backleg|rearleg|hindleg/i.test(name)) {
        backUppers.push({ bone: b, side });
      } else if (/lowerleg|shin|calf|tibia/i.test(name)) {
        backLowers.push({ bone: b, side });
      } else if (/^tail\d*|[_.-]tail\d*/i.test(name)) {
        tail.push(b);
      } else if (/^(jaw|mandible)|[_.-](jaw|mandible)/i.test(name)) {
        jaw.push(b);
      } else if (/^(neck|head)\d*|[_.-](neck|head)\d*/i.test(name)) {
        neck.push(b);
      } else if (/^(pelvis|spine|chest|torso|thorax)\d*|[_.-](pelvis|spine|chest|torso|thorax)\d*/i.test(name)) {
        spine.push(b);
      }
    }

    spine.sort((a, b) => extractSegmentOrder(a.name) - extractSegmentOrder(b.name));
    neck.sort((a, b) => extractSegmentOrder(a.name) - extractSegmentOrder(b.name));
    tail.sort((a, b) => extractSegmentOrder(a.name) - extractSegmentOrder(b.name));

    // Detect detached IK wing_hand bones that are NOT descendants of their same-side wing_upperArm
    const wingDetachedHands: Array<{ bone: THREE.Bone; shoulder: THREE.Bone; side: 1 | -1 }> = [];
    for (const ch of candidateHands) {
      const shoulder = wingUpper.find((u) => u.side === ch.side)?.bone;
      if (!shoulder) continue;
      if (!isDescendantOf(ch.bone, shoulder)) {
        wingDetachedHands.push({ bone: ch.bone, shoulder, side: ch.side });
      } else {
        wingFore.push(ch);
      }
    }

    const pairLimbs = (
      uppers: Array<{ bone: THREE.Bone; side: 1 | -1 }>,
      lowers: Array<{ bone: THREE.Bone; side: 1 | -1 }>,
      feet: Array<{ bone: THREE.Bone; side: 1 | -1 }>
    ): ProceduralLimb[] =>
      uppers.map((u) => {
        const lower = lowers.find((l) => l.side === u.side)?.bone ?? null;
        const foot = feet.find((f) => f.side === u.side)?.bone ?? null;
        const detachedFoot = foot && !isDescendantOf(foot, u.bone) ? foot : null;
        return { upper: u.bone, lower, detachedFoot, side: u.side };
      });

    this.proceduralBones = {
      wingUpper,
      wingFore,
      wingDetachedHands,
      frontLegs: pairLimbs(frontUppers, frontLowers, frontFeet),
      backLegs: pairLimbs(backUppers, backLowers, backFeet),
      spine,
      neck,
      jaw,
      tail,
    };

    // Setup SkeletonHelper & InstancedMesh joint markers when bones exist
    if (bones.length > 0) {
      this.skeletonHelper = new THREE.SkeletonHelper(modelRoot);
      const helperMat = this.skeletonHelper.material as THREE.LineBasicMaterial;
      helperMat.depthTest = false;
      helperMat.depthWrite = false;
      helperMat.transparent = true;
      helperMat.opacity = 0.92;
      this.skeletonHelper.renderOrder = 998;
      this.skeletonHelper.visible = this.options.showSkeleton;
      this.scene.add(this.skeletonHelper);

      this.jointMarkers = new THREE.InstancedMesh(this.jointGeo, this.jointMat, bones.length);
      this.jointMarkers.renderOrder = 999;
      this.jointMarkers.frustumCulled = false;
      this.jointMarkers.visible = this.options.showSkeleton && this.options.showJoints;
      this.scene.add(this.jointMarkers);
      this.updateJointMarkers();
    }

    // Re-apply inspection material modes (wireframe/xray)
    this.applyMaterialMode();

    // Setup animations
    this.clips = animations;
    this.clipInfos = animations.map((clip, index) => ({
      index,
      name: clip.name || `Clip ${index + 1}`,
      duration: clip.duration,
      trackCount: clip.tracks.length,
    }));

    if (animations.length > 0) {
      this.mixer = new THREE.AnimationMixer(modelRoot);
      const idleIdx = matchAnimationClipIndex(this.clipInfos, 'idle');
      const startIdx = idleIdx >= 0 ? idleIdx : 0;
      this.playClipInternal(startIdx, true);
    } else {
      this.animState = {
        activeClipIndex: -1,
        isPlaying: false,
        speed: this.animState.speed,
        loop: this.animState.loop,
        currentTime: 0,
        duration: 0,
      };
      this.callbacks.onAnimStateChange({ ...this.animState });
    }

    const classification = classifyRigStatus({
      skinnedMeshCount,
      boneCount: bones.length,
      hasValidSkinWeights,
      morphTargetCount,
      animationCount: animations.length,
      meshCount,
    });

    this.report = {
      modelName: meta.modelName,
      source: meta.source,
      fileSizeBytes: meta.fileSizeBytes,
      ...classification,
      boneCount: bones.length,
      skeletonCount: skeletonSet.size,
      skinnedMeshCount,
      meshCount,
      hasValidSkinWeights,
      morphTargetCount,
      animationCount: animations.length,
      materialCount: materialSet.size,
      vertexCount,
      triangleCount: Math.round(triangleCount),
      dimensions: {
        width: Number(fittedSize.x.toFixed(2)),
        height: Number(fittedSize.y.toFixed(2)),
        depth: Number(fittedSize.z.toFixed(2)),
      },
      rawDimensions: {
        width: Number(rawSize.x.toFixed(2)),
        height: Number(rawSize.y.toFixed(2)),
        depth: Number(rawSize.z.toFixed(2)),
      },
      autoFitScale: this.autoFitScale,
      autoFacingYawDeg,
      bones: boneInfos,
      clips: this.clipInfos,
      warning: meta.warning ?? null,
    };

    // Reset actor position & frame nicely for whichever mode is active
    this.resetPosition();
    this.callbacks.onReportChange(this.report);
    if (bones.length > 0) {
      const preferredIdx = bones.findIndex((b) => /head|neck|wing/i.test(b.name));
      this.selectedBoneIndex = Math.min(preferredIdx >= 0 ? preferredIdx : 0, bones.length - 1);
    }
    if (this.mode === 'roam') {
      this.snapRoamCamera();
    } else {
      this.setCameraPreset('three-quarter', true);
    }
    this.renderFrame();
  }

  private applyModelScale(): void {
    const s = this.autoFitScale * this.options.scaleMultiplier;
    this.modelPivot.scale.setScalar(s);
    this.actorGroup.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(this.modelPivot);
    if (Number.isFinite(box.min.y)) {
      this.modelPivot.position.y -= box.min.y;
    }
  }

  private restoreOriginalMaterials(): void {
    for (const backup of this.materialBackups) {
      backup.mesh.material = backup.material;
      const mats = Array.isArray(backup.material) ? backup.material : [backup.material];
      for (const m of mats) {
        if (m && 'wireframe' in m) {
          (m as THREE.MeshStandardMaterial).wireframe = false;
        }
      }
    }
  }

  private applyMaterialMode(): void {
    this.restoreOriginalMaterials();

    if (this.options.xray) {
      for (const backup of this.materialBackups) {
        backup.mesh.material = this.options.wireframe ? this.wireMat : this.xrayMat;
      }
      return;
    }

    if (this.options.wireframe) {
      for (const backup of this.materialBackups) {
        const mats = Array.isArray(backup.material) ? backup.material : [backup.material];
        for (const m of mats) {
          if (m && 'wireframe' in m) {
            (m as THREE.MeshStandardMaterial).wireframe = true;
          }
        }
      }
    }
  }

  private playClipInternal(clipIndex: number, autoPlay: boolean): void {
    if (!this.mixer || clipIndex < 0 || clipIndex >= this.clips.length) return;
    const clip = this.clips[clipIndex];
    const nextAction = this.mixer.clipAction(clip);
    nextAction.setLoop(
      this.animState.loop ? THREE.LoopRepeat : THREE.LoopOnce,
      this.animState.loop ? Infinity : 1
    );
    nextAction.clampWhenFinished = true;

    const isStaticClip = clip.duration < 0.05;
    if (isStaticClip) {
      // Static 1-keyframe clips must switch immediately (crossFade freezes at weight 0!)
      if (this.activeAction && this.activeAction !== nextAction) {
        this.activeAction.stop();
      }
      this.mixer.stopAllAction();
      // Reset to bind rest pose before sampling tracks so bones unkeyed in this clip stay clean
      for (const bone of this.bones) {
        const rest = this.boneRestQuats.get(bone.uuid);
        if (rest) bone.quaternion.copy(rest);
      }
      nextAction.reset();
      nextAction.enabled = true;
      nextAction.setEffectiveTimeScale(1);
      nextAction.setEffectiveWeight(1);
      nextAction.play();
      this.mixer.update(0);
      this.staticPoseBaseQuats.clear();
      this.staticPoseBasePositions.clear();
      for (const bone of this.bones) {
        this.staticPoseBaseQuats.set(bone.uuid, bone.quaternion.clone());
        this.staticPoseBasePositions.set(bone.uuid, bone.position.clone());
      }
    } else if (this.activeAction && this.activeAction !== nextAction) {
      this.staticPoseBaseQuats.clear();
      this.staticPoseBasePositions.clear();
      nextAction.reset();
      nextAction.enabled = true;
      nextAction.setEffectiveTimeScale(1);
      nextAction.setEffectiveWeight(1);
      this.activeAction.crossFadeTo(nextAction, 0.25, false);
      nextAction.play();
    } else {
      this.staticPoseBaseQuats.clear();
      this.staticPoseBasePositions.clear();
      nextAction.reset().play();
    }

    this.activeAction = nextAction;
    this.animState = {
      ...this.animState,
      activeClipIndex: clipIndex,
      isPlaying: autoPlay,
      currentTime: 0,
      duration: clip.duration,
    };
    this.callbacks.onAnimStateChange({ ...this.animState });
  }

  // ---- Public API ----

  public loadDemoDragon(): void {
    const bundle = createDemoDragon();
    this.inspectAndMountModel(bundle.root, bundle.animations, {
      modelName: 'Demo Dragon',
      source: 'demo',
      fileSizeBytes: null,
      warning: null,
      disposeFn: bundle.dispose,
    });
  }

  public async loadFromArrayBuffer(
    buffer: ArrayBuffer,
    fileName: string,
    fileSizeBytes: number,
    warning?: string | null
  ): Promise<RigReport> {
    return new Promise((resolve, reject) => {
      this.gltfLoader.parse(
        buffer,
        '',
        (gltf) => {
          this.inspectAndMountModel(gltf.scene, gltf.animations ?? [], {
            modelName: fileName,
            source: 'upload',
            fileSizeBytes,
            warning: warning ?? null,
          });
          resolve(this.report!);
        },
        (error) => {
          reject(new Error(describeGltfLoadError(error)));
        }
      );
    });
  }

  private snapRoamCamera(): void {
    this.roamCameraYaw = this.roamState.yaw + Math.PI;
    this.roamCameraPitch = 0.24;
    this.roamCameraDist = Math.max(9.5, this.modelSpanRadius * 3.15);
    const targetLookY = this.roamState.y + Math.max(1.2, this.modelSpanRadius * 0.45);
    const cosP = Math.cos(this.roamCameraPitch);
    const sinP = Math.sin(this.roamCameraPitch);
    const portraitBoost =
      this.camera.aspect < 1 ? Math.min(2.05, 1.05 / Math.max(this.camera.aspect, 0.48)) : 1;
    const effectiveDist = this.roamCameraDist * portraitBoost;
    this.controls.target.set(this.roamState.x, targetLookY, this.roamState.z);
    this.camera.position.set(
      this.roamState.x + Math.sin(this.roamCameraYaw) * cosP * effectiveDist,
      Math.max(0.85, targetLookY + sinP * effectiveDist),
      this.roamState.z + Math.cos(this.roamCameraYaw) * cosP * effectiveDist
    );
    this.camera.lookAt(this.controls.target);
  }

  public setMode(mode: AppMode): void {
    this.mode = mode;
    this.keys.clear();
    if (mode === 'roam') {
      this.camTransition = null;
      this.controls.enabled = false;
      this.lastRoamAutoClip = -1;
      this.snapRoamCamera();
    } else {
      this.controls.enabled = true;
      this.controls.target.set(
        this.roamState.x,
        this.roamState.y + Math.max(1.2, this.modelSpanRadius * 0.42),
        this.roamState.z
      );
      this.setCameraPreset('three-quarter', false);
    }
  }

  public setOptions(partial: Partial<ViewOptions>): void {
    const prev = this.options;
    this.options = { ...this.options, ...partial };

    if (partial.worldPreset && partial.worldPreset !== prev.worldPreset) {
      this.world.applyPreset(partial.worldPreset);
    }
    if (partial.showGrid !== undefined) {
      this.world.setGridVisible(partial.showGrid);
    }
    if (partial.showAxes !== undefined) {
      this.world.setAxesVisible(partial.showAxes);
    }
    if (this.skeletonHelper && partial.showSkeleton !== undefined) {
      this.skeletonHelper.visible = partial.showSkeleton;
    }
    if (this.jointMarkers && (partial.showSkeleton !== undefined || partial.showJoints !== undefined)) {
      this.jointMarkers.visible = this.options.showSkeleton && this.options.showJoints;
      if (this.jointMarkers.visible) {
        this.updateJointMarkers();
      }
    }
    if (partial.wireframe !== undefined || partial.xray !== undefined) {
      this.applyMaterialMode();
    }
    if (partial.modelFacingYawDeg !== undefined) {
      this.modelFacingGroup.rotation.set(0, degToRad(partial.modelFacingYawDeg), 0);
      this.actorGroup.updateMatrixWorld(true);
      const fittedBox = new THREE.Box3().setFromObject(this.modelPivot);
      const fittedSize = fittedBox.getSize(new THREE.Vector3());
      this.modelSpanRadius = Math.max(1.5, Math.max(fittedSize.x * 0.62, fittedSize.z * 0.55));
      this.roamCameraDist = Math.max(9.5, this.modelSpanRadius * 3.15);
      if (this.jointMarkers && this.jointMarkers.visible) {
        this.updateJointMarkers();
      }
    }
    if (partial.scaleMultiplier !== undefined && partial.scaleMultiplier !== prev.scaleMultiplier) {
      this.applyModelScale();
    }
    this.renderFrame();
  }

  public setVirtualInput(input: VirtualRoamInput): void {
    this.virtualInput = input;
  }

  public setCameraPreset(preset: CameraPreset, instant = false): void {
    const cx = this.roamState.x;
    const cy = this.roamState.y;
    const cz = this.roamState.z;
    const lookY = cy + Math.max(0.95, this.modelSpanRadius * 0.36);
    // Pull back on narrow portrait mobile screens so wide dragon wings and tail never clip
    const portraitBoost = this.camera.aspect < 1 ? Math.min(2.45, 1.2 / Math.max(this.camera.aspect, 0.42)) : 1;
    const dist =
      Math.max(4.6, this.modelSpanRadius * 1.92) *
      portraitBoost *
      Math.max(0.7, Math.min(2.2, this.options.scaleMultiplier * 0.85 + 0.15));

    const pos = new THREE.Vector3();
    switch (preset) {
      case 'front':
        pos.set(cx, lookY + dist * 0.14, cz + dist);
        break;
      case 'rear':
        pos.set(cx, lookY + dist * 0.16, cz - dist);
        break;
      case 'side':
        pos.set(cx + dist, lookY + dist * 0.14, cz);
        break;
      case 'top':
        pos.set(cx, lookY + dist * 1.15, cz + 0.8);
        break;
      case 'three-quarter':
      default:
        pos.set(cx + dist * 0.72, lookY + dist * 0.28, cz + dist * 0.76);
        break;
    }

    const look = new THREE.Vector3(cx, lookY, cz);
    if (instant || this.isSoftwareGl) {
      this.camera.position.copy(pos);
      this.controls.target.copy(look);
      this.controls.update();
      this.camTransition = null;
      this.renderFrame();
    } else {
      this.camTransition = { targetPos: pos, targetLook: look };
    }
  }

  public snapToGround(): void {
    this.roamState.y = 0;
    this.roamState.vy = 0;
    this.roamState.isAirborne = false;
    this.modelPivot.position.y = 0;
    this.actorGroup.position.y = 0;
    this.actorGroup.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(this.modelPivot);
    if (Number.isFinite(box.min.y)) {
      this.modelPivot.position.y -= box.min.y;
    }
    this.renderFrame();
  }

  public resetPosition(): void {
    this.roamState = createInitialRoamState();
    this.actorGroup.position.set(0, 0, 0);
    this.actorGroup.rotation.set(0, 0, 0);
    this.roamCameraYaw = Math.PI;
    this.callbacks.onRoamTelemetry({
      x: 0,
      y: 0,
      z: 0,
      speed: 0,
      altitude: 0,
      distanceFromOrigin: 0,
      headingDeg: 0,
      isAirborne: false,
    });
    if (this.mode === 'inspect') {
      this.setCameraPreset('three-quarter', false);
    } else {
      this.snapRoamCamera();
    }
  }

  public selectBone(index: number): void {
    this.selectedBoneIndex = index;
    if (this.jointMarkers && this.jointMarkers.visible) {
      this.updateJointMarkers();
    }
    this.renderFrame();
  }

  public setBoneRotationOffset(index: number, rot: BoneRotationDeg): void {
    if (index < 0 || index >= this.bones.length) return;
    if (rot.x === 0 && rot.y === 0 && rot.z === 0) {
      this.boneOffsets.delete(index);
    } else {
      this.boneOffsets.set(index, { ...rot });
    }
    this.applyBoneOverrides();
    this.renderFrame();
  }

  public setFlexActive(active: boolean): void {
    this.flexActive = active;
    if (!active) {
      this.flexElapsed = 0;
      this.resetSelectedBonePose();
    }
  }

  public resetSelectedBonePose(): void {
    if (this.selectedBoneIndex < 0 || this.selectedBoneIndex >= this.bones.length) return;
    this.boneOffsets.delete(this.selectedBoneIndex);
    const bone = this.bones[this.selectedBoneIndex];
    const rest = this.boneRestQuats.get(bone.uuid);
    if (rest && !this.animState.isPlaying) {
      bone.quaternion.copy(rest);
    }
    this.renderFrame();
  }

  public resetAllBonesPose(): void {
    this.flexActive = false;
    this.flexElapsed = 0;
    this.boneOffsets.clear();
    for (const bone of this.bones) {
      const rest = this.boneRestQuats.get(bone.uuid);
      if (rest) bone.quaternion.copy(rest);
    }
    this.renderFrame();
  }

  public selectClip(clipIndex: number): void {
    this.playClipInternal(clipIndex, true);
  }

  public setAnimationPlaying(playing: boolean): void {
    if (!this.activeAction && this.clips.length > 0) {
      this.playClipInternal(0, playing);
      return;
    }
    this.animState.isPlaying = playing;
    if (this.activeAction) {
      this.activeAction.paused = !playing;
    }
    this.callbacks.onAnimStateChange({ ...this.animState });
  }

  public setAnimationSpeed(speed: number): void {
    this.animState.speed = speed;
    this.callbacks.onAnimStateChange({ ...this.animState });
  }

  public setAnimationLoop(loop: boolean): void {
    this.animState.loop = loop;
    if (this.activeAction) {
      this.activeAction.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    }
    this.callbacks.onAnimStateChange({ ...this.animState });
  }

  public seekAnimation(timeSeconds: number): void {
    if (!this.mixer || !this.activeAction || this.animState.duration <= 0) return;
    const clamped = Math.max(0, Math.min(this.animState.duration, timeSeconds));
    this.activeAction.time = clamped;
    this.mixer.update(0);
    this.animState.currentTime = clamped;
    this.applyBoneOverrides();
    this.callbacks.onAnimStateChange({ ...this.animState });
    this.renderFrame();
  }

  public getIsSoftwareGl(): boolean {
    return this.isSoftwareGl;
  }

  public getWorldPreset(): WorldPreset {
    return this.options.worldPreset;
  }

  // ---- Events ----

  private handleResize(): void {
    if (this.disposed) return;
    const w = Math.max(this.container.clientWidth, 1);
    const h = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderFrame();
  }

  private handleKeyDown(e: KeyboardEvent): void {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (this.mode === 'roam') {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      this.keys.add(e.code);
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private handlePointerDown(e: PointerEvent): void {
    if (this.mode !== 'roam' || this.activeDragPointerId !== null) return;
    this.roamDragging = true;
    this.activeDragPointerId = e.pointerId;
    this.lastDragX = e.clientX;
    this.lastDragY = e.clientY;
  }

  private handlePointerMove(e: PointerEvent): void {
    if (this.mode !== 'roam' || !this.roamDragging || this.activeDragPointerId !== e.pointerId) return;
    const dx = e.clientX - this.lastDragX;
    const dy = e.clientY - this.lastDragY;
    this.lastDragX = e.clientX;
    this.lastDragY = e.clientY;
    this.roamCameraYaw -= dx * 0.0055;
    this.roamCameraPitch = Math.max(0.05, Math.min(1.1, this.roamCameraPitch + dy * 0.0045));
  }

  private handleWheel(e: WheelEvent): void {
    if (this.mode !== 'roam') return;
    this.roamCameraDist = Math.max(4, Math.min(38, this.roamCameraDist + e.deltaY * 0.01));
  }

  public dispose(): void {
    this.disposed = true;
    window.cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.resizeObserver.disconnect();

    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDownBound);
    window.removeEventListener('pointermove', this.onPointerMoveBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);
    this.renderer.domElement.removeEventListener('wheel', this.onWheelBound);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLostBound);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestoredBound);

    this.clearCurrentModel();
    this.world.dispose();
    this.controls.dispose();
    this.jointGeo.dispose();
    this.jointMat.dispose();
    this.xrayMat.dispose();
    this.wireMat.dispose();

    if (this.scene.environment) {
      this.scene.environment.dispose();
    }
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

// Re-export subtle color unused helper guard
void _colorDim;
