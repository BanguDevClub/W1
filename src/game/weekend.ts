import type { RaceConfig } from './config';
import { RaceSession, type RaceSessionOptions, type RaceSummary } from './race';

export const GP_STAGE_ORDER = ['qualifying', 'sprint', 'feature'] as const;
export type GpStage = (typeof GP_STAGE_ORDER)[number];

export const GP_STAGE_LAPS: Record<GpStage, number> = {
  qualifying: 3,
  sprint: 5,
  feature: 10,
};

export const GP_STAGE_LABELS: Record<GpStage, string> = {
  qualifying: 'Qualifying',
  sprint: 'Sprint',
  feature: 'Feature',
};

export const GP_STAGE_TAGS: Record<GpStage, string> = {
  qualifying: 'QUALIFYING',
  sprint: 'SPRINT',
  feature: 'FEATURE',
};

/**
 * Runs a Grand Prix weekend: three practice laps set the grid, a five-lap
 * sprint follows from that classification, and the ten-lap feature closes it
 * out. Each stage is a deterministic RaceSession seeded from the weekend seed.
 */
export class GrandPrixWeekend {
  readonly config: RaceConfig;
  readonly seed: number;
  readonly results: Partial<Record<GpStage, RaceSummary>> = {};

  stage: GpStage = 'qualifying';
  session: RaceSession;

  private attempt = 0;

  constructor(config: RaceConfig) {
    this.config = config;
    this.seed = (config.seed ?? Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
    this.session = this.buildSession('qualifying', undefined, 0);
  }

  get stageIndex(): number {
    return GP_STAGE_ORDER.indexOf(this.stage);
  }

  get stageNumber(): number {
    return this.stageIndex + 1;
  }

  get nextStage(): GpStage | null {
    return GP_STAGE_ORDER[this.stageIndex + 1] ?? null;
  }

  get isFinalStage(): boolean {
    return this.stage === 'feature';
  }

  get completed(): boolean {
    return this.results.feature !== undefined;
  }

  /** Record the finished stage and build the next one from its classification. */
  advance(): RaceSession | null {
    const summary = this.session.summary;
    if (!summary) return null;
    if (this.results[this.stage]) return null;
    this.results[this.stage] = summary;

    const next = this.nextStage;
    if (!next) return null;
    const gridOrder = summary.rows.map((row) => row.driver.id);
    this.stage = next;
    this.attempt = 0;
    this.session = this.buildSession(next, gridOrder, 0);
    return this.session;
  }

  /** Re-run the current stage from the same starting order. */
  restartStage(): RaceSession {
    this.attempt += 1;
    delete this.results[this.stage];
    const gridOrder = this.session.gridOrder;
    this.session = this.buildSession(this.stage, gridOrder, this.attempt);
    return this.session;
  }

  private buildSession(
    stage: GpStage,
    gridOrder: readonly string[] | undefined,
    attempt: number,
  ): RaceSession {
    const options: RaceSessionOptions = {
      laps: GP_STAGE_LAPS[stage],
      session: stage === 'qualifying' ? 'qualifying' : 'race',
      label: GP_STAGE_TAGS[stage],
    };
    if (gridOrder) options.gridOrder = gridOrder;
    const seed = this.seedForStage(stage, attempt);
    return new RaceSession({ ...this.config, seed }, options);
  }

  private seedForStage(stage: GpStage, attempt: number): number {
    const stageOffset = GP_STAGE_ORDER.indexOf(stage) * 0x9e3779b1;
    return (this.seed + stageOffset + attempt * 0x85ebca6b) >>> 0;
  }
}
