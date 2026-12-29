import { describe, expect, test } from 'bun:test';
import type { GearboxMode, TyreCompound, Weather } from '../src/game/config';
import { getTrack, type TrackRuntime } from '../src/game/tracks';
import {
  CAR_HALF_WIDTH,
  computeStartFuel,
  createVehicleSetup,
  createVehicleState,
  type DriverInput,
  EMPTY_INPUT,
  type ShiftInput,
  type VehicleEvents,
  type VehicleSetup,
  type VehicleState,
  placeVehicle,
  resetVehicleToTrack,
  revOnGrid,
  stepVehicle,
} from '../src/game/vehicle';

const DT = 1 / 120;
const NO_SHIFT: ShiftInput = { up: false, down: false };

interface Fixture {
  setup: VehicleSetup;
  state: VehicleState;
  track: TrackRuntime;
}

function fixture(options?: {
  trackId?: 'interlagos' | 'las-vegas' | 'monaco';
  weather?: Weather;
  gearbox?: GearboxMode;
  tyre?: TyreCompound;
  d?: number;
  lat?: number;
}): Fixture {
  const track = getTrack(options?.trackId ?? 'las-vegas');
  const setup = createVehicleSetup(track, {
    weather: options?.weather ?? 'sunny',
    gearbox: options?.gearbox ?? 'auto',
    tyre: options?.tyre ?? 'medium',
    laps: 3,
  });
  const state = createVehicleState(setup);
  placeVehicle(state, track, options?.d ?? 0, options?.lat ?? 0);
  return { setup, state, track };
}

function run(
  fx: Fixture,
  seconds: number,
  input: Partial<DriverInput>,
  shifts: ShiftInput = NO_SHIFT,
): VehicleEvents[] {
  const all: VehicleEvents[] = [];
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    all.push(stepVehicle(fx.state, { ...EMPTY_INPUT, ...input }, shifts, fx.track, fx.setup, DT));
  }
  return all;
}

describe('vehicle dynamics', () => {
  test('accelerates, auto-upshifts, burns fuel and wears tyres', () => {
    const fx = fixture();
    const fuelStart = fx.state.fuel;
    const events = run(fx, 4, { throttle: 1 });

    expect(fx.state.speed * 3.6).toBeGreaterThan(150);
    expect(fx.state.gear).toBeGreaterThanOrEqual(3);
    expect(fx.state.speed).toBeLessThanOrEqual(fx.setup.vmax * 1.02 + 0.01);
    expect(fx.state.fuel).toBeLessThan(fuelStart);
    expect(fx.state.fuelFlow).toBeGreaterThan(0);
    expect(fx.state.tyreWear).toBeLessThan(100);
    expect(fx.state.tyreTemp).toBeGreaterThan(40);
    expect(fx.state.tyreTemp).toBeLessThan(140);
    expect(events.some((event) => event.shift === 'up')).toBe(true);
    expect(fx.state.d).toBeGreaterThan(80);
    expect(fx.state.offTrack).toBe(false);
  });

  test('manual gearbox holds a gear until the driver shifts', () => {
    const auto = fixture();
    const manual = fixture({ gearbox: 'manual' });

    run(manual, 2.5, { throttle: 1 });
    expect(manual.state.gear).toBe(1);
    expect(manual.state.speed).toBeLessThanOrEqual(23);
    expect(manual.state.rpmNorm).toBeGreaterThanOrEqual(0.99);

    const shiftUp = run(manual, DT, { throttle: 1 }, { up: true, down: false });
    expect(manual.state.gear).toBe(2);
    expect(shiftUp[0]?.shift).toBe('up');
    run(manual, 2, { throttle: 1 });
    expect(manual.state.gear).toBe(2);
    expect(manual.state.speed).toBeGreaterThan(28);

    const shiftDown = run(manual, DT, { throttle: 1 }, { up: false, down: true });
    expect(manual.state.gear).toBe(1);
    expect(shiftDown[0]?.shift).toBe('down');

    run(auto, 2.5, { throttle: 1 });
    expect(auto.state.gear).toBeGreaterThanOrEqual(2);
  });

  test('manual mode on the grid revs but does not move before launch', () => {
    const fx = fixture();
    revOnGrid(fx.state, 0.8, 'manual');
    expect(fx.state.rpmNorm).toBeGreaterThan(0.7);
    expect(fx.state.rpm).toBeGreaterThan(9000);
    expect(fx.state.speed).toBe(0);
  });

  test('brakes to a stop and never reverses', () => {
    const fx = fixture();
    run(fx, 2, { throttle: 1 });
    const fast = fx.state.speed;
    expect(fast).toBeGreaterThan(27);

    run(fx, 0.7, { brake: 1 });
    expect(fx.state.speed).toBeLessThan(fast - 12);
    const stopped = fx.state.speed;

    run(fx, 1.2, { brake: 1 });
    expect(fx.state.speed).toBe(0);
    expect(fx.state.speed).toBeLessThanOrEqual(stopped);

    run(fx, 0.5, { throttle: 1 });
    expect(fx.state.speed).toBeGreaterThan(0);
  });

  test('steering is inert at standstill and turns left/right in motion', () => {
    const parked = fixture();
    const initialYaw = parked.state.yaw;
    run(parked, 1, { steer: 1 });
    expect(parked.state.yaw).toBe(initialYaw);
    expect(parked.state.speed).toBe(0);

    const base = fixture();
    run(base, 1.8, { throttle: 1 });
    const left = { setup: base.setup, track: base.track, state: structuredClone(base.state) };
    const right = { setup: base.setup, track: base.track, state: structuredClone(base.state) };

    run(left, 0.45, { throttle: 0.6, steer: 1 });
    run(right, 0.45, { throttle: 0.6, steer: -1 });

    expect(left.state.yaw).toBeGreaterThan(base.state.yaw + 0.05);
    expect(right.state.yaw).toBeLessThan(base.state.yaw - 0.05);
    expect(left.state.lat).toBeGreaterThan(base.state.lat + 0.2);
    expect(right.state.lat).toBeLessThan(base.state.lat - 0.2);
    expect(left.state.lateralG).toBeGreaterThan(0);
    expect(right.state.lateralG).toBeLessThan(0);
  });

  test('rain and wet tyres reduce cornering grip', () => {
    const dry = fixture({ weather: 'sunny', tyre: 'soft' });
    const wet = fixture({ weather: 'rain', tyre: 'soft' });
    expect(wet.setup.tyre).toBe('wet');
    expect(dry.setup.tyre).toBe('soft');

    run(dry, 2, { throttle: 1 });
    run(wet, 2, { throttle: 1 });

    let dryPeak = 0;
    let wetPeak = 0;
    for (let i = 0; i < 60; i++) {
      stepVehicle(
        dry.state,
        { ...EMPTY_INPUT, throttle: 0.6, steer: 1 },
        NO_SHIFT,
        dry.track,
        dry.setup,
        DT,
      );
      stepVehicle(
        wet.state,
        { ...EMPTY_INPUT, throttle: 0.6, steer: 1 },
        NO_SHIFT,
        wet.track,
        wet.setup,
        DT,
      );
      dryPeak = Math.max(dryPeak, Math.abs(dry.state.lateralG));
      wetPeak = Math.max(wetPeak, Math.abs(wet.state.lateralG));
    }
    expect(wetPeak).toBeLessThan(dryPeak * 0.85);
    expect(wetPeak).toBeLessThanOrEqual(wet.setup.latAccelBase * 0.68 + 0.5);
  });

  test('fuel load scales with race distance and empty tanks cut the engine', () => {
    expect(computeStartFuel(3, 2.05)).toBe(8.3);
    expect(computeStartFuel(8, 2.45)).toBe(22.2);
    expect(computeStartFuel(200, 4)).toBe(110);

    const fx = fixture({ d: 0 });
    fx.state.fuel = 0;
    const events = run(fx, 1.2, { throttle: 1 });
    expect(fx.state.speed).toBeLessThan(0.5);
    expect(fx.state.fuelFlow).toBe(0);
    expect(events.every((event) => event.shift === null)).toBe(true);
  });

  test('soft tyres wear faster than hard tyres under identical running', () => {
    const soft = fixture({ tyre: 'soft' });
    const hard = fixture({ tyre: 'hard' });
    run(soft, 3.5, { throttle: 1 });
    run(hard, 3.5, { throttle: 1 });
    expect(soft.state.tyreWear).toBeLessThan(hard.state.tyreWear);
    expect(100 - soft.state.tyreWear).toBeGreaterThan((100 - hard.state.tyreWear) * 1.4);
  });

  test('damage saps acceleration, steering grip and can retire the car', () => {
    const healthy = fixture();
    run(healthy, 1.8, { throttle: 1 });
    const damaged = {
      setup: healthy.setup,
      track: healthy.track,
      state: structuredClone(healthy.state),
    };
    damaged.state.damage = 85;

    run(healthy, 0.8, { throttle: 1 });
    run(damaged, 0.8, { throttle: 1 });
    expect(damaged.state.speed).toBeLessThan(healthy.state.speed - 0.8);

    const left = fixture();
    const right = fixture();
    run(left, 1.8, { throttle: 1 });
    run(right, 1.8, { throttle: 1 });
    right.state.damage = 85;
    for (let i = 0; i < 40; i++) {
      stepVehicle(
        left.state,
        { ...EMPTY_INPUT, throttle: 0.6, steer: 1 },
        NO_SHIFT,
        left.track,
        left.setup,
        DT,
      );
      stepVehicle(
        right.state,
        { ...EMPTY_INPUT, throttle: 0.6, steer: 1 },
        NO_SHIFT,
        right.track,
        right.setup,
        DT,
      );
    }
    expect(Math.abs(right.state.lateralG)).toBeLessThan(Math.abs(left.state.lateralG));

    const wreck = fixture();
    const frame = wreck.track.sampleAt(100);
    const lat = wreck.track.wallLat() - CAR_HALF_WIDTH - 0.05;
    placeVehicle(wreck.state, wreck.track, 100, lat);
    const outwardYaw = Math.atan2(-frame.nx, -frame.nz);
    wreck.state.yaw = outwardYaw;
    wreck.state.vx = frame.nx * 32;
    wreck.state.vz = frame.nz * 32;
    wreck.state.speed = 32;
    wreck.state.damage = 99.5;

    let retiredEvent = false;
    let impact = 0;
    for (let i = 0; i < 4; i++) {
      const events = stepVehicle(
        wreck.state,
        { ...EMPTY_INPUT, throttle: 1 },
        NO_SHIFT,
        wreck.track,
        wreck.setup,
        DT,
      );
      if (events.retired) retiredEvent = true;
      impact = Math.max(impact, events.wallImpact);
    }
    expect(impact).toBeGreaterThan(5);
    expect(wreck.state.damage).toBe(100);
    expect(wreck.state.retired).toBe(true);
    expect(retiredEvent).toBe(true);
    expect(wreck.state.speed).toBe(0);
  });

  test('barrier impacts damage the car and keep it inside the wall', () => {
    const fx = fixture();
    const frame = fx.track.sampleAt(120);
    const wallLimit = fx.track.wallLat() - CAR_HALF_WIDTH;
    placeVehicle(fx.state, fx.track, 120, wallLimit - 0.05);
    const outwardYaw = Math.atan2(-frame.nx, -frame.nz);
    fx.state.yaw = outwardYaw;
    fx.state.vx = frame.nx * 24;
    fx.state.vz = frame.nz * 24;
    fx.state.speed = 24;

    let impact = 0;
    let damage = 0;
    for (let i = 0; i < 4; i++) {
      const events = stepVehicle(
        fx.state,
        { ...EMPTY_INPUT, throttle: 0.5 },
        NO_SHIFT,
        fx.track,
        fx.setup,
        DT,
      );
      impact = Math.max(impact, events.wallImpact);
      damage = Math.max(damage, events.damageTaken);
    }
    expect(impact).toBeGreaterThan(10);
    expect(damage).toBeGreaterThan(5);
    expect(fx.state.damage).toBeGreaterThan(5);
    expect(Math.abs(fx.state.lat)).toBeLessThanOrEqual(wallLimit + 0.001);
    expect(fx.state.speed).toBeLessThan(24);
  });

  test('running off track scrubs speed and warns once', () => {
    const onTrack = fixture({ d: 100, lat: 0 });
    const offTrack = fixture({ d: 100, lat: 7.5 });
    expect(offTrack.track.def.halfWidth + 0.85).toBeLessThan(7.5);
    expect(7.5).toBeLessThan(offTrack.track.wallLat() - CAR_HALF_WIDTH - 0.5);

    const first = run(offTrack, DT, { throttle: 1 });
    expect(first[0]?.offTrackEntered).toBe(true);
    expect(offTrack.state.offTrack).toBe(true);

    run(onTrack, 1.6, { throttle: 1 });
    run(offTrack, 1.6, { throttle: 1 });
    expect(offTrack.state.speed).toBeLessThan(onTrack.state.speed - 4);
  });

  test('recovery resets to the centreline with a small damage penalty', () => {
    const fx = fixture();
    placeVehicle(fx.state, fx.track, 300, 3);
    fx.state.damage = 10;
    const events = resetVehicleToTrack(fx.state, fx.track);
    expect(fx.state.lat).toBeCloseTo(0, 1);
    expect(fx.state.speed).toBe(14);
    expect(fx.state.damage).toBeCloseTo(12, 5);
    expect(events.damageTaken).toBe(2);
    expect(fx.state.resetCooldown).toBeGreaterThan(0);
    expect(fx.state.offTrack).toBe(false);
  });
});
