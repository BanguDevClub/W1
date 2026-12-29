import {
  advanceAi,
  assignAiLevels,
  type AiDriverState,
  type AiOtherCar,
  createAiDriver,
  estimateFlyingLapTime,
  type Rng,
} from './ai';
import {
  AI_DRIVERS,
  type AiLevel,
  type DifficultyPreset,
  DIFFICULTIES,
  DRIVERS,
  type DriverSpec,
  type GearboxMode,
  PLAYER_DRIVER,
  type RaceConfig,
  type TrackId,
  type TyreCompound,
  type Weather,
} from './config';
import { formatGap, formatLapTime } from './format';
import { buildGridSlots, getTrack, type TrackRuntime } from './tracks';
import {
  createVehicleSetup,
  createVehicleState,
  type DriverInput,
  EMPTY_INPUT,
  engineRpmFor,
  MAX_DAMAGE,
  placeVehicle,
  resetVehicleToTrack,
  revOnGrid,
  stepVehicle,
  type VehicleEvents,
  type VehicleSetup,
  type VehicleState,
} from './vehicle';

export const FIXED_STEP = 1 / 120;
export const PLAYER_GRID_SLOT = 3;
export const SECTOR_COUNT = 3;

export type RacePhase = 'countdown' | 'racing' | 'finished' | 'retired';
export type FinishReason = 'finished' | 'damage' | 'fuel';
export type SessionKind = 'race' | 'qualifying';
export type SectorTimes = [number | null, number | null, number | null];

export interface RaceSessionOptions {
  /** Overrides `config.laps`; used by Grand Prix weekend stages. */
  laps?: number;
  /** Qualifying sessions classify the field by best lap instead of race order. */
  session?: SessionKind;
  /** Driver IDs in starting order (P1 first). Missing drivers fill the remaining slots. */
  gridOrder?: readonly string[];
  /** Display label such as RACE, SPRINT, FEATURE or QUALIFYING. */
  label?: string;
}

export type RaceEvent =
  | { type: 'go' }
  | { type: 'shift'; direction: 'up' | 'down' }
  | { type: 'wall'; strength: number; damage: number }
  | { type: 'collision'; strength: number; damage: number }
  | { type: 'offTrack' }
  | {
      type: 'lapComplete';
      lapTime: number;
      personalBest: boolean;
      sessionBest: boolean;
      finalLap: boolean;
      lapsCompleted: number;
    }
  | { type: 'fastestLap'; driver: DriverSpec; lapTime: number; isPlayer: boolean }
  | { type: 'tyreCritical' }
  | { type: 'fuelLow' }
  | { type: 'fuelEmpty' }
  | { type: 'damageCritical' }
  | { type: 'positionChange'; gained: boolean; position: number }
  | { type: 'finished'; reason: FinishReason };

export interface AiRacer {
  state: AiDriverState;
  lapsCompleted: number;
  lapStartTime: number;
  lastLap: number | null;
  bestLap: number | null;
  lapTimes: number[];
  finishTime: number | null;
  contactCooldown: number;
  /** Grid distance used to measure distance covered by this rival. */
  startD: number;
  /** Theoretical flying lap used to rank rivals in qualifying. */
  qualifyingTime: number;
}

export interface StandingRow {
  position: number;
  driver: DriverSpec;
  isPlayer: boolean;
  gapText: string;
  lapsCompleted: number;
  bestLap: number | null;
  finished: boolean;
}

/** Interpolated player pose used only for rendering between fixed steps. */
export interface PlayerRenderPose {
  x: number;
  z: number;
  yaw: number;
  d: number;
  speed: number;
}

/** Interpolated AI pose used only for rendering between fixed steps. */
export interface AiRenderPose {
  d: number;
  lat: number;
  speed: number;
}

export interface ResultRow {
  position: number | null;
  driver: DriverSpec;
  isPlayer: boolean;
  lapsCompleted: number;
  bestLap: number | null;
  totalTime: number | null;
  timeText: string;
  gapText: string;
  status: 'finished' | 'classified' | 'retired';
  fastestLap: boolean;
}

export interface RaceStats {
  bestLap: number | null;
  lastLap: number | null;
  topSpeedKmh: number;
  averageSpeedKmh: number;
  bestSectors: SectorTimes;
  lastSectors: SectorTimes;
  cornerTime: number;
  straightTime: number;
  lapTimes: number[];
  fuelRemaining: number;
  fuelPct: number;
  tyreWear: number;
  tyreTemp: number;
  tyre: TyreCompound;
  damage: number;
  lapsCompleted: number;
  lapsLed: number;
  gearbox: GearboxMode;
}

/** Per-driver car and race telemetry, recorded for every car in the field. */
export interface DriverMetrics {
  driver: DriverSpec;
  isPlayer: boolean;
  position: number | null;
  lapsCompleted: number;
  bestLap: number | null;
  lastLap: number | null;
  lapTimes: number[];
  bestSectors: SectorTimes;
  lastSectors: SectorTimes;
  averageSpeedKmh: number;
  topSpeedKmh: number;
  cornerTime: number;
  straightTime: number;
  distanceKm: number;
  finished: boolean;
  retired: boolean;
  aiLevel: AiLevel | null;
}

export interface RaceSummary {
  reason: FinishReason;
  headline: 'VICTORY' | 'PODIUM' | 'POLE' | 'CLASSIFIED' | 'RETIRED';
  position: number | null;
  rows: ResultRow[];
  fastestLap: { driver: DriverSpec; time: number; lapNumber: number; isPlayer: boolean } | null;
  stats: RaceStats;
  driverMetrics: DriverMetrics[];
  raceTime: number;
  totalLaps: number;
  trackId: TrackId;
  weather: Weather;
  difficulty: RaceConfig['difficulty'];
  sessionKind: SessionKind;
  sessionLabel: string;
}

interface AiTelemetry {
  topSpeed: number;
  bestSectors: SectorTimes;
  lastSectors: SectorTimes;
  currentSectors: SectorTimes;
  currentSector: number;
  sectorStartTime: number;
  cornerTime: number;
  straightTime: number;
  lapCornerTime: number;
  lapStraightTime: number;
  lastLapCornerTime: number | null;
  lastLapStraightTime: number | null;
}

interface LiveEntry {
  isPlayer: boolean;
  driver: DriverSpec;
  d: number;
  speed: number;
  finishTime: number | null;
  lapsCompleted: number;
  bestLap: number | null;
  retired: boolean;
}

export interface MulberryRng extends Rng {
  (): number;
}

export function mulberry32(seed: number): MulberryRng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function createAiTelemetry(): AiTelemetry {
  return {
    topSpeed: 0,
    bestSectors: [null, null, null],
    lastSectors: [null, null, null],
    currentSectors: [null, null, null],
    currentSector: 0,
    sectorStartTime: 0,
    cornerTime: 0,
    straightTime: 0,
    lapCornerTime: 0,
    lapStraightTime: 0,
    lastLapCornerTime: null,
    lastLapStraightTime: null,
  };
}

export class RaceSession {
  readonly config: RaceConfig;
  readonly track: TrackRuntime;
  readonly weather: Weather;
  readonly gearbox: GearboxMode;
  readonly difficulty: DifficultyPreset;
  readonly setup: VehicleSetup;
  readonly laps: number;
  readonly totalDistance: number;
  readonly sessionKind: SessionKind;
  readonly sessionLabel: string;
  readonly gridOrder: readonly string[];
  readonly startD: number;
  readonly player: VehicleState;
  readonly aiRacers: readonly AiRacer[];
  readonly lightsOutAt: number;
  readonly seed: number;

  phase: RacePhase = 'countdown';
  finishReason: FinishReason | null = null;
  countdownElapsed = 0;
  lightsOn = 0;
  raceTime = 0;
  summary: RaceSummary | null = null;

  // Player timing & progress
  lapsCompleted = 0;
  lapStartTime = 0;
  lastLap: number | null = null;
  bestLap: number | null = null;
  lapTimes: number[] = [];
  finishTime: number | null = null;
  topSpeed = 0;
  lapsLed = 0;
  overallFastest: {
    driver: DriverSpec;
    time: number;
    lapNumber: number;
    isPlayer: boolean;
  } | null = null;

  // Sectors and driving-time telemetry
  bestSectors: SectorTimes = [null, null, null];
  lastSectors: SectorTimes = [null, null, null];
  currentSectors: SectorTimes = [null, null, null];
  currentSector = 0;
  totalCornerTime = 0;
  totalStraightTime = 0;
  lapCornerTime = 0;
  lapStraightTime = 0;
  lastLapCornerTime: number | null = null;
  lastLapStraightTime: number | null = null;

  private readonly rng: MulberryRng;
  private readonly aiTelemetry: AiTelemetry[];
  private readonly input: DriverInput = { ...EMPTY_INPUT };
  private readonly pendingShift = { up: false, down: false };
  private readonly events: RaceEvent[] = [];
  private readonly playerPrev: PlayerRenderPose;
  private readonly aiPrev: AiRenderPose[];
  private accumulator = 0;
  private sectorStartTime = 0;
  private lastPlayerPosition = 1;
  private wrongWayTimer = 0;
  private fuelStallTimer = 0;
  private warnedTyre = false;
  private warnedFuel = false;
  private warnedFuelEmpty = false;
  private warnedDamage = false;

  constructor(config: RaceConfig, options: RaceSessionOptions = {}) {
    this.config = config;
    this.track = getTrack(config.trackId);
    this.weather = config.weather;
    this.gearbox = config.gearbox;
    this.difficulty = DIFFICULTIES[config.difficulty];
    this.sessionKind = options.session ?? 'race';
    this.sessionLabel =
      options.label ?? (this.sessionKind === 'qualifying' ? 'QUALIFYING' : 'RACE');
    this.laps = options.laps ?? config.laps;
    this.totalDistance = this.track.length * this.laps;
    this.seed = (config.seed ?? (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0) >>> 0;
    this.rng = mulberry32(this.seed);

    this.setup = createVehicleSetup(this.track, {
      weather: config.weather,
      gearbox: config.gearbox,
      tyre: config.tyre,
      laps: this.laps,
    });
    this.player = createVehicleState(this.setup);

    this.gridOrder = this.resolveGridOrder(options.gridOrder);
    const grid = buildGridSlots(this.track, DRIVERS.length);
    const playerGridIndex = Math.max(0, this.gridOrder.indexOf(PLAYER_DRIVER.id));
    const playerSlot = grid[playerGridIndex] ?? { d: -36, lat: 2 };
    this.startD = playerSlot.d;
    placeVehicle(this.player, this.track, playerSlot.d, playerSlot.lat);
    this.playerPrev = {
      x: this.player.x,
      z: this.player.z,
      yaw: this.player.yaw,
      d: this.player.d,
      speed: this.player.speed,
    };
    this.lastPlayerPosition = playerGridIndex + 1;

    const aiLevels = assignAiLevels(this.difficulty, AI_DRIVERS.length, this.rng);
    const racers: AiRacer[] = [];
    for (let i = 0; i < AI_DRIVERS.length; i++) {
      const driver = AI_DRIVERS[i];
      if (!driver) continue;
      const gridIndex = Math.max(0, this.gridOrder.indexOf(driver.id));
      const slot = grid[gridIndex] ?? { d: -9, lat: 0 };
      const quality = clamp(1 - i * 0.042 + (this.rng() - 0.5) * 0.04, 0.15, 1);
      const state = createAiDriver({
        driver,
        slot: gridIndex,
        quality,
        aiLevel: aiLevels[i] ?? 'easy',
        track: this.track,
        weather: this.weather,
        startD: slot.d,
        startLat: slot.lat,
        rng: this.rng,
      });
      racers.push({
        state,
        startD: slot.d,
        lapsCompleted: 0,
        lapStartTime: 0,
        lastLap: null,
        bestLap: null,
        lapTimes: [],
        finishTime: null,
        contactCooldown: 0,
        qualifyingTime: estimateFlyingLapTime(this.track, state.profile),
      });
    }
    this.aiRacers = racers;
    this.aiTelemetry = racers.map(() => createAiTelemetry());
    this.aiPrev = racers.map((racer) => ({
      d: racer.state.d,
      lat: racer.state.lat,
      speed: racer.state.speed,
    }));

    // 0.7s before the first light, 0.65s between lights, then a random hold.
    this.lightsOutAt = 0.7 + 4 * 0.65 + 0.65 + 0.75 + this.rng() * 0.95;
  }

  private resolveGridOrder(requested: readonly string[] | undefined): string[] {
    const allIds = DRIVERS.map((driver) => driver.id);
    const order: string[] = [];
    const seen = new Set<string>();
    if (requested && requested.length > 0) {
      for (const id of requested) {
        if (!allIds.includes(id) || seen.has(id)) continue;
        order.push(id);
        seen.add(id);
      }
    }
    if (order.length === 0) {
      const aiIds = AI_DRIVERS.map((driver) => driver.id);
      const playerSlot = Math.min(PLAYER_GRID_SLOT, DRIVERS.length - 1);
      aiIds.splice(playerSlot, 0, PLAYER_DRIVER.id);
      return aiIds;
    }
    for (const id of allIds) {
      if (seen.has(id)) continue;
      order.push(id);
      seen.add(id);
    }
    return order;
  }

  get totalCars(): number {
    return this.aiRacers.length + 1;
  }

  get currentLap(): number {
    return Math.min(this.laps, this.lapsCompleted + 1);
  }

  get currentLapTime(): number {
    if (this.phase === 'countdown') return 0;
    return Math.max(0, this.raceTime - this.lapStartTime);
  }

  /** Live average speed over the race distance covered so far. */
  get averageSpeed(): number {
    if (this.phase === 'countdown' || this.raceTime <= 0) return 0;
    const distance = Math.max(0, this.player.d - this.startD);
    return distance / this.raceTime;
  }

  /** Elapsed time in the currently active sector. */
  get currentSectorElapsed(): number {
    if (this.phase === 'countdown') return 0;
    return Math.max(0, this.raceTime - this.sectorStartTime);
  }

  get fuelPct(): number {
    return clamp((this.player.fuel / Math.max(0.01, this.player.fuelStart)) * 100, 0, 100);
  }

  get wrongWay(): boolean {
    return this.wrongWayTimer > 0.9 && this.phase === 'racing';
  }

  get position(): number {
    if (this.summary?.position) return this.summary.position;
    const order = this.liveOrder();
    const index = order.findIndex((entry) => entry.isPlayer);
    return index >= 0 ? index + 1 : this.lastPlayerPosition;
  }

  /** Interpolation factor between the previous and current fixed step for rendering. */
  get renderAlpha(): number {
    if (this.phase !== 'racing') return 1;
    return clamp(this.accumulator / FIXED_STEP, 0, 1);
  }

  /** Writes the player pose interpolated between the last two fixed steps. */
  playerRenderPose(out: PlayerRenderPose): void {
    const prev = this.playerPrev;
    const cur = this.player;
    const alpha = this.renderAlpha;
    out.x = prev.x + (cur.x - prev.x) * alpha;
    out.z = prev.z + (cur.z - prev.z) * alpha;
    const yawDelta = Math.atan2(Math.sin(cur.yaw - prev.yaw), Math.cos(cur.yaw - prev.yaw));
    out.yaw = prev.yaw + yawDelta * alpha;
    out.d = prev.d + (cur.d - prev.d) * alpha;
    out.speed = Math.max(0, prev.speed + (cur.speed - prev.speed) * alpha);
  }

  /** Writes an AI racer pose interpolated between the last two fixed steps. */
  aiRenderPose(index: number, out: AiRenderPose): void {
    const racer = this.aiRacers[index];
    const prev = this.aiPrev[index];
    if (!racer || !prev) {
      out.d = racer?.state.d ?? 0;
      out.lat = racer?.state.lat ?? 0;
      out.speed = racer?.state.speed ?? 0;
      return;
    }
    const alpha = this.renderAlpha;
    out.d = prev.d + (racer.state.d - prev.d) * alpha;
    out.lat = prev.lat + (racer.state.lat - prev.lat) * alpha;
    out.speed = Math.max(0, prev.speed + (racer.state.speed - prev.speed) * alpha);
  }

  private capturePlayerPrevious(): void {
    const p = this.player;
    this.playerPrev.x = p.x;
    this.playerPrev.z = p.z;
    this.playerPrev.yaw = p.yaw;
    this.playerPrev.d = p.d;
    this.playerPrev.speed = p.speed;
  }

  private captureAiPrevious(): void {
    for (let i = 0; i < this.aiRacers.length; i++) {
      const racer = this.aiRacers[i];
      const prev = this.aiPrev[i];
      if (!racer || !prev) continue;
      prev.d = racer.state.d;
      prev.lat = racer.state.lat;
      prev.speed = racer.state.speed;
    }
  }

  setInput(patch: Partial<DriverInput>): void {
    if (typeof patch.throttle === 'number' && Number.isFinite(patch.throttle)) {
      this.input.throttle = clamp(patch.throttle, 0, 1);
    }
    if (typeof patch.brake === 'number' && Number.isFinite(patch.brake)) {
      this.input.brake = clamp(patch.brake, 0, 1);
    }
    if (typeof patch.steer === 'number' && Number.isFinite(patch.steer)) {
      this.input.steer = clamp(patch.steer, -1, 1);
    }
    if (typeof patch.handbrake === 'boolean') {
      this.input.handbrake = patch.handbrake;
    }
  }

  resetInput(): void {
    this.input.throttle = 0;
    this.input.brake = 0;
    this.input.steer = 0;
    this.input.handbrake = false;
  }

  requestShift(direction: 'up' | 'down'): void {
    if (direction === 'up') this.pendingShift.up = true;
    else this.pendingShift.down = true;
  }

  /** Put a stranded car back on the centreline at the cost of a little damage and speed. */
  recoverPlayer(): VehicleEvents | null {
    if (this.phase !== 'racing' || this.player.retired || this.player.resetCooldown > 0) {
      return null;
    }
    const events = resetVehicleToTrack(this.player, this.track);
    this.capturePlayerPrevious();
    this.wrongWayTimer = 0;
    if (events.retired) {
      this.finishRace('damage');
    } else {
      this.updatePlayerPosition();
    }
    return events;
  }

  drainEvents(): RaceEvent[] {
    return this.events.splice(0, this.events.length);
  }

  getStandings(): StandingRow[] {
    const order = this.liveOrder();
    return order.map((entry, index) => {
      let gapText = index === 0 ? (entry.finishTime !== null ? 'WINNER' : 'LEADER') : '';
      if (index > 0) {
        const ahead = order[index - 1];
        if (ahead) {
          if (entry.finishTime !== null && ahead.finishTime !== null) {
            gapText = formatGap(entry.finishTime - ahead.finishTime, 3);
          } else {
            const distanceGap = ahead.d - entry.d;
            if (distanceGap > this.track.length) {
              gapText = `+${Math.floor(distanceGap / this.track.length)} LAP`;
            } else {
              gapText = formatGap(distanceGap / Math.max(entry.speed, 22), 3);
            }
          }
        }
      }
      return {
        position: index + 1,
        driver: entry.driver,
        isPlayer: entry.isPlayer,
        gapText,
        lapsCompleted: Math.min(entry.lapsCompleted, this.laps),
        bestLap: entry.bestLap,
        finished: entry.finishTime !== null,
      };
    });
  }

  /** Snapshot of car and race telemetry for all drivers, ordered by live position. */
  getDriverMetrics(): DriverMetrics[] {
    const positions = new Map<string, number>();
    for (const row of this.getStandings()) positions.set(row.driver.id, row.position);

    const metrics: DriverMetrics[] = [
      this.playerDriverMetrics(positions.get(PLAYER_DRIVER.id) ?? null),
    ];
    for (let i = 0; i < this.aiRacers.length; i++) {
      const racer = this.aiRacers[i];
      const telemetry = this.aiTelemetry[i];
      if (!racer || !telemetry) continue;
      metrics.push(
        this.aiDriverMetrics(racer, telemetry, positions.get(racer.state.driver.id) ?? null),
      );
    }
    metrics.sort((a, b) => {
      const pa = a.position ?? Number.MAX_SAFE_INTEGER;
      const pb = b.position ?? Number.MAX_SAFE_INTEGER;
      if (pa !== pb) return pa - pb;
      return a.driver.code.localeCompare(b.driver.code);
    });
    return metrics;
  }

  update(dt: number): void {
    const safeDt = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 0;
    if (safeDt <= 0) return;

    if (this.phase === 'countdown') {
      this.countdownElapsed += safeDt;
      revOnGrid(this.player, this.input.throttle, this.setup.gearbox);
      if (this.countdownElapsed >= this.lightsOutAt) {
        this.phase = 'racing';
        this.lightsOn = 0;
        this.raceTime = 0;
        this.accumulator = 0;
        this.player.rpmNorm = 0.2;
        this.player.rpm = engineRpmFor(0.2);
        this.player.throttle = 0;
        this.pendingShift.up = false;
        this.pendingShift.down = false;
        this.lastPlayerPosition = this.position;
        this.capturePlayerPrevious();
        this.captureAiPrevious();
        this.events.push({ type: 'go' });
        return;
      }
      const firstLightAt = 0.7;
      const lightInterval = 0.65;
      this.lightsOn =
        this.countdownElapsed < firstLightAt
          ? 0
          : Math.min(5, Math.floor((this.countdownElapsed - firstLightAt) / lightInterval) + 1);
      return;
    }

    if (this.phase !== 'racing') return;

    this.accumulator += safeDt;
    let steps = 0;
    while (this.accumulator >= FIXED_STEP && steps < 12 && this.phase === 'racing') {
      this.stepFixed(FIXED_STEP);
      this.accumulator -= FIXED_STEP;
      steps++;
    }
    if (steps >= 12) this.accumulator = 0;
  }

  private stepFixed(dt: number): void {
    this.capturePlayerPrevious();
    this.captureAiPrevious();
    this.raceTime += dt;

    for (const racer of this.aiRacers) {
      racer.contactCooldown = Math.max(0, racer.contactCooldown - dt);
    }

    const playerSnapshot: AiOtherCar = {
      d: this.player.d,
      lat: this.player.lat,
      speed: this.player.speed,
    };
    const aiSnapshots: AiOtherCar[] = this.aiRacers.map((racer) => ({
      d: racer.state.d,
      lat: racer.state.lat,
      speed: racer.state.speed,
    }));

    for (let i = 0; i < this.aiRacers.length; i++) {
      const racer = this.aiRacers[i];
      if (!racer) continue;
      const others: AiOtherCar[] = [playerSnapshot];
      for (let j = 0; j < aiSnapshots.length; j++) {
        if (j === i) continue;
        const snapshot = aiSnapshots[j];
        if (snapshot) others.push(snapshot);
      }
      advanceAi(
        racer.state,
        this.track,
        dt,
        { raceTime: this.raceTime, playerD: this.player.d, others },
        this.rng,
      );
    }

    const shifts = { up: this.pendingShift.up, down: this.pendingShift.down };
    this.pendingShift.up = false;
    this.pendingShift.down = false;
    const vehicleEvents = stepVehicle(this.player, this.input, shifts, this.track, this.setup, dt);
    this.handleVehicleEvents(vehicleEvents);
    if (this.phase !== 'racing') return;

    this.topSpeed = Math.max(this.topSpeed, this.player.speed);
    this.updateWarnings();
    this.updatePlayerMetrics(dt);

    for (let i = 0; i < this.aiRacers.length; i++) {
      const racer = this.aiRacers[i];
      const telemetry = this.aiTelemetry[i];
      if (!racer || !telemetry) continue;
      this.updateAiTelemetry(racer, telemetry, dt);
      this.updateAiProgress(racer, telemetry);
    }

    this.resolvePlayerCollisions();
    if (this.phase !== 'racing') return;
    this.resolveAiCollisions();

    this.updatePlayerProgress();
    if (this.phase !== 'racing') return;

    if (this.player.fuel <= 0.0005) {
      if (this.player.speed < 1.5) this.fuelStallTimer += dt;
      else this.fuelStallTimer = Math.max(0, this.fuelStallTimer - dt * 2);
      if (this.fuelStallTimer > 1.2) {
        this.finishRace('fuel');
        return;
      }
    } else {
      this.fuelStallTimer = 0;
    }

    const frame = this.track.sampleAt(this.player.s);
    const forwardDot =
      -Math.sin(this.player.yaw) * frame.tx + -Math.cos(this.player.yaw) * frame.tz;
    if (forwardDot < -0.25 && this.player.speed > 4) {
      this.wrongWayTimer += dt;
    } else {
      this.wrongWayTimer = Math.max(0, this.wrongWayTimer - dt * 3);
    }

    this.updatePlayerPosition();
  }

  private handleVehicleEvents(events: VehicleEvents): void {
    if (events.shift) {
      this.events.push({ type: 'shift', direction: events.shift });
    }
    if (events.wallImpact > 0) {
      this.events.push({ type: 'wall', strength: events.wallImpact, damage: events.damageTaken });
    }
    if (events.offTrackEntered) {
      this.events.push({ type: 'offTrack' });
    }
    if (events.retired) {
      this.finishRace('damage');
    }
  }

  private updateWarnings(): void {
    if (!this.warnedFuel && this.fuelPct <= 15) {
      this.warnedFuel = true;
      this.events.push({ type: 'fuelLow' });
    }
    if (!this.warnedFuelEmpty && this.player.fuel <= 0.001) {
      this.warnedFuelEmpty = true;
      this.events.push({ type: 'fuelEmpty' });
    }
    if (!this.warnedTyre && this.player.tyreWear <= 20) {
      this.warnedTyre = true;
      this.events.push({ type: 'tyreCritical' });
    }
    if (!this.warnedDamage && this.player.damage >= 70) {
      this.warnedDamage = true;
      this.events.push({ type: 'damageCritical' });
    }
  }

  private recordBestSectorIn(target: SectorTimes, index: number, time: number): void {
    const previous = target[index] ?? null;
    if (previous === null || time < previous) target[index] = time;
  }

  private updatePlayerMetrics(dt: number): void {
    if (this.phase !== 'racing' || this.player.retired) return;
    if (this.track.isCornerAt(this.player.s)) {
      this.totalCornerTime += dt;
      this.lapCornerTime += dt;
    } else {
      this.totalStraightTime += dt;
      this.lapStraightTime += dt;
    }

    const length = this.track.length;
    while (this.currentSector < SECTOR_COUNT - 1) {
      const boundary =
        this.lapsCompleted * length + ((this.currentSector + 1) * length) / SECTOR_COUNT;
      if (this.player.d < boundary) break;
      const split = Math.max(0, this.raceTime - this.sectorStartTime);
      this.currentSectors[this.currentSector] = split;
      this.recordBestSectorIn(this.bestSectors, this.currentSector, split);
      this.currentSector += 1;
      this.sectorStartTime = this.raceTime;
    }
  }

  private updateAiTelemetry(racer: AiRacer, telemetry: AiTelemetry, dt: number): void {
    telemetry.topSpeed = Math.max(telemetry.topSpeed, racer.state.speed);
    if (racer.finishTime !== null) return;

    if (this.track.isCornerAt(racer.state.d)) {
      telemetry.cornerTime += dt;
      telemetry.lapCornerTime += dt;
    } else {
      telemetry.straightTime += dt;
      telemetry.lapStraightTime += dt;
    }

    const length = this.track.length;
    while (telemetry.currentSector < SECTOR_COUNT - 1) {
      const boundary =
        racer.lapsCompleted * length + ((telemetry.currentSector + 1) * length) / SECTOR_COUNT;
      if (racer.state.d < boundary) break;
      const split = Math.max(0, this.raceTime - telemetry.sectorStartTime);
      telemetry.currentSectors[telemetry.currentSector] = split;
      this.recordBestSectorIn(telemetry.bestSectors, telemetry.currentSector, split);
      telemetry.currentSector += 1;
      telemetry.sectorStartTime = this.raceTime;
    }
  }

  private updateAiProgress(racer: AiRacer, telemetry: AiTelemetry): void {
    const length = this.track.length;
    while (racer.finishTime === null && racer.state.d >= (racer.lapsCompleted + 1) * length) {
      const lapTime = this.raceTime - racer.lapStartTime;
      const finalSplit = Math.max(0, this.raceTime - telemetry.sectorStartTime);
      telemetry.currentSectors[2] = finalSplit;
      this.recordBestSectorIn(telemetry.bestSectors, 2, finalSplit);
      telemetry.lastSectors = [
        telemetry.currentSectors[0],
        telemetry.currentSectors[1],
        finalSplit,
      ];
      telemetry.currentSectors = [null, null, null];
      telemetry.currentSector = 0;
      telemetry.sectorStartTime = this.raceTime;
      telemetry.lastLapCornerTime = telemetry.lapCornerTime;
      telemetry.lastLapStraightTime = telemetry.lapStraightTime;
      telemetry.lapCornerTime = 0;
      telemetry.lapStraightTime = 0;

      racer.lastLap = lapTime;
      racer.lapTimes.push(lapTime);
      if (racer.bestLap === null || lapTime < racer.bestLap) racer.bestLap = lapTime;
      racer.lapsCompleted += 1;
      racer.lapStartTime = this.raceTime;

      const sessionBest =
        this.sessionKind === 'race' &&
        this.considerOverallFastest(racer.state.driver, lapTime, racer.lapsCompleted);
      if (sessionBest) {
        this.events.push({
          type: 'fastestLap',
          driver: racer.state.driver,
          lapTime,
          isPlayer: false,
        });
      }

      if (racer.lapsCompleted >= this.laps) {
        racer.finishTime = this.raceTime;
        racer.state.finished = true;
        racer.state.finishTime = this.raceTime;
        break;
      }
    }
  }

  private updatePlayerProgress(): void {
    const length = this.track.length;
    while (this.phase === 'racing' && this.player.d >= (this.lapsCompleted + 1) * length) {
      const lapTime = this.raceTime - this.lapStartTime;
      const finalSplit = Math.max(0, this.raceTime - this.sectorStartTime);
      this.currentSectors[2] = finalSplit;
      this.recordBestSectorIn(this.bestSectors, 2, finalSplit);
      this.lastSectors = [this.currentSectors[0], this.currentSectors[1], finalSplit];
      this.currentSectors = [null, null, null];
      this.currentSector = 0;
      this.sectorStartTime = this.raceTime;
      this.lastLapCornerTime = this.lapCornerTime;
      this.lastLapStraightTime = this.lapStraightTime;
      this.lapCornerTime = 0;
      this.lapStraightTime = 0;

      this.lastLap = lapTime;
      this.lapTimes.push(lapTime);
      const personalBest = this.bestLap === null || lapTime < this.bestLap;
      if (personalBest) this.bestLap = lapTime;
      this.lapsCompleted += 1;
      this.lapStartTime = this.raceTime;
      const sessionBest = this.considerOverallFastest(PLAYER_DRIVER, lapTime, this.lapsCompleted);
      const finalLap = this.lapsCompleted === this.laps - 1;

      const order = this.liveOrder();
      if (order[0]?.isPlayer) this.lapsLed += 1;

      this.events.push({
        type: 'lapComplete',
        lapTime,
        personalBest,
        sessionBest,
        finalLap,
        lapsCompleted: this.lapsCompleted,
      });

      if (this.lapsCompleted >= this.laps) {
        this.finishTime = this.raceTime;
        this.finishRace('finished');
        break;
      }
    }
  }

  private considerOverallFastest(driver: DriverSpec, lapTime: number, lapNumber: number): boolean {
    if (this.overallFastest === null || lapTime < this.overallFastest.time) {
      this.overallFastest = {
        driver,
        time: lapTime,
        lapNumber,
        isPlayer: driver.isPlayer === true,
      };
      return true;
    }
    return false;
  }

  private resolvePlayerCollisions(): void {
    if (this.player.collisionCooldown > 0 || this.phase !== 'racing') return;
    const maxAiLat = Math.max(1.5, this.track.def.halfWidth - 1.85);
    for (const racer of this.aiRacers) {
      const ai = racer.state;
      const longGap = ai.d - this.player.d;
      const latGap = ai.lat - this.player.lat;
      if (Math.abs(longGap) >= 4.7 || Math.abs(latGap) >= 2.05 || racer.contactCooldown > 0) {
        continue;
      }

      const closing = Math.abs(this.player.speed - ai.speed);
      const pushDir = Math.abs(latGap) < 0.25 ? (this.player.lat >= 0 ? -1 : 1) : Math.sign(latGap);
      ai.lat = clamp(ai.lat + pushDir * 0.5, -maxAiLat, maxAiLat);

      const frame = this.track.sampleAt(this.player.s);
      const playerPush = -pushDir * 0.32;
      this.player.x += frame.nx * playerPush;
      this.player.z += frame.nz * playerPush;
      this.player.vx += frame.nx * playerPush * 3.5;
      this.player.vz += frame.nz * playerPush * 3.5;

      if (longGap > 0) {
        const keep = 1 - clamp(0.05 + closing * 0.008, 0.05, 0.2);
        this.player.speed *= keep;
        this.player.vx *= keep;
        this.player.vz *= keep;
        ai.speed *= 1.02;
      } else {
        ai.speed *= 1 - clamp(0.05 + closing * 0.01, 0.05, 0.22);
        const keep = 0.985;
        this.player.speed *= keep;
        this.player.vx *= keep;
        this.player.vz *= keep;
      }

      const strength = clamp(closing / 18 + 0.25, 0.25, 1.8);
      const damageAdd = clamp(2.5 + strength * 6.5, 2.5, 14) * (1 - this.player.damage * 0.003);
      this.player.damage = Math.min(MAX_DAMAGE, this.player.damage + damageAdd);
      this.player.collisionCooldown = 0.75;
      this.player.wallCooldown = Math.max(this.player.wallCooldown, 0.3);
      racer.contactCooldown = 0.85;
      this.events.push({ type: 'collision', strength, damage: damageAdd });

      if (this.player.damage >= MAX_DAMAGE) {
        this.player.damage = MAX_DAMAGE;
        this.finishRace('damage');
      }
      return;
    }
  }

  private resolveAiCollisions(): void {
    const maxLat = Math.max(1.5, this.track.def.halfWidth - 1.85);
    for (let i = 0; i < this.aiRacers.length; i++) {
      const first = this.aiRacers[i];
      if (!first) continue;
      for (let j = i + 1; j < this.aiRacers.length; j++) {
        const second = this.aiRacers[j];
        if (!second) continue;
        const longGap = second.state.d - first.state.d;
        const latGap = second.state.lat - first.state.lat;
        if (Math.abs(longGap) >= 4.6 || Math.abs(latGap) >= 1.75) continue;

        const leader = longGap >= 0 ? first : second;
        const follower = leader === first ? second : first;
        follower.state.speed = Math.min(
          follower.state.speed,
          Math.max(leader.state.speed * 0.93, 8),
        );
        const dir = Math.abs(latGap) < 0.2 ? (follower.state.lat >= 0 ? -1 : 1) : Math.sign(latGap);
        follower.state.lat = clamp(follower.state.lat + dir * 0.11, -maxLat, maxLat);
        leader.state.lat = clamp(leader.state.lat - dir * 0.025, -maxLat, maxLat);
      }
    }
  }

  private updatePlayerPosition(): void {
    const order = this.liveOrder();
    const index = order.findIndex((entry) => entry.isPlayer);
    if (index < 0) return;
    const next = index + 1;
    if (next !== this.lastPlayerPosition) {
      const gained = next < this.lastPlayerPosition;
      this.lastPlayerPosition = next;
      this.events.push({ type: 'positionChange', gained, position: next });
    }
  }

  private finishRace(reason: FinishReason): void {
    if (this.phase !== 'racing') return;
    this.finishReason = reason;
    this.phase = reason === 'finished' ? 'finished' : 'retired';
    if (reason !== 'finished') {
      this.player.retired = true;
      this.player.vx = 0;
      this.player.vz = 0;
      this.player.speed = 0;
      this.player.throttle = 0;
      this.player.brake = 0;
    }
    this.summary = this.buildSummary(reason);
    this.events.push({ type: 'finished', reason });
  }

  private liveEntries(): LiveEntry[] {
    const entries: LiveEntry[] = [
      {
        isPlayer: true,
        driver: PLAYER_DRIVER,
        d: this.player.d,
        speed: this.player.speed,
        finishTime: this.finishTime,
        lapsCompleted: Math.min(this.lapsCompleted, this.laps),
        bestLap: this.bestLap,
        retired: this.phase === 'retired' || this.player.retired,
      },
    ];
    for (const racer of this.aiRacers) {
      entries.push({
        isPlayer: false,
        driver: racer.state.driver,
        d: racer.state.d,
        speed: racer.state.speed,
        finishTime: racer.finishTime,
        lapsCompleted: Math.min(racer.lapsCompleted, this.laps),
        bestLap: racer.bestLap,
        retired: false,
      });
    }
    return entries;
  }

  private static compareEntries(a: LiveEntry, b: LiveEntry): number {
    if (a.finishTime !== null && b.finishTime !== null) return a.finishTime - b.finishTime;
    if (a.finishTime !== null) return -1;
    if (b.finishTime !== null) return 1;
    return b.d - a.d;
  }

  private liveOrder(): LiveEntry[] {
    return this.liveEntries()
      .filter((entry) => !entry.retired)
      .sort(RaceSession.compareEntries);
  }

  private buildStats(): RaceStats {
    return {
      bestLap: this.bestLap,
      lastLap: this.lastLap,
      topSpeedKmh: this.topSpeed * 3.6,
      averageSpeedKmh: this.averageSpeed * 3.6,
      bestSectors: [this.bestSectors[0], this.bestSectors[1], this.bestSectors[2]],
      lastSectors: [this.lastSectors[0], this.lastSectors[1], this.lastSectors[2]],
      cornerTime: this.totalCornerTime,
      straightTime: this.totalStraightTime,
      lapTimes: [...this.lapTimes],
      fuelRemaining: this.player.fuel,
      fuelPct: this.fuelPct,
      tyreWear: this.player.tyreWear,
      tyreTemp: this.player.tyreTemp,
      tyre: this.setup.tyre,
      damage: this.player.damage,
      lapsCompleted: Math.min(this.lapsCompleted, this.laps),
      lapsLed: this.lapsLed,
      gearbox: this.setup.gearbox,
    };
  }

  private playerDriverMetrics(position: number | null): DriverMetrics {
    const elapsed = this.phase === 'countdown' ? 0 : (this.finishTime ?? this.raceTime);
    const distance = Math.max(0, this.player.d - this.startD);
    return {
      driver: PLAYER_DRIVER,
      isPlayer: true,
      position,
      lapsCompleted: Math.min(this.lapsCompleted, this.laps),
      bestLap: this.bestLap,
      lastLap: this.lastLap,
      lapTimes: [...this.lapTimes],
      bestSectors: [this.bestSectors[0], this.bestSectors[1], this.bestSectors[2]],
      lastSectors: [this.lastSectors[0], this.lastSectors[1], this.lastSectors[2]],
      averageSpeedKmh: elapsed > 0 ? (distance / elapsed) * 3.6 : 0,
      topSpeedKmh: this.topSpeed * 3.6,
      cornerTime: this.totalCornerTime,
      straightTime: this.totalStraightTime,
      distanceKm: distance / 1000,
      finished: this.finishTime !== null,
      retired: this.player.retired,
      aiLevel: null,
    };
  }

  private aiDriverMetrics(
    racer: AiRacer,
    telemetry: AiTelemetry,
    position: number | null,
  ): DriverMetrics {
    const elapsed = racer.finishTime ?? this.raceTime;
    const distance = Math.max(0, racer.state.d - racer.startD);
    return {
      driver: racer.state.driver,
      isPlayer: false,
      position,
      lapsCompleted: Math.min(racer.lapsCompleted, this.laps),
      bestLap: racer.bestLap,
      lastLap: racer.lastLap,
      lapTimes: [...racer.lapTimes],
      bestSectors: [telemetry.bestSectors[0], telemetry.bestSectors[1], telemetry.bestSectors[2]],
      lastSectors: [telemetry.lastSectors[0], telemetry.lastSectors[1], telemetry.lastSectors[2]],
      averageSpeedKmh: elapsed > 0 ? (distance / elapsed) * 3.6 : 0,
      topSpeedKmh: telemetry.topSpeed * 3.6,
      cornerTime: telemetry.cornerTime,
      straightTime: telemetry.straightTime,
      distanceKm: distance / 1000,
      finished: racer.finishTime !== null,
      retired: false,
      aiLevel: racer.state.aiLevel,
    };
  }

  private buildResultDriverMetrics(rows: readonly ResultRow[]): DriverMetrics[] {
    const byId = new Map(this.getDriverMetrics().map((metrics) => [metrics.driver.id, metrics]));
    const result: DriverMetrics[] = [];
    for (const row of rows) {
      const metrics = byId.get(row.driver.id);
      if (!metrics) continue;
      result.push({
        ...metrics,
        position: row.position,
        lapsCompleted: row.lapsCompleted,
        finished: row.status === 'finished',
        retired: row.status === 'retired',
      });
    }
    return result;
  }

  private buildQualifyingSummary(reason: FinishReason): RaceSummary {
    const entries = [
      {
        driver: PLAYER_DRIVER,
        isPlayer: true,
        time: this.bestLap,
        lapsCompleted: Math.min(this.lapsCompleted, this.laps),
      },
      ...this.aiRacers.map((racer) => ({
        driver: racer.state.driver,
        isPlayer: false,
        time: racer.qualifyingTime,
        lapsCompleted: Math.min(racer.lapsCompleted, this.laps),
      })),
    ];
    entries.sort((a, b) => {
      if (a.time === null && b.time === null) return 0;
      if (a.time === null) return 1;
      if (b.time === null) return -1;
      return a.time - b.time;
    });

    const poleTime = entries[0]?.time ?? null;
    const playerRetired = reason !== 'finished';
    let playerPosition: number | null = null;
    const rows: ResultRow[] = entries.map((entry, index) => {
      const isRetired = entry.isPlayer && playerRetired;
      const position = isRetired ? null : index + 1;
      if (entry.isPlayer && !isRetired) playerPosition = position;
      let gapText = 'NO TIME';
      if (entry.time !== null) {
        if (index === 0) gapText = 'POLE';
        else if (poleTime !== null) gapText = formatGap(entry.time - poleTime, 3);
      }
      return {
        position,
        driver: entry.driver,
        isPlayer: entry.isPlayer,
        lapsCompleted: entry.lapsCompleted,
        bestLap: entry.time,
        totalTime: null,
        timeText: '—',
        gapText,
        status: isRetired ? 'retired' : 'classified',
        fastestLap: index === 0,
      };
    });

    const poleEntry = entries[0];
    const playerBestIndex = this.bestLap === null ? -1 : this.lapTimes.indexOf(this.bestLap);
    const fastestLap =
      poleEntry && poleEntry.time !== null
        ? {
            driver: poleEntry.driver,
            time: poleEntry.time,
            lapNumber: poleEntry.isPlayer && playerBestIndex >= 0 ? playerBestIndex + 1 : 0,
            isPlayer: poleEntry.isPlayer,
          }
        : null;

    let headline: RaceSummary['headline'] = 'CLASSIFIED';
    if (playerRetired || playerPosition === null) headline = 'RETIRED';
    else if (playerPosition === 1) headline = 'POLE';

    return {
      reason,
      headline,
      position: playerRetired ? null : playerPosition,
      rows,
      fastestLap,
      stats: this.buildStats(),
      driverMetrics: this.buildResultDriverMetrics(rows),
      raceTime: this.raceTime,
      totalLaps: this.laps,
      trackId: this.config.trackId,
      weather: this.weather,
      difficulty: this.config.difficulty,
      sessionKind: 'qualifying',
      sessionLabel: this.sessionLabel,
    };
  }

  private buildSummary(reason: FinishReason): RaceSummary {
    if (this.sessionKind === 'qualifying') return this.buildQualifyingSummary(reason);
    const entries = this.liveEntries();
    const active = entries.filter((entry) => !entry.retired).sort(RaceSession.compareEntries);
    const retired = entries.filter((entry) => entry.retired);
    const ordered = [...active, ...retired];
    const winnerTime = active.find((entry) => entry.finishTime !== null)?.finishTime ?? null;
    const leaderD = active[0]?.d ?? 0;

    const rows: ResultRow[] = ordered.map((entry, index) => {
      const isRetired = entry.retired;
      const position = isRetired ? null : index + 1;
      const fastestLap = this.overallFastest?.driver.id === entry.driver.id;
      let timeText = '—';
      let gapText = '';
      let totalTime: number | null = entry.finishTime;
      let status: ResultRow['status'] = 'classified';

      if (isRetired) {
        status = 'retired';
        totalTime = null;
        timeText = 'DNF';
        gapText = reason === 'fuel' ? 'Out of fuel' : 'Damage';
      } else if (entry.finishTime !== null && winnerTime !== null) {
        status = 'finished';
        timeText = formatLapTime(entry.finishTime);
        gapText = index === 0 ? 'WINNER' : formatGap(Math.max(0, entry.finishTime - winnerTime), 3);
      } else if (winnerTime !== null) {
        const remaining = Math.max(0, this.totalDistance - entry.d);
        const estimatedFinish = this.raceTime + remaining / Math.max(entry.speed, 35);
        gapText = formatGap(Math.max(0.001, estimatedFinish - winnerTime), 3);
      } else {
        const gap = index === 0 ? 0 : (leaderD - entry.d) / Math.max(entry.speed, 35);
        gapText = index === 0 ? 'LEADER' : formatGap(Math.max(0.001, gap), 3);
      }

      return {
        position,
        driver: entry.driver,
        isPlayer: entry.isPlayer,
        lapsCompleted: Math.min(entry.lapsCompleted, this.laps),
        bestLap: entry.bestLap,
        totalTime,
        timeText,
        gapText,
        status,
        fastestLap,
      };
    });

    const playerRow = rows.find((row) => row.isPlayer);
    const position = playerRow?.position ?? null;
    let headline: RaceSummary['headline'] = 'CLASSIFIED';
    if (reason !== 'finished' || position === null) headline = 'RETIRED';
    else if (position === 1) headline = 'VICTORY';
    else if (position <= 3) headline = 'PODIUM';

    return {
      reason,
      headline,
      position,
      rows,
      fastestLap: this.overallFastest ? { ...this.overallFastest } : null,
      stats: this.buildStats(),
      driverMetrics: this.buildResultDriverMetrics(rows),
      raceTime: this.raceTime,
      totalLaps: this.laps,
      trackId: this.config.trackId,
      weather: this.weather,
      difficulty: this.config.difficulty,
      sessionKind: this.sessionKind,
      sessionLabel: this.sessionLabel,
    };
  }
}
