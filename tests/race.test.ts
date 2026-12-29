import { describe, expect, test } from 'bun:test';
import { advanceAi, assignAiLevels, createAiDriver, sampleProfile } from '../src/game/ai';
import {
  AI_DRIVERS,
  AI_LEVEL_ORDER,
  AI_LEVELS,
  type AiLevel,
  DIFFICULTIES,
  type Difficulty,
  type RaceConfig,
  type TrackId,
  type Weather,
} from '../src/game/config';
import { FIXED_STEP, mulberry32, RaceSession, type RaceEvent } from '../src/game/race';
import { buildGridSlots, getTrack, TRACK_ORDER } from '../src/game/tracks';

function makeRace(overrides: Partial<RaceConfig> = {}): RaceSession {
  return new RaceSession({
    mode: 'standard',
    trackId: 'interlagos',
    difficulty: 'medium',
    weather: 'sunny',
    gearbox: 'auto',
    tyre: 'medium',
    laps: 3,
    graphics: 'high',
    seed: 42,
    ...overrides,
  });
}

function runCountdown(race: RaceSession): { lightsSeen: number[]; events: RaceEvent[] } {
  const lightsSeen: number[] = [];
  let guard = 0;
  while (race.phase === 'countdown' && guard < 2000) {
    race.update(1 / 60);
    if (race.phase === 'countdown') lightsSeen.push(race.lightsOn);
    guard++;
  }
  return { lightsSeen, events: race.drainEvents() };
}

function flyingLapTime(trackId: TrackId, weather: Weather, aiLevel: AiLevel): number {
  const track = getTrack(trackId);
  const rng = () => 0.5;
  const grid = buildGridSlots(track, 6);
  const slot = grid[0] ?? { d: -9, lat: 0 };
  const driver = AI_DRIVERS[0];
  if (!driver) throw new Error('missing AI driver');
  const ai = createAiDriver({
    driver,
    slot: 0,
    quality: 1,
    aiLevel,
    track,
    weather,
    startD: slot.d,
    startLat: slot.lat,
    rng,
  });
  let t = 0;
  let lapStart = 0;
  let laps = 0;
  let flying = 0;
  const dt = 1 / 120;
  while (t < 420 && laps < 2) {
    advanceAi(ai, track, dt, { raceTime: t, playerD: ai.d, others: [] }, rng);
    t += dt;
    while (ai.d >= (laps + 1) * track.length) {
      const lap = t - lapStart;
      lapStart = t;
      laps++;
      if (laps === 2) flying = lap;
    }
  }
  return flying;
}

describe('race session', () => {
  test('countdown lights come on one by one, then go out for lights out', () => {
    const race = makeRace();
    expect(race.phase).toBe('countdown');
    expect(race.lightsOn).toBe(0);
    race.setInput({ throttle: 1 });

    const startS = race.player.s;
    const startD = race.player.d;
    const { lightsSeen, events } = runCountdown(race);

    expect(race.phase).toBe('racing');
    expect(race.lightsOn).toBe(0);
    expect(race.raceTime).toBe(0);
    expect(events.some((event) => event.type === 'go')).toBe(true);
    expect(Math.max(...lightsSeen)).toBe(5);
    expect(lightsSeen.indexOf(1)).toBeLessThan(lightsSeen.indexOf(5));
    expect(race.player.s).toBe(startS);
    expect(race.player.d).toBe(startD);
    expect(race.player.speed).toBe(0);
    expect(race.countdownElapsed).toBeGreaterThanOrEqual(race.lightsOutAt);
  });

  test('render poses interpolate between fixed steps and reset on recovery', () => {
    const race = makeRace();
    race.setInput({ throttle: 1 });
    runCountdown(race);

    const startX = race.player.x;
    const startZ = race.player.z;
    const startD = race.player.d;
    race.update(FIXED_STEP * 1.5);

    expect(race.renderAlpha).toBeCloseTo(0.5, 6);
    expect(race.player.speed).toBeGreaterThan(0);
    const pose = { x: 0, z: 0, yaw: 0, d: 0, speed: 0 };
    race.playerRenderPose(pose);
    expect(pose.x).toBeCloseTo((startX + race.player.x) / 2, 8);
    expect(pose.z).toBeCloseTo((startZ + race.player.z) / 2, 8);
    expect(pose.d).toBeCloseTo((startD + race.player.d) / 2, 8);
    expect(pose.speed).toBeCloseTo(race.player.speed / 2, 8);

    const recovered = race.recoverPlayer();
    expect(recovered).not.toBeNull();
    race.playerRenderPose(pose);
    expect(pose.x).toBeCloseTo(race.player.x, 8);
    expect(pose.z).toBeCloseTo(race.player.z, 8);
    expect(pose.d).toBeCloseTo(race.player.d, 8);
  });

  test('the grid has twenty cars and starts with the player in P4', () => {
    const race = makeRace();
    const standings = race.getStandings();
    expect(standings).toHaveLength(20);
    expect(standings.map((row) => row.position)).toEqual(
      Array.from({ length: 20 }, (_, index) => index + 1),
    );
    expect(standings.filter((row) => row.isPlayer)).toHaveLength(1);
    expect(race.position).toBe(4);
    expect(race.totalCars).toBe(20);
    expect(race.currentLap).toBe(1);
    expect(race.aiRacers).toHaveLength(19);
    expect(race.totalDistance).toBeCloseTo(race.track.length * race.laps, 6);
  });

  test('same seed produces deterministic AI and countdown behaviour', () => {
    const first = makeRace({ seed: 1337 });
    const second = makeRace({ seed: 1337 });
    expect(first.lightsOutAt).toBe(second.lightsOutAt);
    runCountdown(first);
    runCountdown(second);

    for (let i = 0; i < 300; i++) {
      first.update(1 / 60);
      second.update(1 / 60);
    }
    expect(first.raceTime).toBeCloseTo(second.raceTime, 9);
    for (let i = 0; i < first.aiRacers.length; i++) {
      const a = first.aiRacers[i]?.state;
      const b = second.aiRacers[i]?.state;
      expect(a && b).toBeTruthy();
      if (!a || !b) continue;
      expect(a.d).toBeCloseTo(b.d, 8);
      expect(a.lat).toBeCloseTo(b.lat, 8);
      expect(a.speed).toBeCloseTo(b.speed, 8);
    }

    const third = makeRace({ seed: 1338 });
    expect(third.lightsOutAt).not.toBe(first.lightsOutAt);
  });

  test('AI pace is consistently faster at higher AI levels and slower in rain', () => {
    for (const trackId of TRACK_ORDER) {
      const times = AI_LEVEL_ORDER.map((aiLevel) => ({
        aiLevel,
        time: flyingLapTime(trackId, 'sunny', aiLevel),
      }));
      const baby = times.find((entry) => entry.aiLevel === 'baby')?.time ?? 0;
      const easy = times.find((entry) => entry.aiLevel === 'easy')?.time ?? 0;
      const medium = times.find((entry) => entry.aiLevel === 'medium')?.time ?? 0;
      const hard = times.find((entry) => entry.aiLevel === 'hard')?.time ?? 0;
      expect(baby).toBeGreaterThan(easy + 1);
      expect(easy).toBeGreaterThan(medium + 1);
      expect(medium).toBeGreaterThan(hard + 1);
      expect(hard).toBeGreaterThan(25);
      expect(hard).toBeLessThan(90);

      for (const aiLevel of AI_LEVEL_ORDER) {
        const dry = flyingLapTime(trackId, 'sunny', aiLevel);
        const wet = flyingLapTime(trackId, 'rain', aiLevel);
        expect(wet).toBeGreaterThan(dry * 1.04);
      }
    }
  });

  test('hard AI profile corners faster than baby AI and rain lowers corner speed', () => {
    const track = getTrack('monaco');
    const grid = buildGridSlots(track, 6);
    const slot = grid[0] ?? { d: -9, lat: 0 };
    const driver = AI_DRIVERS[1];
    if (!driver) throw new Error('missing AI driver');
    const base = {
      driver,
      slot: 0,
      quality: 1,
      track,
      startD: slot.d,
      startLat: slot.lat,
      rng: () => 0.5,
    };
    const baby = createAiDriver({ ...base, aiLevel: 'baby', weather: 'sunny' });
    const hard = createAiDriver({ ...base, aiLevel: 'hard', weather: 'sunny' });
    const hardWet = createAiDriver({ ...base, aiLevel: 'hard', weather: 'rain' });

    let babySum = 0;
    let hardSum = 0;
    let wetSum = 0;
    for (let s = 0; s < track.length; s += 25) {
      babySum += sampleProfile(baby.profile, track, s);
      hardSum += sampleProfile(hard.profile, track, s);
      wetSum += sampleProfile(hardWet.profile, track, s);
    }
    expect(hardSum).toBeGreaterThan(babySum * 1.08);
    expect(wetSum).toBeLessThan(hardSum);
  });

  test('difficulty assigns per-car AI levels with two guaranteed Legends on hard', () => {
    const count = AI_DRIVERS.length;
    const averageRank = (difficulty: Difficulty) => {
      let rankSum = 0;
      let cars = 0;
      for (let seed = 1; seed <= 200; seed++) {
        const levels = assignAiLevels(DIFFICULTIES[difficulty], count, mulberry32(seed));
        for (const level of levels) {
          rankSum += AI_LEVEL_ORDER.indexOf(level);
          cars++;
        }
      }
      return rankSum / cars;
    };

    expect(averageRank('baby')).toBeLessThan(averageRank('easy'));
    expect(averageRank('easy')).toBeLessThan(averageRank('medium'));
    expect(averageRank('medium')).toBeLessThan(averageRank('hard'));

    for (let seed = 1; seed <= 50; seed++) {
      const hardLevels = assignAiLevels(DIFFICULTIES.hard, count, mulberry32(seed));
      expect(hardLevels.filter((level) => level === 'hard')).toHaveLength(2);

      const babyLevels = assignAiLevels(DIFFICULTIES.baby, count, mulberry32(seed));
      expect(babyLevels.every((level) => level === 'baby' || level === 'easy')).toBe(true);
    }

    const race = makeRace({ difficulty: 'hard', seed: 7 });
    expect(race.aiRacers.filter((racer) => racer.state.aiLevel === 'hard')).toHaveLength(2);
    for (const racer of race.aiRacers) {
      expect(AI_LEVELS[racer.state.aiLevel].id).toBe(racer.state.aiLevel);
    }
  });

  test('crossing the finish line completes the final lap and builds a victory summary', () => {
    const race = makeRace({ trackId: 'las-vegas', difficulty: 'easy', laps: 3 });
    runCountdown(race);
    const L = race.track.length;
    const sBefore = L - 0.1;
    const frame = race.track.sampleAt(sBefore);

    race.lapsCompleted = 2;
    race.bestLap = 70;
    race.lapStartTime = 0;
    race.raceTime = 60;
    race.player.d = 2 * L + sBefore;
    race.player.s = frame.s;
    race.player.sampleIndex = frame.index;
    race.player.x = frame.x;
    race.player.z = frame.z;
    race.player.lat = 0;
    race.player.yaw = Math.atan2(-frame.tx, -frame.tz);
    race.player.vx = -Math.sin(race.player.yaw) * 30;
    race.player.vz = -Math.cos(race.player.yaw) * 30;
    race.player.speed = 30;

    race.update(FIXED_STEP);
    const events = race.drainEvents();

    expect(race.phase).toBe('finished');
    expect(race.finishReason).toBe('finished');
    expect(race.lapsCompleted).toBe(3);
    expect(race.finishTime).not.toBeNull();
    expect(race.lastLap).toBeGreaterThan(60);
    expect(race.overallFastest?.isPlayer).toBe(true);
    const lapEvent = events.find((event) => event.type === 'lapComplete');
    expect(lapEvent?.type).toBe('lapComplete');
    if (lapEvent?.type === 'lapComplete') {
      expect(lapEvent.lapsCompleted).toBe(3);
      expect(lapEvent.personalBest).toBe(true);
      expect(lapEvent.sessionBest).toBe(true);
      expect(lapEvent.finalLap).toBe(false);
    }
    expect(events.some((event) => event.type === 'finished' && event.reason === 'finished')).toBe(
      true,
    );

    const summary = race.summary;
    expect(summary).not.toBeNull();
    if (!summary) return;
    expect(summary.headline).toBe('VICTORY');
    expect(summary.position).toBe(1);
    expect(summary.reason).toBe('finished');
    expect(summary.rows).toHaveLength(20);
    expect(summary.rows[0]?.isPlayer).toBe(true);
    expect(summary.rows[0]?.position).toBe(1);
    expect(summary.rows[0]?.gapText).toBe('WINNER');
    expect(summary.rows[0]?.status).toBe('finished');
    expect(summary.rows.slice(1).every((row) => row.position !== null && row.position >= 2)).toBe(
      true,
    );
    expect(summary.fastestLap?.isPlayer).toBe(true);
    expect(summary.stats.lapsCompleted).toBe(3);
    expect(summary.stats.bestLap).toBeCloseTo(race.lastLap ?? 0, 6);
    expect(summary.stats.gearbox).toBe('auto');
    expect(summary.stats.averageSpeedKmh).toBeGreaterThan(0);
    expect(summary.stats.bestSectors).toHaveLength(3);
    expect(summary.stats.cornerTime + summary.stats.straightTime).toBeGreaterThan(0);
    expect(summary.stats.lapTimes.length).toBeGreaterThan(0);
    expect(summary.sessionKind).toBe('race');
    expect(summary.sessionLabel).toBe('RACE');
    expect(summary.totalLaps).toBe(3);
    expect(summary.driverMetrics).toHaveLength(20);
    expect(summary.driverMetrics[0]?.position).toBe(1);
    expect(summary.driverMetrics.some((metrics) => metrics.isPlayer)).toBe(true);
    expect(
      summary.driverMetrics.every(
        (metrics) =>
          Number.isFinite(metrics.averageSpeedKmh) &&
          metrics.cornerTime >= 0 &&
          metrics.straightTime >= 0,
      ),
    ).toBe(true);
  });

  test('an AI car that already finished is classified ahead of the player', () => {
    const race = makeRace({ trackId: 'interlagos', difficulty: 'medium', laps: 3 });
    runCountdown(race);
    const leader = race.aiRacers[0];
    if (!leader) throw new Error('missing AI racer');
    leader.finishTime = 150;
    leader.lapsCompleted = 3;
    leader.bestLap = 51.2;
    leader.state.finished = true;
    leader.state.finishTime = 150;
    leader.state.d = race.totalDistance + 20;

    const L = race.track.length;
    const sBefore = L - 0.1;
    const frame = race.track.sampleAt(sBefore);
    race.lapsCompleted = 2;
    race.lapStartTime = 0;
    race.raceTime = 155;
    race.player.d = 2 * L + sBefore;
    race.player.s = frame.s;
    race.player.sampleIndex = frame.index;
    race.player.x = frame.x;
    race.player.z = frame.z;
    race.player.lat = 0;
    race.player.yaw = Math.atan2(-frame.tx, -frame.tz);
    race.player.vx = -Math.sin(race.player.yaw) * 30;
    race.player.vz = -Math.cos(race.player.yaw) * 30;
    race.player.speed = 30;

    race.update(FIXED_STEP);
    const summary = race.summary;
    expect(summary).not.toBeNull();
    if (!summary) return;
    expect(summary.position).toBe(2);
    expect(summary.headline).toBe('PODIUM');
    expect(summary.rows[0]?.driver.code).toBe(leader.state.driver.code);
    expect(summary.rows[0]?.gapText).toBe('WINNER');
    expect(summary.rows[0]?.totalTime).toBe(150);
    expect(summary.rows[1]?.isPlayer).toBe(true);
    expect(summary.rows[1]?.gapText.startsWith('+')).toBe(true);
    expect(summary.rows[1]?.totalTime).toBeGreaterThan(155);
  });

  test('running out of fuel retires the car and flags a DNF', () => {
    const race = makeRace({ trackId: 'monaco', difficulty: 'easy', laps: 3 });
    runCountdown(race);
    race.player.fuel = 0;
    race.player.speed = 0;
    race.player.vx = 0;
    race.player.vz = 0;

    let events: RaceEvent[] = [];
    for (let i = 0; i < 180 && race.phase === 'racing'; i++) {
      race.update(FIXED_STEP);
      events = events.concat(race.drainEvents());
    }

    expect(race.phase).toBe('retired');
    expect(race.finishReason).toBe('fuel');
    expect(events.some((event) => event.type === 'fuelEmpty')).toBe(true);
    expect(events.some((event) => event.type === 'finished' && event.reason === 'fuel')).toBe(true);
    const summary = race.summary;
    expect(summary).not.toBeNull();
    if (!summary) return;
    expect(summary.headline).toBe('RETIRED');
    expect(summary.position).toBeNull();
    expect(summary.reason).toBe('fuel');
    const playerRow = summary.rows.find((row) => row.isPlayer);
    expect(playerRow?.status).toBe('retired');
    expect(playerRow?.position).toBeNull();
    expect(playerRow?.timeText).toBe('DNF');
    expect(playerRow?.gapText).toBe('Out of fuel');
    expect(summary.rows[0]?.isPlayer).toBe(false);
    expect(summary.rows[0]?.gapText).toBe('LEADER');
  });

  test('contact with an AI car causes damage and can retire the player', () => {
    const race = makeRace({ trackId: 'interlagos', difficulty: 'medium', laps: 3 });
    runCountdown(race);
    const rival = race.aiRacers[0];
    if (!rival) throw new Error('missing AI racer');
    rival.state.d = race.player.d;
    rival.state.lat = race.player.lat;
    rival.state.speed = 0;
    rival.contactCooldown = 0;
    race.player.damage = 99;
    race.update(FIXED_STEP);

    const events = race.drainEvents();
    expect(events.some((event) => event.type === 'collision')).toBe(true);
    expect(race.phase).toBe('retired');
    expect(race.finishReason).toBe('damage');
    const summary = race.summary;
    expect(summary?.headline).toBe('RETIRED');
    expect(summary?.rows.find((row) => row.isPlayer)?.gapText).toBe('Damage');
  });

  test('critical fuel, tyre and damage levels each raise one warning', () => {
    const race = makeRace();
    runCountdown(race);
    race.player.fuel = race.player.fuelStart * 0.1;
    race.player.tyreWear = 15;
    race.player.damage = 75;

    race.update(FIXED_STEP);
    race.update(FIXED_STEP);
    const events = race.drainEvents();
    for (const type of ['fuelLow', 'tyreCritical', 'damageCritical'] as const) {
      expect(events.filter((event) => event.type === type)).toHaveLength(1);
    }
  });

  test('standings track the field once the race is under way', () => {
    const race = makeRace();
    runCountdown(race);
    race.setInput({ throttle: 0.35 });
    for (let i = 0; i < 120; i++) race.update(1 / 60);

    const standings = race.getStandings();
    expect(standings).toHaveLength(20);
    expect(standings[0]?.position).toBe(1);
    expect(standings[0]?.gapText).toBe('LEADER');
    for (const row of standings.slice(1)) {
      expect(row.gapText.length).toBeGreaterThan(0);
    }
    expect(race.position).toBeGreaterThanOrEqual(1);
    expect(race.position).toBeLessThanOrEqual(20);
    expect(race.raceTime).toBeGreaterThan(1.9);
    expect(race.player.d).toBeLessThan(race.track.length);
    for (const racer of race.aiRacers) {
      expect(racer.state.d).toBeGreaterThan(-200);
    }
  });

  test('race telemetry tracks average speed, corner/straight time and sectors', () => {
    const race = makeRace({ trackId: 'interlagos', laps: 3 });
    runCountdown(race);
    race.setInput({ throttle: 1 });
    for (let i = 0; i < 120; i++) race.update(1 / 60);

    expect(race.averageSpeed).toBeGreaterThan(1);
    expect(race.averageSpeed * 3.6).toBeLessThan(400);
    expect(race.totalCornerTime + race.totalStraightTime).toBeCloseTo(race.raceTime, 5);
    expect(race.totalCornerTime).toBeGreaterThanOrEqual(0);
    expect(race.totalStraightTime).toBeGreaterThanOrEqual(0);
    expect(race.lastSectors).toEqual([null, null, null]);

    const L = race.track.length;
    const placeAt = (d: number, targetTime: number) => {
      const wrapped = ((d % L) + L) % L;
      const frame = race.track.sampleAt(wrapped);
      race.raceTime = targetTime - FIXED_STEP;
      race.player.d = d;
      race.player.s = frame.s;
      race.player.sampleIndex = frame.index;
      race.player.x = frame.x;
      race.player.z = frame.z;
      race.player.lat = 0;
      race.player.yaw = Math.atan2(-frame.tx, -frame.tz);
      race.player.vx = -Math.sin(race.player.yaw) * 30;
      race.player.vz = -Math.cos(race.player.yaw) * 30;
      race.player.speed = 30;
      race.update(FIXED_STEP);
    };

    // Cross sector 1, sector 2 and the lap line in sequence.
    race.raceTime = 20;
    race.lapStartTime = 0;
    placeAt(L / 3 - 0.05, 20);
    expect(race.currentSector).toBe(1);
    expect(race.currentSectors[0]).not.toBeNull();
    placeAt((2 * L) / 3 - 0.05, 40);
    expect(race.currentSector).toBe(2);
    expect(race.currentSectors[1]).not.toBeNull();
    placeAt(L - 0.05, 60);
    expect(race.lapsCompleted).toBe(1);
    expect(race.lastSectors.every((time) => time !== null)).toBe(true);
    const sectorSum = race.lastSectors.reduce<number>((sum, time) => sum + (time ?? 0), 0);
    expect(sectorSum).toBeCloseTo(race.lastLap ?? 0, 6);
    expect(race.bestSectors).toEqual(race.lastSectors);
  });

  test('car and race metrics are recorded for all twenty drivers', () => {
    const race = makeRace({ trackId: 'interlagos', laps: 3 });
    runCountdown(race);
    race.setInput({ throttle: 0.6 });
    for (let i = 0; i < 240; i++) race.update(1 / 60);

    const metrics = race.getDriverMetrics();
    expect(metrics).toHaveLength(20);
    expect(new Set(metrics.map((entry) => entry.driver.id)).size).toBe(20);
    expect(metrics.map((entry) => entry.position)).toEqual(
      Array.from({ length: 20 }, (_, index) => index + 1),
    );
    for (const entry of metrics) {
      expect(Number.isFinite(entry.averageSpeedKmh)).toBe(true);
      expect(entry.averageSpeedKmh).toBeGreaterThanOrEqual(0);
      expect(entry.topSpeedKmh).toBeGreaterThan(0);
      expect(entry.cornerTime).toBeGreaterThanOrEqual(0);
      expect(entry.straightTime).toBeGreaterThanOrEqual(0);
      expect(entry.cornerTime + entry.straightTime).toBeGreaterThan(0);
      expect(entry.distanceKm).toBeGreaterThan(0);
      expect(entry.bestSectors).toHaveLength(3);
      expect(entry.lastSectors).toHaveLength(3);
      expect(entry.lapTimes.every((time) => time > 0)).toBe(true);
    }

    const player = metrics.find((entry) => entry.isPlayer);
    expect(player?.topSpeedKmh).toBeCloseTo(race.topSpeed * 3.6, 6);
    expect(player?.bestSectors).toEqual(race.bestSectors);
    expect(player?.cornerTime).toBeCloseTo(race.totalCornerTime, 6);
    expect(player?.straightTime).toBeCloseTo(race.totalStraightTime, 6);

    const rival = race.aiRacers[0];
    if (!rival) return;
    race.raceTime = 30;
    rival.state.d = race.track.length / 3 + 0.05;
    rival.lapsCompleted = 0;
    rival.finishTime = null;
    rival.state.finished = false;
    race.update(FIXED_STEP);
    const rivalMetrics = race
      .getDriverMetrics()
      .find((entry) => entry.driver.id === rival.state.driver.id);
    expect(rivalMetrics?.bestSectors[0]).not.toBeNull();
    expect(rivalMetrics?.bestSectors[0] ?? 0).toBeGreaterThan(0);
  });

  test('a fresh simulation rejects zero or invalid delta time without moving time', () => {
    const race = makeRace();
    const elapsed = race.countdownElapsed;
    race.update(0);
    race.update(Number.NaN);
    race.update(-4);
    expect(race.countdownElapsed).toBe(elapsed);
    expect(race.phase).toBe('countdown');
  });

  test('mulberry32 is deterministic and stays in the unit interval', () => {
    const a = mulberry32(123);
    const b = mulberry32(123);
    for (let i = 0; i < 20; i++) {
      const value = a();
      expect(value).toBe(b());
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });
});
