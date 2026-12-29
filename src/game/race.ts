import {
  advanceAi,
  assignAiLevels,
  type AiDriverState,
  type AiOtherCar,
  createAiDriver,
  type Rng,
} from './ai';
import {
  AI_DRIVERS,
  type DifficultyPreset,
  DIFFICULTIES,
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

export type RacePhase = 'countdown' | 'racing' | 'finished' | 'retired';
export type FinishReason = 'finished' | 'damage' | 'fuel';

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

export interface RaceSummary {
  reason: FinishReason;
  headline: 'VICTORY' | 'PODIUM' | 'CLASSIFIED' | 'RETIRED';
  position: number | null;
  rows: ResultRow[];
  fastestLap: { driver: DriverSpec; time: number; lapNumber: number; isPlayer: boolean } | null;
  stats: RaceStats;
  raceTime: number;
  totalLaps: number;
  trackId: TrackId;
  weather: Weather;
  difficulty: RaceConfig['difficulty'];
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

export class RaceSession {
  readonly config: RaceConfig;
  readonly track: TrackRuntime;
  readonly weather: Weather;
  readonly gearbox: GearboxMode;
  readonly difficulty: DifficultyPreset;
  readonly setup: VehicleSetup;
  readonly laps: number;
  readonly totalDistance: number;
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

  private readonly rng: MulberryRng;
  private readonly input: DriverInput = { ...EMPTY_INPUT };
  private readonly pendingShift = { up: false, down: false };
  private readonly events: RaceEvent[] = [];
  private readonly playerPrev: PlayerRenderPose;
  private readonly aiPrev: AiRenderPose[];
  private accumulator = 0;
  private lastPlayerPosition = PLAYER_GRID_SLOT + 1;
  private wrongWayTimer = 0;
  private fuelStallTimer = 0;
  private warnedTyre = false;
  private warnedFuel = false;
  private warnedFuelEmpty = false;
  private warnedDamage = false;

  constructor(config: RaceConfig) {
    this.config = config;
    this.track = getTrack(config.trackId);
    this.weather = config.weather;
    this.gearbox = config.gearbox;
    this.difficulty = DIFFICULTIES[config.difficulty];
    this.laps = config.laps;
    this.totalDistance = this.track.length * config.laps;
    this.seed = (config.seed ?? (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0) >>> 0;
    this.rng = mulberry32(this.seed);

    this.setup = createVehicleSetup(this.track, {
      weather: config.weather,
      gearbox: config.gearbox,
      tyre: config.tyre,
      laps: config.laps,
    });
    this.player = createVehicleState(this.setup);

    const grid = buildGridSlots(this.track, 6);
    const playerSlot = grid[PLAYER_GRID_SLOT] ?? { d: -36, lat: 2 };
    placeVehicle(this.player, this.track, playerSlot.d, playerSlot.lat);
    this.playerPrev = {
      x: this.player.x,
      z: this.player.z,
      yaw: this.player.yaw,
      d: this.player.d,
      speed: this.player.speed,
    };

    const aiLevels = assignAiLevels(this.difficulty, AI_DRIVERS.length, this.rng);
    const aiSlots = [0, 1, 2, 4, 5];
    const racers: AiRacer[] = [];
    for (let i = 0; i < AI_DRIVERS.length; i++) {
      const driver = AI_DRIVERS[i];
      const gridIndex = aiSlots[i] ?? i;
      const slot = grid[gridIndex] ?? { d: -9, lat: 0 };
      if (!driver) continue;
      const quality = clamp(1 - i * 0.12 + (this.rng() - 0.5) * 0.04, 0.15, 1);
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
        lapsCompleted: 0,
        lapStartTime: 0,
        lastLap: null,
        bestLap: null,
        lapTimes: [],
        finishTime: null,
        contactCooldown: 0,
      });
    }
    this.aiRacers = racers;
    this.aiPrev = racers.map((racer) => ({
      d: racer.state.d,
      lat: racer.state.lat,
      speed: racer.state.speed,
    }));

    // 0.7s before the first light, 0.65s between lights, then a random hold.
    this.lightsOutAt = 0.7 + 4 * 0.65 + 0.65 + 0.75 + this.rng() * 0.95;
  }

  get currentLap(): number {
    return Math.min(this.laps, this.lapsCompleted + 1);
  }

  get currentLapTime(): number {
    if (this.phase === 'countdown') return 0;
    return Math.max(0, this.raceTime - this.lapStartTime);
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
    return index >= 0 ? index + 1 : PLAYER_GRID_SLOT + 1;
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

    for (const racer of this.aiRacers) this.updateAiProgress(racer);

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

  private updateAiProgress(racer: AiRacer): void {
    const length = this.track.length;
    while (racer.finishTime === null && racer.state.d >= (racer.lapsCompleted + 1) * length) {
      const lapTime = this.raceTime - racer.lapStartTime;
      racer.lastLap = lapTime;
      racer.lapTimes.push(lapTime);
      if (racer.bestLap === null || lapTime < racer.bestLap) racer.bestLap = lapTime;
      racer.lapsCompleted += 1;
      racer.lapStartTime = this.raceTime;

      const sessionBest = this.considerOverallFastest(
        racer.state.driver,
        lapTime,
        racer.lapsCompleted,
      );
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

  private buildSummary(reason: FinishReason): RaceSummary {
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
      stats: {
        bestLap: this.bestLap,
        lastLap: this.lastLap,
        topSpeedKmh: this.topSpeed * 3.6,
        fuelRemaining: this.player.fuel,
        fuelPct: this.fuelPct,
        tyreWear: this.player.tyreWear,
        tyreTemp: this.player.tyreTemp,
        tyre: this.setup.tyre,
        damage: this.player.damage,
        lapsCompleted: Math.min(this.lapsCompleted, this.laps),
        lapsLed: this.lapsLed,
        gearbox: this.setup.gearbox,
      },
      raceTime: this.raceTime,
      totalLaps: this.laps,
      trackId: this.config.trackId,
      weather: this.weather,
      difficulty: this.config.difficulty,
    };
  }
}
