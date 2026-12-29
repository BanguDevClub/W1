import { describe, expect, test } from 'bun:test';
import { AI_DRIVERS, PLAYER_DRIVER } from '../src/game/config';
import type { DriverMetrics } from '../src/game/race';
import {
  computeBarFractions,
  filterDriverMetrics,
  sortDriverMetrics,
  sortDriverMetricsByMetric,
  totalBestSectorTime,
} from '../src/ui/telemetryModel';

function metric(
  driver: DriverMetrics['driver'],
  overrides: Partial<DriverMetrics> = {},
): DriverMetrics {
  return {
    driver,
    isPlayer: driver.isPlayer === true,
    position: 1,
    lapsCompleted: 2,
    bestLap: 30,
    lastLap: 31,
    lapTimes: [31, 30],
    bestSectors: [10, 10, 10],
    lastSectors: [10, 10, 11],
    averageSpeedKmh: 80,
    topSpeedKmh: 120,
    cornerTime: 12,
    straightTime: 20,
    distanceKm: 1.2,
    finished: false,
    retired: false,
    aiLevel: null,
    ...overrides,
  };
}

describe('telemetry dashboard model', () => {
  const rival = AI_DRIVERS[0];
  const secondRival = AI_DRIVERS[1];
  if (!rival || !secondRival) throw new Error('missing test drivers');

  const player = metric(PLAYER_DRIVER, { position: 4, bestLap: 32, averageSpeedKmh: 78 });
  const first = metric(rival, {
    position: 1,
    bestLap: 29,
    averageSpeedKmh: 85,
    topSpeedKmh: 130,
    cornerTime: 10,
    straightTime: 18,
    aiLevel: 'hard',
  });
  const second = metric(secondRival, {
    position: 8,
    bestLap: 31,
    averageSpeedKmh: 80,
    topSpeedKmh: 122,
    cornerTime: 13,
    straightTime: 21,
    aiLevel: 'easy',
  });
  const all = [player, second, first];

  test('filters by search, team and classification scope', () => {
    expect(filterDriverMetrics(all, { search: '', team: 'all', scope: 'all' })).toHaveLength(3);
    expect(filterDriverMetrics(all, { search: 'you', team: 'all', scope: 'all' })).toEqual([
      player,
    ]);
    expect(filterDriverMetrics(all, { search: '', team: first.driver.team, scope: 'all' })).toEqual(
      [first],
    );
    expect(filterDriverMetrics(all, { search: '', team: 'all', scope: 'top10' })).toHaveLength(3);
    expect(filterDriverMetrics(all, { search: '', team: 'all', scope: 'podium' })).toEqual([first]);
  });

  test('sorts by classification and performance metrics', () => {
    expect(sortDriverMetrics(all, 'position').map((entry) => entry.driver.id)).toEqual([
      first.driver.id,
      player.driver.id,
      second.driver.id,
    ]);
    expect(sortDriverMetrics(all, 'bestLap').map((entry) => entry.driver.id)).toEqual([
      first.driver.id,
      second.driver.id,
      player.driver.id,
    ]);
    expect(
      sortDriverMetricsByMetric(all, 'averageSpeedKmh').map((entry) => entry.driver.id),
    ).toEqual([first.driver.id, second.driver.id, player.driver.id]);
    expect(sortDriverMetricsByMetric(all, 'topSpeedKmh')[0]?.driver.id).toBe(first.driver.id);
  });

  test('handles missing telemetry and bar normalization', () => {
    expect(totalBestSectorTime(player)).toBe(30);
    expect(totalBestSectorTime(metric(player.driver, { bestSectors: [10, null, 10] }))).toBeNull();

    const higher = computeBarFractions([10, 20, null, 0], false);
    expect(higher[1]).toBe(1);
    expect(higher[2]).toBe(0);
    expect(higher[3] ?? 0).toBeLessThan(higher[0] ?? 0);

    const lower = computeBarFractions([20, 10, null], true);
    expect(lower[1]).toBe(1);
    expect(lower[2]).toBe(0);
    expect(lower[0] ?? 0).toBeLessThan(1);
    expect(computeBarFractions([0, 0], true)).toEqual([0, 0]);
    expect(computeBarFractions([5, 5], false)).toEqual([1, 1]);
  });
});
