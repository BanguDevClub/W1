import { formatClock, formatLapTime } from '../game/format';
import type { DriverMetrics } from '../game/race';

export type TelemetryMetricId =
  'bestLap' | 'averageSpeedKmh' | 'topSpeedKmh' | 'sectors' | 'cornerTime' | 'straightTime';

export interface TelemetryMetricDefinition {
  id: TelemetryMetricId;
  label: string;
  lowerIsBetter: boolean;
  value: (metrics: DriverMetrics) => number | null;
  format: (metrics: DriverMetrics) => string;
}

export type TelemetrySortId =
  | 'position'
  | 'bestLap'
  | 'averageSpeedKmh'
  | 'topSpeedKmh'
  | 'cornerTime'
  | 'straightTime'
  | 'lapsCompleted';

export type TelemetryScope = 'all' | 'top10' | 'podium' | 'player';

export interface TelemetryFilters {
  search: string;
  team: string;
  scope: TelemetryScope;
}

export const TELEMETRY_SCOPE_ORDER: readonly TelemetryScope[] = [
  'all',
  'top10',
  'podium',
  'player',
];

export const TELEMETRY_SCOPE_LABELS: Record<TelemetryScope, string> = {
  all: 'All drivers',
  top10: 'Top 10',
  podium: 'Podium',
  player: 'You',
};

export const TELEMETRY_SORT_ORDER: readonly TelemetrySortId[] = [
  'position',
  'bestLap',
  'averageSpeedKmh',
  'topSpeedKmh',
  'cornerTime',
  'straightTime',
  'lapsCompleted',
];

export const TELEMETRY_SORT_LABELS: Record<TelemetrySortId, string> = {
  position: 'Classification',
  bestLap: 'Best lap',
  averageSpeedKmh: 'Average speed',
  topSpeedKmh: 'Top speed',
  cornerTime: 'Corner time',
  straightTime: 'Straight time',
  lapsCompleted: 'Laps completed',
};

export function totalBestSectorTime(metrics: DriverMetrics): number | null {
  const [s1, s2, s3] = metrics.bestSectors;
  if (s1 === null || s2 === null || s3 === null) return null;
  return s1 + s2 + s3;
}

const BEST_LAP_METRIC: TelemetryMetricDefinition = {
  id: 'bestLap',
  label: 'Best lap',
  lowerIsBetter: true,
  value: (metrics) => metrics.bestLap,
  format: (metrics) => formatLapTime(metrics.bestLap),
};

export const TELEMETRY_METRICS: readonly TelemetryMetricDefinition[] = [
  BEST_LAP_METRIC,
  {
    id: 'averageSpeedKmh',
    label: 'Avg speed',
    lowerIsBetter: false,
    value: (metrics) => metrics.averageSpeedKmh,
    format: (metrics) => `${Math.round(metrics.averageSpeedKmh)} km/h`,
  },
  {
    id: 'topSpeedKmh',
    label: 'Top speed',
    lowerIsBetter: false,
    value: (metrics) => metrics.topSpeedKmh,
    format: (metrics) => `${Math.round(metrics.topSpeedKmh)} km/h`,
  },
  {
    id: 'sectors',
    label: 'Sectors',
    lowerIsBetter: true,
    value: totalBestSectorTime,
    format: (metrics) => formatLapTime(totalBestSectorTime(metrics)),
  },
  {
    id: 'cornerTime',
    label: 'Corners',
    lowerIsBetter: true,
    value: (metrics) => metrics.cornerTime,
    format: (metrics) => formatClock(metrics.cornerTime),
  },
  {
    id: 'straightTime',
    label: 'Straights',
    lowerIsBetter: true,
    value: (metrics) => metrics.straightTime,
    format: (metrics) => formatClock(metrics.straightTime),
  },
];

export function getTelemetryMetric(id: TelemetryMetricId): TelemetryMetricDefinition {
  return TELEMETRY_METRICS.find((metric) => metric.id === id) ?? BEST_LAP_METRIC;
}

export function filterDriverMetrics(
  metrics: readonly DriverMetrics[],
  filters: TelemetryFilters,
): DriverMetrics[] {
  const query = filters.search.trim().toLowerCase();
  return metrics.filter((entry) => {
    if (filters.scope === 'top10' && (entry.position === null || entry.position > 10)) {
      return false;
    }
    if (filters.scope === 'podium' && (entry.position === null || entry.position > 3)) {
      return false;
    }
    if (filters.scope === 'player' && !entry.isPlayer) return false;
    if (filters.team !== 'all' && entry.driver.team !== filters.team) return false;
    if (query.length > 0) {
      const haystack =
        `${entry.driver.name} ${entry.driver.code} ${entry.driver.team} #${entry.driver.number}`.toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
}

function compareNullable(
  left: number | null,
  right: number | null,
  lowerIsBetter: boolean,
): number {
  if (left === null && right === null) return 0;
  if (left === null) return 1;
  if (right === null) return -1;
  return lowerIsBetter ? left - right : right - left;
}

export function sortDriverMetrics(
  metrics: readonly DriverMetrics[],
  sort: TelemetrySortId,
): DriverMetrics[] {
  return [...metrics].sort((a, b) => {
    let result = 0;
    if (sort === 'position') {
      result = (a.position ?? Number.MAX_SAFE_INTEGER) - (b.position ?? Number.MAX_SAFE_INTEGER);
    } else if (sort === 'bestLap') {
      result = compareNullable(a.bestLap, b.bestLap, true);
    } else if (sort === 'averageSpeedKmh') {
      result = compareNullable(a.averageSpeedKmh, b.averageSpeedKmh, false);
    } else if (sort === 'topSpeedKmh') {
      result = compareNullable(a.topSpeedKmh, b.topSpeedKmh, false);
    } else if (sort === 'cornerTime') {
      result = compareNullable(a.cornerTime, b.cornerTime, true);
    } else if (sort === 'straightTime') {
      result = compareNullable(a.straightTime, b.straightTime, true);
    } else {
      result = compareNullable(a.lapsCompleted, b.lapsCompleted, false);
    }
    if (result !== 0) return result;
    const pa = a.position ?? Number.MAX_SAFE_INTEGER;
    const pb = b.position ?? Number.MAX_SAFE_INTEGER;
    if (pa !== pb) return pa - pb;
    return a.driver.code.localeCompare(b.driver.code);
  });
}

export function sortDriverMetricsByMetric(
  metrics: readonly DriverMetrics[],
  metricId: TelemetryMetricId,
): DriverMetrics[] {
  const metric = getTelemetryMetric(metricId);
  return [...metrics].sort((a, b) => {
    const result = compareNullable(metric.value(a), metric.value(b), metric.lowerIsBetter);
    if (result !== 0) return result;
    const pa = a.position ?? Number.MAX_SAFE_INTEGER;
    const pb = b.position ?? Number.MAX_SAFE_INTEGER;
    if (pa !== pb) return pa - pb;
    return a.driver.code.localeCompare(b.driver.code);
  });
}

export function computeBarFractions(
  values: readonly (number | null)[],
  lowerIsBetter: boolean,
): number[] {
  const finite = values.filter(
    (value): value is number => value !== null && Number.isFinite(value),
  );
  if (finite.length === 0) return values.map(() => 0);
  const min = Math.min(...finite);
  const max = Math.max(...finite);
  if (max === min) {
    const empty = max === 0 && min === 0;
    return values.map((value) => (value === null || empty ? 0 : 1));
  }
  return values.map((value) => {
    if (value === null) return 0;
    const ratio = lowerIsBetter ? (max - value) / (max - min) : (value - min) / (max - min);
    return 0.16 + 0.84 * Math.max(0, Math.min(1, ratio));
  });
}
