import { describe, expect, test } from 'bun:test';
import type { RaceConfig } from '../src/game/config';
import { FIXED_STEP, type RaceSession } from '../src/game/race';
import { buildGridSlots } from '../src/game/tracks';
import { GP_STAGE_LAPS, GP_STAGE_ORDER, GrandPrixWeekend } from '../src/game/weekend';

function makeConfig(overrides: Partial<RaceConfig> = {}): RaceConfig {
  return {
    mode: 'grand-prix',
    trackId: 'monaco',
    difficulty: 'medium',
    weather: 'sunny',
    gearbox: 'auto',
    tyre: 'medium',
    laps: 3,
    graphics: 'high',
    seed: 42,
    ...overrides,
  };
}

function runCountdown(race: RaceSession): void {
  let guard = 0;
  while (race.phase === 'countdown' && guard < 2000) {
    race.update(1 / 60);
    guard++;
  }
  expect(race.phase).toBe('racing');
}

function completeLap(race: RaceSession, lapNumber: number, targetTime: number): void {
  const track = race.track;
  const frame = track.sampleAt(track.length - 0.05);
  race.raceTime = targetTime - FIXED_STEP;
  race.player.d = lapNumber * track.length - 0.05;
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
}

function runStage(race: RaceSession, targetTimes: readonly number[]): void {
  runCountdown(race);
  for (let lap = 0; lap < targetTimes.length; lap++) {
    completeLap(race, lap + 1, targetTimes[lap] ?? 0);
  }
}

describe('Grand Prix weekend', () => {
  test('runs qualifying, sprint and feature with advancing grids', () => {
    const weekend = new GrandPrixWeekend(makeConfig());
    const qualifying = weekend.session;
    expect(weekend.stage).toBe('qualifying');
    expect(qualifying.sessionKind).toBe('qualifying');
    expect(qualifying.sessionLabel).toBe('QUALIFYING');
    expect(qualifying.laps).toBe(GP_STAGE_LAPS.qualifying);
    expect(qualifying.totalCars).toBe(20);
    expect(qualifying.aiRacers).toHaveLength(19);

    runStage(qualifying, [20, 30, 40]);
    expect(qualifying.phase).toBe('finished');
    const qualiSummary = qualifying.summary;
    expect(qualiSummary).not.toBeNull();
    if (!qualiSummary) return;
    expect(qualiSummary.sessionKind).toBe('qualifying');
    expect(qualiSummary.headline).toBe('POLE');
    expect(qualiSummary.position).toBe(1);
    expect(qualiSummary.rows).toHaveLength(20);
    expect(qualiSummary.stats.lapTimes).toEqual([20, 10, 10]);
    expect(qualiSummary.stats.bestLap).toBeCloseTo(10, 3);
    const qualifyingTimes = qualiSummary.rows.map((row) => row.bestLap ?? Number.POSITIVE_INFINITY);
    expect([...qualifyingTimes].sort((a, b) => a - b)).toEqual(qualifyingTimes);
    expect(qualiSummary.rows[0]?.isPlayer).toBe(true);
    expect(qualiSummary.rows[0]?.gapText).toBe('POLE');

    const sprint = weekend.advance();
    expect(sprint).not.toBeNull();
    if (!sprint) return;
    expect(weekend.stage).toBe('sprint');
    expect(weekend.stageNumber).toBe(2);
    expect(sprint.laps).toBe(GP_STAGE_LAPS.sprint);
    expect(sprint.sessionKind).toBe('race');
    expect(sprint.sessionLabel).toBe('SPRINT');
    expect(sprint.gridOrder).toEqual(qualiSummary.rows.map((row) => row.driver.id));
    const grid = buildGridSlots(sprint.track, 20);
    expect(sprint.gridOrder[0]).toBe('player');
    expect(sprint.player.d).toBe(grid[0]?.d ?? 0);

    runStage(sprint, [20, 40, 60, 80, 100]);
    expect(sprint.phase).toBe('finished');
    const sprintSummary = sprint.summary;
    expect(sprintSummary).not.toBeNull();
    if (!sprintSummary) return;
    expect(sprintSummary.rows).toHaveLength(20);

    const feature = weekend.advance();
    expect(feature).not.toBeNull();
    if (!feature) return;
    expect(weekend.stage).toBe('feature');
    expect(weekend.stageNumber).toBe(3);
    expect(feature.laps).toBe(GP_STAGE_LAPS.feature);
    expect(feature.sessionKind).toBe('race');
    expect(feature.sessionLabel).toBe('FEATURE');
    expect(feature.gridOrder).toEqual(sprintSummary.rows.map((row) => row.driver.id));

    runStage(
      feature,
      Array.from({ length: 10 }, (_, index) => (index + 1) * 25),
    );
    expect(feature.phase).toBe('finished');
    expect(feature.summary?.rows).toHaveLength(20);
    expect(weekend.advance()).toBeNull();
    expect(weekend.completed).toBe(true);
    expect(weekend.results.qualifying).toBe(qualiSummary);
    expect(weekend.results.sprint).toBe(sprintSummary);
    expect(weekend.results.feature ?? null).toBe(feature.summary);
    expect(GP_STAGE_ORDER).toEqual(['qualifying', 'sprint', 'feature']);
  });

  test('restartStage rebuilds the current stage from the same grid', () => {
    const weekend = new GrandPrixWeekend(makeConfig({ seed: 7 }));
    const original = weekend.session;
    const restarted = weekend.restartStage();
    expect(weekend.stage).toBe('qualifying');
    expect(restarted).not.toBe(original);
    expect(restarted.phase).toBe('countdown');
    expect(restarted.laps).toBe(GP_STAGE_LAPS.qualifying);
    expect(restarted.gridOrder).toEqual(original.gridOrder);
    expect(restarted.seed).not.toBe(original.seed);
  });

  test('qualifying keeps the grid stable when a driver retires with no time', () => {
    const weekend = new GrandPrixWeekend(makeConfig({ seed: 11 }));
    const qualifying = weekend.session;
    runCountdown(qualifying);
    completeLap(qualifying, 1, 30);
    qualifying.player.fuel = 0;
    qualifying.player.speed = 0;
    qualifying.player.vx = 0;
    qualifying.player.vz = 0;
    for (let i = 0; i < 180 && qualifying.phase === 'racing'; i++) {
      qualifying.update(FIXED_STEP);
    }
    expect(qualifying.phase).toBe('retired');
    const summary = qualifying.summary;
    expect(summary).not.toBeNull();
    if (!summary) return;
    expect(summary.headline).toBe('RETIRED');
    expect(summary.position).toBeNull();
    const playerRow = summary.rows.find((row) => row.isPlayer);
    expect(playerRow?.status).toBe('retired');
    expect(playerRow?.position).toBeNull();
    expect(summary.rows).toHaveLength(20);
    const next = weekend.advance();
    expect(next).not.toBeNull();
    if (!next) return;
    expect(next.gridOrder).toHaveLength(20);
    expect(new Set(next.gridOrder).size).toBe(20);
  });
});
