import {
  type GearboxMode,
  resolveTyre,
  TYRES,
  type TyreCompound,
  type Weather,
  WEATHER_GRIP,
} from './config';
import { shortestDelta, type TrackRuntime } from './tracks';

export const CAR_HALF_WIDTH = 1.02;
export const GEAR_TOPS = [22, 35, 48, 60, 71, 82, 92.5, 104] as const;
export const MAX_RPM = 13_500;
export const IDLE_RPM = 4_200;
export const BASE_ACCELERATION = 16.2;
export const MAX_DAMAGE = 100;

export interface DriverInput {
  throttle: number;
  brake: number;
  steer: number;
  handbrake: boolean;
}

export const EMPTY_INPUT: DriverInput = {
  throttle: 0,
  brake: 0,
  steer: 0,
  handbrake: false,
};

export interface ShiftInput {
  up: boolean;
  down: boolean;
}

export interface VehicleSetup {
  weather: Weather;
  gearbox: GearboxMode;
  tyre: TyreCompound;
  laps: number;
  vmax: number;
  latAccelBase: number;
  brakeBase: number;
  baseAccel: number;
  fuelPerLap: number;
  fuelStart: number;
  fuelFlowBase: number;
  tyreWearRate: number;
}

export interface VehicleState {
  x: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  /** Signed forward speed in m/s. Never negative during normal running. */
  speed: number;
  steer: number;
  gear: number;
  rpm: number;
  rpmNorm: number;
  shiftTimer: number;
  limiter: boolean;
  fuel: number;
  fuelStart: number;
  fuelFlow: number;
  tyre: TyreCompound;
  tyreWear: number;
  tyreTemp: number;
  tyreGrip: number;
  damage: number;
  retired: boolean;
  sampleIndex: number;
  s: number;
  d: number;
  lat: number;
  onKerb: boolean;
  offTrack: boolean;
  wallCooldown: number;
  resetCooldown: number;
  collisionCooldown: number;
  slip: number;
  lateralG: number;
  longitudinalG: number;
  throttle: number;
  brake: number;
  scrape: number;
}

export interface VehicleEvents {
  wallImpact: number;
  damageTaken: number;
  offTrackEntered: boolean;
  shift: 'up' | 'down' | null;
  retired: boolean;
  limiter: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function moveToward(current: number, target: number, maxDelta: number): number {
  if (Math.abs(target - current) <= maxDelta) return target;
  return current + Math.sign(target - current) * maxDelta;
}

export function computeStartFuel(laps: number, fuelPerLap: number): number {
  return Math.min(110, Math.round(fuelPerLap * (laps + 1.05) * 10) / 10);
}

export function createVehicleSetup(
  track: TrackRuntime,
  options: {
    weather: Weather;
    gearbox: GearboxMode;
    tyre: TyreCompound;
    laps: number;
  },
): VehicleSetup {
  const def = track.def;
  const effectiveTyre = resolveTyre(options.weather, options.tyre);
  const estimatedLapTime = track.length / (def.vmax * 0.76);
  const fuelStart = computeStartFuel(options.laps, def.fuelPerLap);
  return {
    weather: options.weather,
    gearbox: options.gearbox,
    tyre: effectiveTyre,
    laps: options.laps,
    vmax: def.vmax,
    latAccelBase: def.aiLatAccel + 2,
    brakeBase: def.aiBrake + 2,
    baseAccel: BASE_ACCELERATION,
    fuelPerLap: def.fuelPerLap,
    fuelStart,
    fuelFlowBase: def.fuelPerLap / estimatedLapTime,
    tyreWearRate: def.tyreWear,
  };
}

export function createVehicleState(setup: VehicleSetup): VehicleState {
  return {
    x: 0,
    z: 0,
    yaw: 0,
    vx: 0,
    vz: 0,
    speed: 0,
    steer: 0,
    gear: 1,
    rpm: IDLE_RPM,
    rpmNorm: 0.2,
    shiftTimer: 0,
    limiter: false,
    fuel: setup.fuelStart,
    fuelStart: setup.fuelStart,
    fuelFlow: 0,
    tyre: setup.tyre,
    tyreWear: 100,
    tyreTemp: setup.weather === 'rain' ? 62 : 78,
    tyreGrip: 1,
    damage: 0,
    retired: false,
    sampleIndex: 0,
    s: 0,
    d: 0,
    lat: 0,
    onKerb: false,
    offTrack: false,
    wallCooldown: 0,
    resetCooldown: 0,
    collisionCooldown: 0,
    slip: 0,
    lateralG: 0,
    longitudinalG: 0,
    throttle: 0,
    brake: 0,
    scrape: 0,
  };
}

export function rpmNormFor(speed: number, gear: number): number {
  const top = GEAR_TOPS[clamp(gear, 1, 8) - 1] ?? GEAR_TOPS[0];
  return clamp(0.2 + (0.8 * Math.max(0, speed)) / top, 0.2, 1.06);
}

export function engineRpmFor(rpmNorm: number): number {
  return IDLE_RPM + (MAX_RPM - IDLE_RPM) * clamp(rpmNorm, 0, 1.05);
}

export function placeVehicle(
  state: VehicleState,
  track: TrackRuntime,
  d: number,
  lat: number,
): void {
  const frame = track.sampleAt(d);
  state.d = d;
  state.s = frame.s;
  state.sampleIndex = frame.index;
  state.lat = lat;
  state.x = frame.x + frame.nx * lat;
  state.z = frame.z + frame.nz * lat;
  state.yaw = Math.atan2(-frame.tx, -frame.tz);
  state.vx = 0;
  state.vz = 0;
  state.speed = 0;
  state.steer = 0;
  state.slip = 0;
  state.offTrack = false;
  state.onKerb = false;
}

/** Recover the car onto the centreline without changing its lap distance. */
export function resetVehicleToTrack(
  state: VehicleState,
  track: TrackRuntime,
  recoverySpeed = 14,
): VehicleEvents {
  const frame = track.sampleAt(state.s + 1.5);
  state.x = frame.x;
  state.z = frame.z;
  state.lat = 0;
  state.yaw = Math.atan2(-frame.tx, -frame.tz);
  state.s = frame.s;
  state.sampleIndex = frame.index;
  state.vx = -Math.sin(state.yaw) * recoverySpeed;
  state.vz = -Math.cos(state.yaw) * recoverySpeed;
  state.speed = recoverySpeed;
  state.steer = 0;
  state.lateralG = 0;
  state.offTrack = false;
  state.onKerb = false;
  state.wallCooldown = 0.6;
  state.resetCooldown = 1.2;
  state.damage = Math.min(MAX_DAMAGE, state.damage + 2);
  const events: VehicleEvents = {
    wallImpact: 0,
    damageTaken: 2,
    offTrackEntered: false,
    shift: null,
    retired: false,
    limiter: false,
  };
  if (state.damage >= MAX_DAMAGE) {
    state.damage = MAX_DAMAGE;
    state.retired = true;
    events.retired = true;
    state.vx = 0;
    state.vz = 0;
    state.speed = 0;
  }
  return events;
}

/** Update revs while the car is held on the grid during the countdown. */
export function revOnGrid(state: VehicleState, throttle: number, gearbox: GearboxMode): void {
  const t = clamp(throttle, 0, 1);
  state.throttle = t;
  state.brake = 0;
  state.rpmNorm = gearbox === 'manual' ? 0.22 + t * 0.72 : 0.22 + t * 0.48;
  state.limiter = state.rpmNorm >= 1;
  state.rpm = engineRpmFor(state.rpmNorm);
}

export function stepVehicle(
  v: VehicleState,
  input: DriverInput,
  shifts: ShiftInput,
  track: TrackRuntime,
  setup: VehicleSetup,
  dt: number,
): VehicleEvents {
  const events: VehicleEvents = {
    wallImpact: 0,
    damageTaken: 0,
    offTrackEntered: false,
    shift: null,
    retired: false,
    limiter: false,
  };

  const throttle = clamp(input.throttle, 0, 1);
  const brake = clamp(input.brake, 0, 1);
  const handbrake = Boolean(input.handbrake);
  const steerTarget = clamp(input.steer, -1, 1);
  v.throttle = throttle;
  v.brake = brake;
  v.wallCooldown = Math.max(0, v.wallCooldown - dt);
  v.resetCooldown = Math.max(0, v.resetCooldown - dt);
  v.collisionCooldown = Math.max(0, v.collisionCooldown - dt);
  v.scrape = Math.max(0, v.scrape - dt * 2.4);

  if (v.retired) {
    v.speed = 0;
    v.vx = 0;
    v.vz = 0;
    v.throttle = 0;
    v.brake = 0;
    v.fuelFlow = 0;
    events.limiter = false;
    return events;
  }

  // --- Steering & yaw -------------------------------------------------------
  const steerRate = Math.abs(steerTarget) > Math.abs(v.steer) ? 9.5 : 12.5;
  v.steer = moveToward(v.steer, steerTarget, steerRate * dt);

  const wasOffTrack = v.offTrack;
  const tyreSpec = TYRES[v.tyre];
  const weatherGrip = WEATHER_GRIP[setup.weather];
  const tempPenalty = clamp((Math.abs(v.tyreTemp - 92) - 15) / 140, 0, 0.09);
  const tempGrip = 1 - tempPenalty;
  const wearGrip =
    v.tyreWear >= 25 ? 0.93 + (0.07 * (v.tyreWear - 25)) / 75 : 0.78 + (0.15 * v.tyreWear) / 25;
  const compoundGrip = setup.weather === 'rain' ? tyreSpec.wetGrip : tyreSpec.dryGrip;
  const damageGrip = 1 - clamp(v.damage / 100, 0, 1) * 0.1;
  const surfaceGrip = v.offTrack ? 0.7 : v.onKerb ? 0.94 : 1;
  const tyreGrip = compoundGrip * wearGrip * tempGrip;
  v.tyreGrip = tyreGrip;

  const gripLimit =
    setup.latAccelBase * weatherGrip * tyreGrip * damageGrip * surfaceGrip * (handbrake ? 0.82 : 1);

  let fx = -Math.sin(v.yaw);
  let fz = -Math.cos(v.yaw);
  let rx = Math.cos(v.yaw);
  let rz = -Math.sin(v.yaw);
  let vF = v.vx * fx + v.vz * fz;
  let vR = v.vx * rx + v.vz * rz;
  let speedAbs = Math.abs(vF);
  const movingSign = vF >= -0.1 ? 1 : -1;

  const nominalYaw = (2.2 * v.steer) / (1 + speedAbs * 0.03);
  const gripYawLimit = gripLimit / Math.max(speedAbs, 4);
  const rollFactor = clamp(speedAbs / 3, 0, 1);
  let yawRate = clamp(nominalYaw, -gripYawLimit, gripYawLimit) * movingSign * rollFactor;
  if (handbrake) yawRate *= 1.16;
  v.yaw += yawRate * dt;

  // Rotate axes, then project the existing world velocity on the new heading.
  fx = -Math.sin(v.yaw);
  fz = -Math.cos(v.yaw);
  rx = Math.cos(v.yaw);
  rz = -Math.sin(v.yaw);
  vF = v.vx * fx + v.vz * fz;
  vR = v.vx * rx + v.vz * rz;
  speedAbs = Math.abs(vF);

  const lateralDamping = v.offTrack ? 8 : handbrake ? 2.2 : setup.weather === 'rain' ? 18 : 28;
  vR *= Math.exp(-lateralDamping * dt);

  // --- Gearbox --------------------------------------------------------------
  const beforeGear = v.gear;
  let rpmNorm = rpmNormFor(vF, v.gear);
  if (setup.gearbox === 'auto') {
    if (v.shiftTimer <= 0) {
      if (rpmNorm > 0.935 && v.gear < 8) {
        v.gear += 1;
        v.shiftTimer = 0.095;
        events.shift = 'up';
      } else if (v.gear > 1 && vF < (GEAR_TOPS[v.gear - 2] ?? 0) * 0.86) {
        v.gear -= 1;
        v.shiftTimer = 0.07;
        events.shift = 'down';
      }
    }
    v.shiftTimer = Math.max(0, v.shiftTimer - dt);
  } else {
    v.shiftTimer = Math.max(0, v.shiftTimer - dt);
    if (v.shiftTimer <= 0) {
      if (shifts.up && v.gear < 8) {
        v.gear += 1;
        v.shiftTimer = 0.16;
        events.shift = 'up';
      } else if (shifts.down && v.gear > 1) {
        v.gear -= 1;
        v.shiftTimer = 0.12;
        events.shift = 'down';
      }
    }
  }
  if (beforeGear !== v.gear && !events.shift) {
    events.shift = v.gear > beforeGear ? 'up' : 'down';
  }
  rpmNorm = rpmNormFor(vF, v.gear);
  v.rpmNorm = rpmNorm;
  v.rpm = engineRpmFor(rpmNorm);
  v.limiter = rpmNorm >= 1;
  events.limiter = v.limiter;

  // --- Longitudinal forces --------------------------------------------------
  const ratio = clamp(vF / setup.vmax, 0, 1);
  const fuelOk = v.fuel > 0.001;
  const engineOn = fuelOk && !v.retired;

  let driveFactor = setup.gearbox === 'manual' ? 1.04 : 0.985;
  if (setup.gearbox === 'manual') {
    if (rpmNorm < 0.35) driveFactor *= 0.86;
    else if (rpmNorm < 0.48) driveFactor *= 0.94;
  }
  if (v.shiftTimer > 0) driveFactor *= setup.gearbox === 'manual' ? 0.38 : 0.58;
  if (v.limiter || vF > setup.vmax) driveFactor = 0;

  const damagePower = 1 - clamp(v.damage / 100, 0, 1) * 0.34;
  const fuelMass = 1 - 0.022 * clamp(v.fuel / Math.max(v.fuelStart, 0.1), 0, 1);
  const driveAccel = engineOn
    ? throttle *
      driveFactor *
      damagePower *
      fuelMass *
      setup.baseAccel *
      Math.max(0, 1 - 0.9 * ratio * ratio)
    : 0;

  const brakePowerFactor =
    weatherGrip *
    clamp(0.65 + 0.35 * tyreGrip, 0.6, 1.05) *
    (v.offTrack ? 0.55 : 1) *
    (1 - clamp(v.damage / 100, 0, 1) * 0.18);
  const brakeAccel = brake * setup.brakeBase * brakePowerFactor;

  let resistance = 0.3 * ratio * ratio + (vF > 0.2 ? 0.08 : 0);
  if (brake < 0.01 && throttle < 0.05) {
    const engineBraking = setup.gearbox === 'manual' ? 1.1 : 0.9;
    resistance += (1 - throttle) * (0.7 + engineBraking * ratio * 1.8);
  }
  if (v.offTrack) resistance += 3.4 + 0.045 * vF;
  if (handbrake) resistance += 7.2;

  let nextVF = vF + driveAccel * dt;
  if (brakeAccel > 0) {
    nextVF = Math.max(0, nextVF - brakeAccel * dt);
  }
  nextVF = Math.max(0, nextVF - resistance * dt);
  if (nextVF > setup.vmax * 1.02) nextVF = setup.vmax * 1.02;

  v.longitudinalG = (nextVF - vF) / Math.max(dt, 1e-5);
  v.lateralG = speedAbs * yawRate;

  // --- Consumables ----------------------------------------------------------
  if (engineOn) {
    const flowMult = (0.22 + 0.78 * (0.72 * throttle + 0.28 * ratio)) / 0.7;
    v.fuelFlow = setup.fuelFlowBase * flowMult;
    v.fuel = Math.max(0, v.fuel - v.fuelFlow * dt);
  } else {
    v.fuelFlow = 0;
  }

  const cornerLoad = clamp((speedAbs * Math.abs(yawRate)) / 22 + Math.abs(vR) / 42, 0, 1.45);
  const slipLoad = clamp(Math.abs(vR) / 6, 0, 1.5);
  const brakeLoad = brake * clamp(speedAbs / 50, 0, 1.25);
  const wearRate =
    (0.02 +
      0.045 * throttle +
      0.07 * brakeLoad +
      0.09 * cornerLoad +
      0.12 * slipLoad +
      (v.offTrack ? 0.18 : 0) +
      (handbrake ? 0.1 : 0)) *
    setup.tyreWearRate *
    tyreSpec.wearMultiplier *
    (setup.weather === 'rain' ? 0.68 : 1);
  v.tyreWear = Math.max(0, v.tyreWear - wearRate * dt);

  const targetTemp =
    62 +
    18 * clamp(speedAbs / 60, 0, 1) +
    20 * cornerLoad +
    16 * brakeLoad +
    12 * slipLoad -
    (setup.weather === 'rain' ? 16 : 0) -
    (v.offTrack ? 8 : 0);
  v.tyreTemp += clamp(targetTemp - v.tyreTemp, -7 * dt, 7 * dt);
  v.slip = Math.abs(vR) + (handbrake ? Math.min(speedAbs * 0.06, 4) : 0);

  // --- Integrate ------------------------------------------------------------
  v.vx = fx * nextVF + rx * vR;
  v.vz = fz * nextVF + rz * vR;
  v.x += v.vx * dt;
  v.z += v.vz * dt;

  const nearest = track.nearest(v.x, v.z, v.sampleIndex);
  const prevS = v.s;
  let delta = shortestDelta(prevS, nearest.s, track.length);
  // Guard against an impossible jump if something teleported the car.
  if (Math.abs(delta) > Math.max(v.speed * dt * 4 + 6, 14)) {
    delta = 0;
  }
  v.s = nearest.s;
  v.d += delta;
  v.sampleIndex = nearest.index;

  const frame = track.sampleAt(v.s);
  let lat = (v.x - frame.x) * frame.nx + (v.z - frame.z) * frame.nz;
  const wallLimit = track.wallLat() - CAR_HALF_WIDTH;

  if (Math.abs(lat) > wallLimit) {
    const side = lat >= 0 ? 1 : -1;
    const outwardX = frame.nx * side;
    const outwardZ = frame.nz * side;
    const outwardSpeed = v.vx * outwardX + v.vz * outwardZ;
    const over = Math.abs(lat) - wallLimit;
    v.x -= outwardX * over;
    v.z -= outwardZ * over;
    lat = side * wallLimit;

    if (outwardSpeed > 0) {
      v.vx -= outwardX * outwardSpeed * 1.12;
      v.vz -= outwardZ * outwardSpeed * 1.12;
    }
    const scrub = clamp(0.018 + outwardSpeed * 0.016, 0.018, 0.26);
    v.vx *= 1 - scrub;
    v.vz *= 1 - scrub;
    v.scrape = Math.max(v.scrape, clamp(outwardSpeed / 18, 0.18, 1));

    if (outwardSpeed > 2.2 && v.wallCooldown <= 0) {
      const damageAdd = clamp((outwardSpeed - 1.8) * 0.62, 0, 26) * (1 - v.damage * 0.0022);
      v.damage = Math.min(MAX_DAMAGE, v.damage + damageAdd);
      v.wallCooldown = 0.42;
      v.collisionCooldown = Math.max(v.collisionCooldown, 0.25);
      events.wallImpact = outwardSpeed;
      events.damageTaken = damageAdd;
      if (v.damage >= MAX_DAMAGE) {
        v.damage = MAX_DAMAGE;
        v.retired = true;
        events.retired = true;
        v.vx = 0;
        v.vz = 0;
      }
    }
  }

  v.lat = lat;
  const absLat = Math.abs(lat);
  v.onKerb = absLat > track.def.halfWidth - 0.1 && absLat <= track.def.halfWidth + 0.85;
  const nextOffTrack = !v.retired && absLat > track.def.halfWidth + 0.85;
  v.offTrack = nextOffTrack;
  if (nextOffTrack && !wasOffTrack) events.offTrackEntered = true;

  let finalVF = v.vx * fx + v.vz * fz;
  const finalVR = v.vx * rx + v.vz * rz;
  if (finalVF < 0) {
    finalVF = 0;
    v.vx = fx * finalVF + rx * finalVR;
    v.vz = fz * finalVF + rz * finalVR;
  }
  v.speed = finalVF;
  if (v.retired) {
    v.speed = 0;
    v.vx = 0;
    v.vz = 0;
    v.throttle = 0;
    v.brake = 0;
  }
  return events;
}
