import {
  ACESFilmicToneMapping,
  Color,
  Mesh,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import {
  DRIVERS,
  type GraphicsQuality,
  GRAPHICS_PRESETS,
  type GraphicsPreset,
  type TrackId,
  TYRES,
  type Weather,
} from './config';
import { type CarModelHandle, createCarModel } from './carModel';
import { ParticleEffects } from './effects';
import type { AiRenderPose, PlayerRenderPose, RaceSession } from './race';
import { buildScenery, type SceneryHandle } from './scenery';
import { groundBaseY } from './sceneryCore';
import { Atmosphere } from './sky';
import { buildTrackScene, type TrackSceneHandle, yawForTangent } from './trackScene';
import { getTrack, type TrackFrame, type TrackRuntime } from './tracks';

type CameraMode = 'preview' | 'grid' | 'chase' | 'close' | 'hood' | 'results';
type WorldMode = 'preview' | 'race';

interface CarRuntime {
  handle: CarModelHandle;
  spin: number;
  lastLat: number;
  sprayAcc: number;
  smokeAcc: number;
  dustAcc: number;
  engineAcc: number;
  scrapeAcc: number;
}

const CAMERA_CYCLE: readonly CameraMode[] = ['chase', 'close', 'hood'];
const WHEEL_RADIUS = 0.372;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function wrapAngle(angle: number): number {
  let value = angle;
  while (value > Math.PI) value -= Math.PI * 2;
  while (value < -Math.PI) value += Math.PI * 2;
  return value;
}

function smoothstep(value: number): number {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}

export class GameWorld {
  readonly renderer: WebGLRenderer;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;

  private readonly container: HTMLElement;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly effects: ParticleEffects;
  private readonly cars = new Map<string, CarRuntime>();
  private readonly resizeObserver: ResizeObserver;
  private readonly bufferSize = new Vector2();

  private track: TrackRuntime | null = null;
  private atmosphere: Atmosphere | null = null;
  private trackScene: TrackSceneHandle | null = null;
  private scenery: SceneryHandle | null = null;
  private ground: Mesh | null = null;

  private hasScene = false;
  private currentTrackId: TrackId = 'interlagos';
  private currentWeather: Weather = 'sunny';
  private currentGraphics: GraphicsQuality = 'high';
  private currentPreset: GraphicsPreset = GRAPHICS_PRESETS.high;
  private usePost = true;
  private worldMode: WorldMode = 'preview';
  private activeRace: RaceSession | null = null;

  private cameraMode: CameraMode = 'preview';
  private modeTime = 0;
  private camYaw = 0;
  private chaseBlend = 1;
  private readonly transitionPos = new Vector3();
  private readonly transitionLook = new Vector3();
  private readonly lookSmoothed = new Vector3();
  private readonly desiredPos = new Vector3();
  private readonly desiredLook = new Vector3();
  private readonly playerBasePos = new Vector3();
  private readonly renderPlayerPose: PlayerRenderPose = { x: 0, z: 0, yaw: 0, d: 0, speed: 0 };
  private readonly renderAiPose: AiRenderPose = { d: 0, lat: 0, speed: 0 };
  private shake = 0;
  private previewYaw = 0;
  private previewSide: 1 | -1 = 1;
  private previewCompact = false;
  private lastPhase: RaceSession['phase'] | null = null;
  private dustColor = new Color(0x9a8b78);

  private readonly smokeColor = new Color(0.58, 0.59, 0.62);
  private readonly sprayColor = new Color(0.72, 0.83, 0.95);
  private readonly engineSmokeColor = new Color(0.065, 0.07, 0.075);
  private readonly sparkHot = new Color().setRGB(3.6, 2.3, 0.65);
  private readonly sparkOrange = new Color().setRGB(3.1, 1.25, 0.24);

  constructor(container: HTMLElement) {
    this.container = container;
    const renderer = new WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
      stencil: false,
    });
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    renderer.domElement.id = 'game-canvas';
    renderer.domElement.setAttribute('aria-hidden', 'true');
    container.appendChild(renderer.domElement);
    this.renderer = renderer;

    this.scene = new Scene();
    this.camera = new PerspectiveCamera(45, 1, 0.12, 2600);
    this.camera.position.set(0, 6, 14);

    this.effects = new ParticleEffects(380);
    this.scene.add(this.effects.points);

    this.composer = new EffectComposer(renderer);
    const renderPass = new RenderPass(this.scene, this.camera);
    this.bloomPass = new UnrealBloomPass(new Vector2(1, 1), 0.35, 0.45, 0.82);
    const outputPass = new OutputPass();
    this.composer.addPass(renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(outputPass);

    this.createCars();
    this.resize();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
  }

  get trackId(): TrackId {
    return this.currentTrackId;
  }

  get weather(): Weather {
    return this.currentWeather;
  }

  get graphics(): GraphicsQuality {
    return this.currentGraphics;
  }

  get cameraModeLabel(): string {
    switch (this.cameraMode) {
      case 'chase':
        return 'CHASE';
      case 'close':
        return 'CLOSE';
      case 'hood':
        return 'T-CAM';
      case 'grid':
        return 'GRID';
      case 'results':
        return 'RESULTS';
      default:
        return 'ORBIT';
    }
  }

  private createCars(): void {
    for (const driver of DRIVERS) {
      const handle = createCarModel(driver, TYRES.medium.color);
      handle.root.visible = false;
      this.scene.add(handle.root);
      this.cars.set(driver.id, {
        handle,
        spin: 0,
        lastLat: 0,
        sprayAcc: 0,
        smokeAcc: 0,
        dustAcc: 0,
        engineAcc: 0,
        scrapeAcc: 0,
      });
    }
  }

  resize(): void {
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, this.currentPreset.maxPixelRatio);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.getDrawingBufferSize(this.bufferSize);
    this.effects.resize(this.bufferSize.y);
    this.atmosphere?.setViewportHeight(this.bufferSize.y);
  }

  // -------------------------------------------------------------------------
  // Scene lifecycle
  // -------------------------------------------------------------------------

  private disposeScene(): void {
    if (this.scenery) {
      this.scene.remove(this.scenery.group);
      this.scenery.dispose();
      this.scenery = null;
    }
    if (this.trackScene) {
      this.scene.remove(this.trackScene.group);
      this.trackScene.dispose();
      this.trackScene = null;
    }
    if (this.ground) {
      this.scene.remove(this.ground);
      this.ground.geometry.dispose();
      const material = this.ground.material;
      if (Array.isArray(material)) {
        for (const entry of material) entry.dispose();
      } else {
        material.dispose();
      }
      this.ground = null;
    }
    if (this.atmosphere) {
      this.atmosphere.dispose();
      this.atmosphere = null;
    }
    this.hasScene = false;
  }

  private loadScene(
    trackId: TrackId,
    weather: Weather,
    graphics: GraphicsQuality,
    mode: WorldMode,
    race?: RaceSession,
  ): void {
    this.disposeScene();
    const preset = GRAPHICS_PRESETS[graphics];
    const track = getTrack(trackId);
    const palette = track.def.palettes[weather];
    const theme = track.def.theme;

    this.currentTrackId = trackId;
    this.currentWeather = weather;
    this.currentGraphics = graphics;
    this.currentPreset = preset;
    this.track = track;

    this.dustColor = new Color(
      theme.kind === 'strip' ? 0xb08c6c : theme.kind === 'harbor' ? 0xa8a094 : 0x988c77,
    );

    this.atmosphere = new Atmosphere(
      this.scene,
      this.renderer,
      palette,
      theme,
      preset,
      preset.rainCount,
    );
    this.trackScene = buildTrackScene(track, palette, theme, preset);
    this.scene.add(this.trackScene.group);
    this.scenery = buildScenery(track, palette, preset);
    this.scene.add(this.scenery.group);

    if (theme.kind !== 'harbor') {
      const groundGeo = new PlaneGeometry(4200, 4200);
      groundGeo.rotateX(-Math.PI / 2);
      const groundMat = new MeshStandardMaterial({
        color: weather === 'rain' ? theme.groundWet : theme.ground,
        roughness: weather === 'rain' ? 0.78 : 0.96,
        metalness: 0,
        envMapIntensity: 0.12,
      });
      this.ground = new Mesh(groundGeo, groundMat);
      this.ground.position.set(
        (track.bounds.minX + track.bounds.maxX) / 2,
        groundBaseY(track, theme) + 0.02,
        (track.bounds.minZ + track.bounds.maxZ) / 2,
      );
      this.scene.add(this.ground);
    }

    this.usePost = preset.bloom;
    this.bloomPass.strength = preset.bloom ? preset.bloomStrength + palette.bloomStrength : 0;
    this.bloomPass.radius = preset.bloomRadius;
    this.bloomPass.threshold = preset.bloomThreshold;
    this.hasScene = true;
    this.resize();

    if (mode === 'preview' || !race) {
      this.enterPreviewVisuals();
    } else {
      this.enterRaceVisuals(race, true);
    }
  }

  /** Show the garage/menu backdrop for a circuit, weather and graphics preset. */
  showPreview(trackId: TrackId, weather: Weather, graphics: GraphicsQuality): void {
    const matches =
      this.hasScene &&
      this.currentTrackId === trackId &&
      this.currentWeather === weather &&
      this.currentGraphics === graphics;
    this.worldMode = 'preview';
    this.activeRace = null;
    if (!matches || !this.track) {
      this.loadScene(trackId, weather, graphics, 'preview');
      return;
    }
    this.enterPreviewVisuals();
  }

  private enterPreviewVisuals(): void {
    const track = this.track;
    const player = this.cars.get('player');
    if (!track || !player) return;
    this.worldMode = 'preview';
    this.activeRace = null;
    this.effects.clear();
    this.trackScene?.setStartLights(0);

    for (const runtime of this.cars.values()) {
      runtime.handle.root.visible = false;
      this.resetCarDamageVisual(runtime.handle);
      runtime.spin = 0;
    }

    const compact = track.def.id === 'monaco';
    const frame = track.sampleAt(26);
    const lat = compact ? 0 : 0.35;
    const yaw = yawForTangent(frame.tx, frame.tz);
    const handle = player.handle;
    handle.root.visible = true;
    handle.root.position.set(frame.x + frame.nx * lat, frame.y + 0.03, frame.z + frame.nz * lat);
    handle.root.rotation.order = 'YXZ';
    handle.root.rotation.set(Math.atan(frame.slope), yaw, 0);
    handle.bodyPivot.rotation.set(0, 0, 0);
    handle.setTyreColor(TYRES.medium.color);
    handle.rainLightMat.color.setRGB(0.32, 0.02, 0.02);
    for (const wheel of handle.wheels) {
      wheel.pivot.rotation.y = 0;
      wheel.spinner.rotation.x = 0;
    }

    this.previewYaw = yaw;
    this.previewSide = compact ? -1 : 1;
    this.previewCompact = compact;
    this.cameraMode = 'preview';
    this.camYaw = yaw;
    this.modeTime = 0;
    this.chaseBlend = 1;
    this.shake = 0;
    this.lastPhase = null;
    this.lookSmoothed.set(
      handle.root.position.x,
      handle.root.position.y + 0.62,
      handle.root.position.z,
    );
    this.camera.fov = this.adaptiveFov(compact ? 61 : 41);
    this.camera.updateProjectionMatrix();
    this.updatePreviewCamera(0);
  }

  private resetCarDamageVisual(handle: CarModelHandle): void {
    handle.frontWing.rotation.set(0, 0, 0);
    handle.frontWing.position.set(0, 0, 0);
    handle.bodyPivot.rotation.set(0, 0, 0);
  }

  private configureRaceCars(race: RaceSession): void {
    const tyreColor = TYRES[race.setup.tyre].color;
    for (const runtime of this.cars.values()) {
      runtime.handle.root.visible = false;
      this.resetCarDamageVisual(runtime.handle);
      runtime.handle.setTyreColor(tyreColor);
      runtime.spin = 0;
      runtime.lastLat = 0;
      runtime.sprayAcc = 0;
      runtime.smokeAcc = 0;
      runtime.dustAcc = 0;
      runtime.engineAcc = 0;
      runtime.scrapeAcc = 0;
    }
    const player = this.cars.get('player');
    if (player) {
      player.handle.root.visible = true;
      player.lastLat = race.player.lat;
    }
    for (const racer of race.aiRacers) {
      const runtime = this.cars.get(racer.state.driver.id);
      if (!runtime) continue;
      runtime.handle.root.visible = true;
      runtime.lastLat = racer.state.lat;
    }
  }

  private enterRaceVisuals(race: RaceSession, snapCamera: boolean): void {
    this.worldMode = 'race';
    this.activeRace = race;
    this.effects.clear();
    this.configureRaceCars(race);
    this.shake = 0;
    this.lookSmoothed.set(0, 0, 0);
    this.lastPhase = race.phase;
    this.modeTime = 0;
    this.camYaw = race.player.yaw;
    this.chaseBlend = snapCamera ? 1 : 0;
    if (snapCamera) {
      this.transitionPos.copy(this.camera.position);
      this.transitionLook.copy(this.camera.position);
    }
    if (race.phase === 'countdown') this.cameraMode = 'grid';
    else if (race.phase === 'racing') this.cameraMode = 'chase';
    else this.cameraMode = 'results';
    this.trackScene?.setStartLights(race.phase === 'countdown' ? race.lightsOn : 0);
    this.syncCars(race, 0, 0);
  }

  /** Start (or restart) a race session in the current scene. */
  startRace(race: RaceSession): void {
    const matches =
      this.hasScene &&
      this.currentTrackId === race.config.trackId &&
      this.currentWeather === race.config.weather &&
      this.currentGraphics === race.config.graphics;
    if (!matches) {
      this.loadScene(race.config.trackId, race.config.weather, race.config.graphics, 'race', race);
      return;
    }
    this.enterRaceVisuals(race, true);
  }

  /** Rebuild the scene with a different graphics preset. */
  setGraphics(graphics: GraphicsQuality, race?: RaceSession | null): void {
    if (this.hasScene && this.currentGraphics === graphics) return;
    const previousMode = this.cameraMode;
    const active = race ?? (this.worldMode === 'race' ? this.activeRace : null);
    const trackId = this.currentTrackId;
    const weather = this.currentWeather;
    this.loadScene(trackId, weather, graphics, active ? 'race' : 'preview', active ?? undefined);
    if (active) {
      if (active.phase === 'racing' && (previousMode === 'close' || previousMode === 'hood')) {
        this.cameraMode = previousMode;
        this.camYaw = active.player.yaw;
        this.chaseBlend = 1;
        this.lookSmoothed.set(0, 0, 0);
      }
      this.configureRaceCars(active);
      this.syncCars(active, 0, 0);
    }
  }

  cycleCamera(): string {
    if (this.worldMode !== 'race' || !this.activeRace) return 'CHASE';
    if (this.cameraMode === 'grid' || this.cameraMode === 'results') return this.cameraModeLabel;
    const index = CAMERA_CYCLE.indexOf(this.cameraMode);
    const next = CAMERA_CYCLE[(index + 1) % CAMERA_CYCLE.length] ?? 'chase';
    this.transitionPos.copy(this.camera.position);
    this.transitionLook.copy(this.lookSmoothed);
    this.cameraMode = next;
    this.chaseBlend = 0;
    this.modeTime = 0;
    this.camYaw = this.activeRace.player.yaw;
    return this.cameraModeLabel;
  }

  triggerImpact(strength: number): void {
    const player = this.cars.get('player');
    const race = this.activeRace;
    if (!player || !race) return;
    const amount = clamp(strength / 20, 0.3, 1.8);
    this.shake = Math.max(this.shake, clamp(0.008 + amount * 0.02, 0.012, 0.04));
    const pos = player.handle.root.position;
    const fx = -Math.sin(race.player.yaw);
    const fz = -Math.cos(race.player.yaw);
    this.effects.burstSparks(
      pos.x + fx * 1.4,
      pos.y + 0.42,
      pos.z + fz * 1.4,
      Math.round(16 + amount * 12),
      amount * 18,
    );
  }

  // -------------------------------------------------------------------------
  // Car syncing and effects
  // -------------------------------------------------------------------------

  private syncCars(race: RaceSession, dt: number, time: number): void {
    const track = race.track;
    const wet = race.weather === 'rain';
    const p = race.player;
    const playerRuntime = this.cars.get('player');
    race.playerRenderPose(this.renderPlayerPose);
    const pose = this.renderPlayerPose;
    const playerFrame = track.sampleAt(pose.d);
    const baseY = playerFrame.y + 0.03;
    this.playerBasePos.set(pose.x, baseY, pose.z);

    if (playerRuntime) {
      const handle = playerRuntime.handle;
      handle.root.visible = true;
      const kerbBump = p.onKerb && p.speed > 6 ? Math.sin(time * 56 + p.s * 0.21) * 0.016 : 0;
      const offBump = p.offTrack && p.speed > 4 ? Math.sin(time * 44 + p.s * 0.17) * 0.022 : 0;
      handle.root.position.set(pose.x, baseY + kerbBump + offBump, pose.z);
      handle.root.rotation.order = 'YXZ';
      handle.root.rotation.set(Math.atan(playerFrame.slope), pose.yaw, 0);
      handle.bodyPivot.rotation.z = -clamp(p.lateralG, -42, 42) * 0.0011;
      handle.bodyPivot.rotation.x = clamp(p.longitudinalG, -32, 20) * 0.00065;

      playerRuntime.spin += (pose.speed * dt) / WHEEL_RADIUS;
      const steerAngle = p.steer * 0.42;
      for (const wheel of handle.wheels) {
        wheel.pivot.rotation.y = wheel.front ? steerAngle : 0;
        wheel.spinner.rotation.x = -playerRuntime.spin;
      }

      const dmg = clamp(p.damage, 0, 100);
      const wing = dmg > 68 ? (dmg - 68) / 32 : 0;
      handle.frontWing.rotation.z = wing * 0.24;
      handle.frontWing.rotation.y = wing * -0.12;
      handle.frontWing.position.x = wing * 0.18;
      handle.frontWing.position.z = dmg > 88 ? -0.18 : 0;

      if (wet) {
        const blink = Math.sin(time * 19) > 0 ? 1 : 0.06;
        handle.rainLightMat.color.setRGB(4.4 * blink, 0.16 * blink, 0.08 * blink);
      } else {
        const lift = p.brake > 0.06 || p.throttle < 0.06;
        handle.rainLightMat.color.setRGB(lift ? 3.4 : 0.32, lift ? 0.12 : 0.02, lift ? 0.06 : 0.02);
      }

      if (dt > 0) this.emitPlayerEffects(race, playerFrame, dt);
    }

    const playerPos = this.playerBasePos;
    for (let index = 0; index < race.aiRacers.length; index++) {
      const racer = race.aiRacers[index];
      if (!racer) continue;
      const ai = racer.state;
      const runtime = this.cars.get(ai.driver.id);
      if (!runtime) continue;
      race.aiRenderPose(index, this.renderAiPose);
      const aiPose = this.renderAiPose;
      const handle = runtime.handle;
      const frame = track.sampleAt(aiPose.d);
      const x = frame.x + frame.nx * aiPose.lat;
      const z = frame.z + frame.nz * aiPose.lat;
      const y = frame.y + 0.03;

      let latRate = 0;
      if (dt > 0) latRate = (aiPose.lat - runtime.lastLat) / dt;
      runtime.lastLat = aiPose.lat;
      const yawOffset =
        dt > 0 ? clamp(Math.atan2(latRate, Math.max(aiPose.speed, 12)), -0.24, 0.24) : 0;
      const yaw = yawForTangent(frame.tx, frame.tz) + yawOffset;

      handle.root.visible = true;
      handle.root.position.set(x, y, z);
      handle.root.rotation.order = 'YXZ';
      handle.root.rotation.set(Math.atan(frame.slope), yaw, 0);
      const latG = aiPose.speed * aiPose.speed * frame.curvature;
      handle.bodyPivot.rotation.z = -clamp(latG, -40, 40) * 0.00085;
      handle.bodyPivot.rotation.x = 0;

      runtime.spin += (aiPose.speed * dt) / WHEEL_RADIUS;
      const steerAngle = clamp(Math.atan(frame.curvature * 4.0) + yawOffset * 0.7, -0.42, 0.42);
      for (const wheel of handle.wheels) {
        wheel.pivot.rotation.y = wheel.front ? steerAngle : 0;
        wheel.spinner.rotation.x = -runtime.spin;
      }
      handle.frontWing.rotation.set(0, 0, 0);
      handle.frontWing.position.set(0, 0, 0);
      handle.rainLightMat.color.setRGB(wet ? 3.8 : 0.3, wet ? 0.12 : 0.02, wet ? 0.07 : 0.02);

      if (dt > 0 && wet && aiPose.speed > 16 && !track.inTunnel(aiPose.d)) {
        const dx = x - playerPos.x;
        const dz = z - playerPos.z;
        if (dx * dx + dz * dz < 62 * 62 && this.currentPreset.detail >= 1) {
          const qualityScale = this.currentPreset.detail >= 2 ? 1 : 0.55;
          runtime.sprayAcc += dt * (6 + aiPose.speed * 0.28) * qualityScale;
          while (runtime.sprayAcc >= 1) {
            runtime.sprayAcc -= 1;
            const backX = x - frame.tx * 2.2;
            const backZ = z - frame.tz * 2.2;
            this.emitSprayPuff(backX, y + 0.3, backZ, frame.tx, frame.tz, aiPose.speed, 0.7);
          }
        }
      }
    }
  }

  private emitSprayPuff(
    x: number,
    y: number,
    z: number,
    fx: number,
    fz: number,
    speed: number,
    strength: number,
  ): void {
    const backV = speed * 0.15;
    const rx = -fz;
    const rz = fx;
    const side = (Math.random() - 0.5) * 2.4;
    this.effects.emit({
      x: x + (Math.random() - 0.5) * 1.3,
      y: y + Math.random() * 0.25,
      z: z + (Math.random() - 0.5) * 1.3,
      vx: -fx * backV + rx * side,
      vy: 0.8 + Math.random() * 1.7,
      vz: -fz * backV + rz * side,
      life: 0.45 + Math.random() * 0.35,
      sizeStart: 0.35,
      sizeEnd: 1.45 + Math.random() * 0.65,
      color: this.sprayColor,
      alpha: 0.2 * strength,
      gravity: 0.5,
      drag: 2.0,
      fadeIn: 0.12,
      fadeOut: 0.6,
    });
  }

  private emitPlayerEffects(race: RaceSession, frame: TrackFrame, dt: number): void {
    const p = race.player;
    const runtime = this.cars.get('player');
    if (!runtime) return;
    const handle = runtime.handle;
    const pos = handle.root.position;
    const fx = -Math.sin(p.yaw);
    const fz = -Math.cos(p.yaw);
    const rx = -fz;
    const rz = fx;
    const wet = race.weather === 'rain';
    const inTunnel = race.track.inTunnel(p.d);
    const rearX = pos.x - fx * 2.0;
    const rearZ = pos.z - fz * 2.0;
    const rearY = pos.y + 0.3;

    if (wet && !inTunnel && p.speed > 12) {
      runtime.sprayAcc += dt * (16 + p.speed * 0.65);
      let budget = 4;
      while (runtime.sprayAcc >= 1 && budget > 0) {
        runtime.sprayAcc -= 1;
        budget--;
        const side = budget % 2 === 0 ? 1 : -1;
        this.emitSprayPuff(
          rearX + rx * side * 0.72,
          rearY,
          rearZ + rz * side * 0.72,
          fx,
          fz,
          p.speed,
          1,
        );
      }
      if (runtime.sprayAcc > 3) runtime.sprayAcc = 3;
    }

    if (!wet && p.slip > 3.2 && p.speed > 7) {
      runtime.smokeAcc += dt * Math.min(34, 8 + p.slip * 9);
      let budget = 3;
      while (runtime.smokeAcc >= 1 && budget > 0) {
        runtime.smokeAcc -= 1;
        budget--;
        const side = Math.random() < 0.5 ? -1 : 1;
        this.effects.emit({
          x: rearX + rx * side * 0.76 + (Math.random() - 0.5) * 0.4,
          y: rearY,
          z: rearZ + rz * side * 0.76 + (Math.random() - 0.5) * 0.4,
          vx: fx * p.speed * 0.12 + (Math.random() - 0.5) * 1.4,
          vy: 0.7 + Math.random() * 1.1,
          vz: fz * p.speed * 0.12 + (Math.random() - 0.5) * 1.4,
          life: 0.55 + Math.random() * 0.4,
          sizeStart: 0.35,
          sizeEnd: 1.4 + Math.random() * 0.6,
          color: this.smokeColor,
          alpha: 0.22,
          gravity: 0.5,
          drag: 1.8,
          fadeIn: 0.08,
          fadeOut: 0.65,
        });
      }
      if (runtime.smokeAcc > 3) runtime.smokeAcc = 3;
    }

    if (p.offTrack && p.speed > 5) {
      runtime.dustAcc += dt * (10 + p.speed * 0.25);
      let budget = 3;
      while (runtime.dustAcc >= 1 && budget > 0) {
        runtime.dustAcc -= 1;
        budget--;
        const side = Math.random() < 0.5 ? -1 : 1;
        this.effects.emit({
          x: rearX + rx * side * 0.8,
          y: rearY,
          z: rearZ + rz * side * 0.8,
          vx: fx * p.speed * 0.1 + (Math.random() - 0.5) * 2.2,
          vy: 1.0 + Math.random() * 1.7,
          vz: fz * p.speed * 0.1 + (Math.random() - 0.5) * 2.2,
          life: 0.65 + Math.random() * 0.45,
          sizeStart: 0.4,
          sizeEnd: 1.7 + Math.random() * 0.7,
          color: this.dustColor,
          alpha: 0.24,
          gravity: 0.35,
          drag: 1.7,
          fadeIn: 0.08,
          fadeOut: 0.65,
        });
      }
      if (runtime.dustAcc > 3) runtime.dustAcc = 3;
    }

    if (p.damage > 55) {
      const severity = (p.damage - 55) / 45;
      runtime.engineAcc += dt * (2 + severity * severity * 22);
      let budget = 2;
      while (runtime.engineAcc >= 1 && budget > 0) {
        runtime.engineAcc -= 1;
        budget--;
        this.effects.emit({
          x: pos.x - fx * 0.15 + (Math.random() - 0.5) * 0.35,
          y: pos.y + 0.95,
          z: pos.z - fz * 0.15 + (Math.random() - 0.5) * 0.35,
          vx: -fx * p.speed * 0.08 + (Math.random() - 0.5) * 1.1,
          vy: 1.5 + Math.random() * 1.4,
          vz: -fz * p.speed * 0.08 + (Math.random() - 0.5) * 1.1,
          life: 0.7 + Math.random() * 0.5,
          sizeStart: 0.3,
          sizeEnd: 1.5 + Math.random() * 0.7,
          color: this.engineSmokeColor,
          alpha: 0.36,
          gravity: 0.8,
          drag: 1.5,
          fadeIn: 0.1,
          fadeOut: 0.6,
        });
      }
      if (runtime.engineAcc > 3) runtime.engineAcc = 3;
    }

    if (p.scrape > 0.28 && p.speed > 4) {
      runtime.scrapeAcc += dt * (26 + p.scrape * 72);
      const side = p.lat >= 0 ? 1 : -1;
      const contactX = pos.x + frame.nx * side * 1.0;
      const contactZ = pos.z + frame.nz * side * 1.0;
      let budget = 4;
      while (runtime.scrapeAcc >= 1 && budget > 0) {
        runtime.scrapeAcc -= 1;
        budget--;
        const color = Math.random() < 0.5 ? this.sparkHot : this.sparkOrange;
        this.effects.emit({
          x: contactX + (Math.random() - 0.5) * 0.3,
          y: pos.y + 0.26 + Math.random() * 0.3,
          z: contactZ + (Math.random() - 0.5) * 0.3,
          vx:
            p.vx * 0.32 - frame.nx * side * (0.5 + Math.random() * 2.2) + (Math.random() - 0.5) * 3,
          vy: 1.0 + Math.random() * 3.6,
          vz:
            p.vz * 0.32 - frame.nz * side * (0.5 + Math.random() * 2.2) + (Math.random() - 0.5) * 3,
          life: 0.2 + Math.random() * 0.25,
          sizeStart: 0.14 + Math.random() * 0.1,
          sizeEnd: 0.025,
          color,
          alpha: 1,
          gravity: -10,
          drag: 0.7,
          fadeIn: 0.01,
          fadeOut: 0.4,
        });
      }
      if (runtime.scrapeAcc > 4) runtime.scrapeAcc = 4;
    }
  }

  // -------------------------------------------------------------------------
  // Cameras
  // -------------------------------------------------------------------------

  private adaptiveFov(base: number, max = 98): number {
    const aspect = Math.max(0.4, this.camera.aspect || 1.6);
    if (aspect >= 1.55) return base;
    const halfBase = (base * Math.PI) / 360;
    const halfHorizontal = Math.atan(Math.tan(halfBase) * 1.5);
    const vertical = (2 * Math.atan(Math.tan(halfHorizontal) / aspect) * 180) / Math.PI;
    return clamp(vertical, base, max);
  }

  private updatePreviewCamera(dt: number): void {
    const player = this.cars.get('player');
    if (!player) return;
    this.modeTime += dt;
    const previewFov = this.adaptiveFov(this.previewCompact ? 61 : 41);
    if (Math.abs(this.camera.fov - previewFov) > 0.01) {
      this.camera.fov = previewFov;
      this.camera.updateProjectionMatrix();
    }
    const pos = player.handle.root.position;
    const yaw = this.previewYaw;
    const baseAngle = this.previewCompact ? 1.72 : 2.34;
    const sway = this.previewCompact ? 0.24 : 1.02;
    const baseRadius = this.previewCompact ? 6.7 : 9.5;
    const angle = yaw + this.previewSide * (baseAngle + Math.sin(this.modeTime * 0.16) * sway);
    const radius =
      baseRadius + Math.sin(this.modeTime * 0.11) * (this.previewCompact ? 0.18 : 0.26);
    const height = (this.previewCompact ? 2.5 : 2.35) + Math.sin(this.modeTime * 0.19) * 0.22;
    this.camera.position.set(
      pos.x + Math.sin(angle) * radius,
      pos.y + height,
      pos.z + Math.cos(angle) * radius,
    );
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const ahead = this.previewCompact ? 0.95 : 0.35;
    this.lookSmoothed.set(
      pos.x + fx * ahead,
      pos.y + (this.previewCompact ? 0.72 : 0.62),
      pos.z + fz * ahead,
    );
    this.camera.lookAt(this.lookSmoothed);
  }

  private applyBlendedCamera(
    desiredPos: Vector3,
    desiredLook: Vector3,
    dt: number,
    duration: number,
  ): void {
    if (this.chaseBlend < 1) {
      const rate = dt > 0 ? dt / Math.max(duration, 0.01) : 0;
      this.chaseBlend = Math.min(1, this.chaseBlend + rate);
      const e = smoothstep(this.chaseBlend);
      this.camera.position.lerpVectors(this.transitionPos, desiredPos, e);
      this.lookSmoothed.lerpVectors(this.transitionLook, desiredLook, e);
    } else {
      this.camera.position.copy(desiredPos);
      const k = dt > 0 ? 1 - Math.exp(-dt * 11) : 1;
      this.lookSmoothed.lerp(desiredLook, k);
    }
  }

  private updateRaceCamera(race: RaceSession, dt: number, time: number): void {
    if (!this.cars.get('player')) return;
    const pos = this.playerBasePos;
    const pose = this.renderPlayerPose;
    const fx = -Math.sin(pose.yaw);
    const fz = -Math.cos(pose.yaw);
    const speedRatio = clamp(pose.speed / Math.max(race.setup.vmax, 1), 0, 1.05);
    let fovTarget = 58;

    switch (this.cameraMode) {
      case 'grid': {
        const t = race.countdownElapsed;
        const progress = clamp(t / 5.4, 0, 1);
        const portrait = this.camera.aspect < 0.85;
        const angle = portrait
          ? pose.yaw - (0.34 + progress * 0.34 + Math.sin(t * 0.5) * 0.04)
          : pose.yaw + 0.36 + progress * 0.42 + Math.sin(t * 0.5) * 0.04;
        const radius = portrait ? 11.2 - progress * 0.6 : 10.6 - progress * 0.7;
        const height = (portrait ? 3.45 : 3.05) + Math.sin(t * 0.6) * 0.1;
        this.camera.position.set(
          pos.x + Math.sin(angle) * radius,
          pos.y + height,
          pos.z + Math.cos(angle) * radius,
        );
        const ahead = portrait ? 3.4 : 3.0;
        this.lookSmoothed.set(
          pos.x + fx * ahead,
          pos.y + (portrait ? 1.45 : 1.35),
          pos.z + fz * ahead,
        );
        this.camera.fov = this.adaptiveFov(50, portrait ? 86 : 98);
        this.camera.updateProjectionMatrix();
        this.chaseBlend = 1;
        this.camera.lookAt(this.lookSmoothed);
        return;
      }
      case 'close':
      case 'chase': {
        const close = this.cameraMode === 'close';
        const dist = close ? 5.5 : 7.4;
        const height = close ? 1.95 : 2.7;
        const ahead = close ? 6.5 : 8.2;
        if (dt > 0) {
          const diff = wrapAngle(pose.yaw - this.camYaw);
          this.camYaw += diff * (1 - Math.exp(-dt * 6.5));
        }
        this.desiredPos.set(
          pos.x + Math.sin(this.camYaw) * dist,
          pos.y + height,
          pos.z + Math.cos(this.camYaw) * dist,
        );
        this.desiredLook.set(pos.x + fx * ahead, pos.y + 1.0, pos.z + fz * ahead);
        fovTarget = this.adaptiveFov((close ? 60 : 57) + speedRatio * (close ? 9 : 11));
        this.applyBlendedCamera(this.desiredPos, this.desiredLook, dt, 0.65);
        break;
      }
      case 'hood': {
        this.desiredPos.set(pos.x + fx * 0.12, pos.y + 1.15, pos.z + fz * 0.12);
        this.desiredLook.set(pos.x + fx * 30, pos.y + 1.05, pos.z + fz * 30);
        fovTarget = this.adaptiveFov(68 + speedRatio * 9);
        this.applyBlendedCamera(this.desiredPos, this.desiredLook, dt, 0.32);
        break;
      }
      case 'results': {
        const angle = pose.yaw + 2.15 + this.modeTime * 0.16;
        const radius = 8.4;
        const height = 2.5;
        this.desiredPos.set(
          pos.x + Math.sin(angle) * radius,
          pos.y + height,
          pos.z + Math.cos(angle) * radius,
        );
        this.desiredLook.set(pos.x + fx * 0.2, pos.y + 0.64, pos.z + fz * 0.2);
        fovTarget = this.adaptiveFov(42);
        this.applyBlendedCamera(this.desiredPos, this.desiredLook, dt, 1.25);
        break;
      }
      default:
        return;
    }

    const fovK = dt > 0 ? 1 - Math.exp(-dt * 4.5) : 1;
    const nextFov = this.camera.fov + (fovTarget - this.camera.fov) * fovK;
    if (Math.abs(nextFov - this.camera.fov) > 0.0005) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }

    this.shake *= Math.exp(-dt * 4.6);
    if (this.shake < 0.0004) this.shake = 0;
    if (this.shake > 0) {
      const s = this.shake;
      this.camera.position.x += Math.sin(time * 93.1) * s;
      this.camera.position.y += Math.sin(time * 81.7 + 1.3) * s * 0.8;
      this.camera.position.z += Math.sin(time * 67.3 + 2.2) * s;
      this.lookSmoothed.x += Math.sin(time * 61.7) * s * 0.35;
      this.lookSmoothed.y += Math.sin(time * 73.9 + 0.7) * s * 0.25;
    }
    this.camera.lookAt(this.lookSmoothed);
  }

  // -------------------------------------------------------------------------
  // Frame entrypoints
  // -------------------------------------------------------------------------

  renderPreview(dt: number, time: number): void {
    if (!this.hasScene || !this.track) return;
    const step = clamp(dt, 0, 0.1);
    const player = this.cars.get('player');
    if (!player) return;
    this.updatePreviewCamera(step);
    this.scenery?.update(time);
    const pos = player.handle.root.position;
    this.atmosphere?.update(this.camera, { x: pos.x, y: pos.y, z: pos.z }, step, time, false);
    this.effects.update(step);
    this.renderFrame(step);
  }

  renderRace(race: RaceSession, dt: number, time: number, paused: boolean): void {
    if (!this.hasScene || !this.track) return;
    this.activeRace = race;
    this.worldMode = 'race';
    const step = paused ? 0 : clamp(dt, 0, 0.1);
    if (paused) this.shake = 0;
    const phase = race.phase;

    if (this.lastPhase !== phase) {
      if (
        phase === 'racing' &&
        (this.cameraMode === 'grid' ||
          this.cameraMode === 'preview' ||
          this.cameraMode === 'results')
      ) {
        this.transitionPos.copy(this.camera.position);
        this.transitionLook.copy(this.lookSmoothed);
        this.cameraMode = 'chase';
        this.chaseBlend = 0;
        this.modeTime = 0;
        this.camYaw = race.player.yaw;
      } else if ((phase === 'finished' || phase === 'retired') && this.cameraMode !== 'results') {
        this.transitionPos.copy(this.camera.position);
        this.transitionLook.copy(this.lookSmoothed);
        this.cameraMode = 'results';
        this.chaseBlend = 0;
        this.modeTime = 0;
      }
      this.lastPhase = phase;
    }

    this.trackScene?.setStartLights(phase === 'countdown' ? race.lightsOn : 0);
    this.syncCars(race, step, time);
    this.modeTime += step;
    this.updateRaceCamera(race, step, time);
    this.scenery?.update(time);

    const focus = {
      x: this.playerBasePos.x,
      y: this.playerBasePos.y,
      z: this.playerBasePos.z,
    };
    const inTunnel = race.track.inTunnel(race.player.d);
    this.atmosphere?.update(this.camera, focus, step, time, inTunnel);
    this.effects.update(step);
    this.renderFrame(step);
  }

  private renderFrame(delta: number): void {
    if (this.usePost) {
      this.composer.render(delta);
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  dispose(): void {
    this.resizeObserver.disconnect();
    this.disposeScene();
    this.effects.dispose();
    for (const runtime of this.cars.values()) {
      this.scene.remove(runtime.handle.root);
    }
    this.cars.clear();
    this.composer.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
