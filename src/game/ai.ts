import {
  AI_LEVEL_ORDER,
  AI_LEVELS,
  type AiLevel,
  type DifficultyPreset,
  type DriverSpec,
  type Weather,
  WEATHER_GRIP,
} from './config';
import type { TrackRuntime } from './tracks';

export type Rng = () => number;

export interface SpeedProfileParams {
  vmax: number;
  latAccel: number;
  brakeDecel: number;
}

export interface AiDriverState {
  driver: DriverSpec;
  slot: number;
  aiLevel: AiLevel;
  d: number;
  lat: number;
  speed: number;
  profile: Float32Array;
  vmaxEff: number;
  brakeDecel: number;
  latAccelEff: number;
  paceFactor: number;
  cornerFactor: number;
  reactionTime: number;
  baseOffset: number;
  avoidanceSkill: number;
  mistakeTimer: number;
  mistakeSide: number;
  mistakeSeverity: number;
  phase: number;
  finished: boolean;
  finishTime: number | null;
}

export interface AiOtherCar {
  d: number;
  lat: number;
  speed: number;
}

export interface AiStepContext {
  raceTime: number;
  playerD: number;
  others: readonly AiOtherCar[];
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function moveToward(current: number, target: number, maxDelta: number): number {
  if (Math.abs(target - current) <= maxDelta) return target;
  return current + Math.sign(target - current) * maxDelta;
}

export function buildSpeedProfile(track: TrackRuntime, params: SpeedProfileParams): Float32Array {
  const n = track.count;
  const speeds = new Float32Array(n);
  const floorSpeed = Math.min(16, params.vmax * 0.35);
  for (let i = 0; i < n; i++) {
    const sample = track.samples[i];
    if (!sample) continue;
    const k = Math.abs(sample.curvature);
    const corner = k > 1e-4 ? Math.sqrt(params.latAccel / k) : params.vmax;
    speeds[i] = clamp(corner, floorSpeed, params.vmax);
  }

  // Backward passes around the closed loop so every corner entry can be slowed for.
  for (let pass = 0; pass < 2; pass++) {
    for (let i = n - 1; i >= 0; i--) {
      const next = (i + 1) % n;
      const nextSpeed = speeds[next] ?? 0;
      const entryLimit = Math.sqrt(nextSpeed * nextSpeed + 2 * params.brakeDecel * track.ds);
      const current = speeds[i] ?? params.vmax;
      if (entryLimit < current) speeds[i] = entryLimit;
    }
  }
  return speeds;
}

export function sampleProfile(profile: Float32Array, track: TrackRuntime, s: number): number {
  const wrapped = track.wrapS(s);
  const raw = wrapped / track.ds;
  const i0 = Math.floor(raw) % track.count;
  const i1 = (i0 + 1) % track.count;
  const f = raw - Math.floor(raw);
  const a = profile[i0] ?? 0;
  const b = profile[i1] ?? a;
  return a + (b - a) * f;
}

/** Theoretical flying-lap time implied by a speed profile, used for qualifying. */
export function estimateFlyingLapTime(track: TrackRuntime, profile: Float32Array): number {
  let time = 0;
  for (let i = 0; i < track.count; i++) {
    const speed = Math.max(profile[i] ?? 0, 5);
    time += track.ds / speed;
  }
  return time;
}

export interface CreateAiOptions {
  driver: DriverSpec;
  slot: number;
  quality: number;
  aiLevel: AiLevel;
  track: TrackRuntime;
  weather: Weather;
  startD: number;
  startLat: number;
  rng: Rng;
}

/** Roll a single AI level from the weighted distribution of a difficulty preset. */
export function pickAiLevel(weights: Readonly<Record<AiLevel, number>>, rng: Rng): AiLevel {
  let total = 0;
  for (const level of AI_LEVEL_ORDER) total += Math.max(0, weights[level]);
  let chosen: AiLevel = AI_LEVEL_ORDER[0] ?? 'baby';
  if (total <= 0) return chosen;
  let roll = rng() * total;
  for (const level of AI_LEVEL_ORDER) {
    const weight = Math.max(0, weights[level]);
    if (weight <= 0) continue;
    chosen = level;
    roll -= weight;
    if (roll < 0) return level;
  }
  return chosen;
}

/** Assign every rival an AI level: forced top cars first, then weighted RNG draws. */
export function assignAiLevels(difficulty: DifficultyPreset, count: number, rng: Rng): AiLevel[] {
  const topLevel = AI_LEVEL_ORDER[AI_LEVEL_ORDER.length - 1] ?? 'hard';
  const guaranteed = clamp(Math.floor(difficulty.guaranteedTopCars), 0, count);
  const indices = Array.from({ length: count }, (_, index) => index);
  for (let i = 0; i < guaranteed; i++) {
    const swap = i + Math.floor(rng() * (count - i));
    const current = indices[i] ?? i;
    indices[i] = indices[swap] ?? swap;
    indices[swap] = current;
  }
  const forced = new Set(indices.slice(0, guaranteed));
  return Array.from({ length: count }, (_, index) =>
    forced.has(index) ? topLevel : pickAiLevel(difficulty.aiLevelWeights, rng),
  );
}

export function createAiDriver(options: CreateAiOptions): AiDriverState {
  const { driver, slot, quality, aiLevel, track, weather, startD, startLat, rng } = options;
  const level = AI_LEVELS[aiLevel];
  const q = clamp(quality, 0, 1);
  const paceFactor = level.pace[0] + (level.pace[1] - level.pace[0]) * q;
  const cornerFactor = level.corner[0] + (level.corner[1] - level.corner[0]) * q;
  const weatherGrip = WEATHER_GRIP[weather];
  const wetTopSpeedFactor = weather === 'rain' ? 0.955 : 1;
  const vmaxEff = track.def.vmax * paceFactor * wetTopSpeedFactor;
  const latAccelEff = track.def.aiLatAccel * cornerFactor * weatherGrip;
  const brakeDecel = track.def.aiBrake * level.brakeFactor * (weather === 'rain' ? 0.78 : 1);
  const profile = buildSpeedProfile(track, {
    vmax: vmaxEff,
    latAccel: latAccelEff,
    brakeDecel,
  });
  const reactionTime = level.reaction[0] + rng() * (level.reaction[1] - level.reaction[0]);
  const baseOffset = (rng() * 2 - 1) * Math.min(1.15, track.def.halfWidth * 0.22);

  return {
    driver,
    slot,
    aiLevel,
    d: startD,
    lat: startLat,
    speed: 0,
    profile,
    vmaxEff,
    brakeDecel: brakeDecel * 1.12,
    latAccelEff,
    paceFactor,
    cornerFactor,
    reactionTime,
    baseOffset,
    avoidanceSkill: level.avoidanceSkill,
    mistakeTimer: 0,
    mistakeSide: rng() > 0.5 ? 1 : -1,
    mistakeSeverity: level.mistakeSeverity,
    phase: rng() * Math.PI * 2,
    finished: false,
    finishTime: null,
  };
}

/**
 * Advance one AI car. RaceSession owns lap counting and finish detection;
 * this function handles pace, mistakes, the racing line and avoidance.
 */
export function advanceAi(
  ai: AiDriverState,
  track: TrackRuntime,
  dt: number,
  context: AiStepContext,
  rng: Rng,
): void {
  if (context.raceTime < ai.reactionTime) {
    ai.speed = 0;
    return;
  }

  const level = AI_LEVELS[ai.aiLevel];

  const s = track.wrapS(ai.d);
  const frame = track.sampleAt(s);

  // Rubber band keeps the pack within reach without erasing difficulty.
  const gapToPlayer = ai.d - context.playerD;
  let band = 1;
  if (!ai.finished) {
    if (gapToPlayer > 140) {
      band = 1 - level.rubberBand * clamp((gapToPlayer - 140) / 160, 0, 1);
    } else if (gapToPlayer < -140) {
      band = 1 + level.rubberBand * clamp((-gapToPlayer - 140) / 160, 0, 1);
    }
  }

  let targetSpeed = sampleProfile(ai.profile, track, s) * band;
  if (ai.finished) {
    targetSpeed = Math.min(targetSpeed, 32);
  }

  if (ai.mistakeTimer > 0) {
    ai.mistakeTimer = Math.max(0, ai.mistakeTimer - dt);
    const fade = clamp(ai.mistakeTimer / 0.3, 0.35, 1);
    targetSpeed *= 1 - ai.mistakeSeverity * fade;
  } else if (!ai.finished && rng() < level.mistakeChancePerSecond * dt) {
    const duration =
      level.mistakeDuration[0] + rng() * (level.mistakeDuration[1] - level.mistakeDuration[0]);
    ai.mistakeTimer = duration;
    ai.mistakeSide = rng() > 0.5 ? 1 : -1;
    ai.mistakeSeverity = level.mistakeSeverity * (0.8 + rng() * 0.45);
  }

  if (targetSpeed > ai.speed) {
    const ratio = clamp(ai.speed / Math.max(ai.vmaxEff, 1), 0, 1);
    const launchBoost = ai.speed < 6 ? 1.08 : 1;
    let accel =
      14.1 *
      (0.82 + 0.18 * ai.cornerFactor) *
      launchBoost *
      Math.max(0.04, 1 - 0.86 * ratio * ratio);
    if (ai.finished) accel *= 0.35;
    ai.speed = Math.min(targetSpeed, ai.speed + accel * dt);
  } else {
    ai.speed = Math.max(targetSpeed, ai.speed - ai.brakeDecel * dt);
  }

  // --- Lateral line & avoidance -------------------------------------------
  const maxLat = Math.max(1.5, track.def.halfWidth - 1.85);
  let desiredLat = clamp(frame.racingLat + ai.baseOffset, -maxLat, maxLat);
  const lookBehind = -4.5;
  const lookAhead = 9 + 14 * ai.avoidanceSkill;
  for (const other of context.others) {
    const gap = other.d - ai.d;
    if (gap <= lookBehind || gap >= lookAhead) continue;
    const closing = ai.speed > other.speed + 0.3;
    if (gap > 5 && !closing) continue;
    if (Math.abs(other.lat - ai.lat) >= 3.3) continue;

    const rightCand = clamp(other.lat - 3.55, -maxLat, maxLat);
    const leftCand = clamp(other.lat + 3.55, -maxLat, maxLat);
    const score = (cand: number) =>
      Math.abs(cand - other.lat) -
      Math.abs(cand - ai.lat) * 0.34 -
      Math.abs(cand - desiredLat) * 0.14;
    const chosen = score(leftCand) >= score(rightCand) ? leftCand : rightCand;
    desiredLat = chosen;
  }
  if (ai.mistakeTimer > 0) {
    desiredLat = clamp(
      desiredLat + ai.mistakeSide * 1.3 * Math.sin(context.raceTime * 3.2 + ai.phase),
      -maxLat,
      maxLat,
    );
  }

  const latRate = 5.2 + ai.speed * 0.085;
  ai.lat = clamp(moveToward(ai.lat, desiredLat, latRate * dt), -maxLat, maxLat);
  ai.d += ai.speed * dt;
}
