import { describe, expect, test } from 'bun:test';
import {
  AI_LEVEL_ORDER,
  AI_LEVELS,
  type AiLevel,
  DEFAULT_CONFIG,
  DIFFICULTIES,
  DIFFICULTY_ORDER,
  type DifficultyPreset,
  DRIVERS,
  GRAPHICS_ORDER,
  GRAPHICS_PRESETS,
  LAP_OPTIONS,
  MODE_ORDER,
  REPO_URL,
  resolveTyre,
  sanitizeConfig,
  TYRES,
} from '../src/game/config';

function expectedAiRank(preset: DifficultyPreset, carCount: number): number {
  let totalWeight = 0;
  let weightedRank = 0;
  for (const level of AI_LEVEL_ORDER) {
    const weight = preset.aiLevelWeights[level];
    totalWeight += weight;
    weightedRank += weight * AI_LEVEL_ORDER.indexOf(level);
  }
  const randomRank = weightedRank / totalWeight;
  const guaranteed = Math.min(preset.guaranteedTopCars, carCount);
  const topRank = AI_LEVEL_ORDER.length - 1;
  return ((carCount - guaranteed) * randomRank + guaranteed * topRank) / carCount;
}

describe('game configuration', () => {
  test('exposes the canonical open-source repository', () => {
    expect(REPO_URL).toBe('https://github.com/BanguDevClub/W1');
  });

  test('AI levels step up in pace, cornering and consistency', () => {
    const [baby, easy, medium, hard] = AI_LEVEL_ORDER.map((id) => AI_LEVELS[id]);
    expect(baby && easy && medium && hard).toBeTruthy();
    if (!baby || !easy || !medium || !hard) return;

    expect(baby.pace[1]).toBeLessThan(easy.pace[0]);
    expect(easy.pace[1]).toBeLessThan(medium.pace[0]);
    expect(medium.pace[1]).toBeLessThan(hard.pace[0]);
    expect(baby.corner[1]).toBeLessThan(easy.corner[0]);
    expect(easy.corner[1]).toBeLessThan(medium.corner[0]);
    expect(medium.corner[1]).toBeLessThan(hard.corner[0]);
    expect(baby.mistakeChancePerSecond).toBeGreaterThan(easy.mistakeChancePerSecond);
    expect(easy.mistakeChancePerSecond).toBeGreaterThan(medium.mistakeChancePerSecond);
    expect(medium.mistakeChancePerSecond).toBeGreaterThan(hard.mistakeChancePerSecond);
    expect(baby.reaction[0]).toBeGreaterThan(easy.reaction[1]);
    expect(easy.reaction[0]).toBeGreaterThan(hard.reaction[1]);
  });

  test('difficulty presets tune the RNG AI-level distribution and guarantee Legends', () => {
    expect(DIFFICULTY_ORDER).toEqual(['baby', 'easy', 'medium', 'hard']);
    expect(DIFFICULTIES.baby.label).toBe('Baby');

    const presets = DIFFICULTY_ORDER.map((id) => DIFFICULTIES[id]);
    for (const preset of presets) {
      const total = AI_LEVEL_ORDER.reduce((sum, level) => sum + preset.aiLevelWeights[level], 0);
      expect(total).toBeGreaterThan(0);
      for (const level of AI_LEVEL_ORDER) {
        expect(preset.aiLevelWeights[level]).toBeGreaterThanOrEqual(0);
      }
    }

    const [baby, easy, medium, hard] = presets;
    expect(baby && easy && medium && hard).toBeTruthy();
    if (!baby || !easy || !medium || !hard) return;

    const ranks = presets.map((preset) => expectedAiRank(preset, DRIVERS.length - 1));
    expect(ranks[0]).toBeLessThan(ranks[1] ?? 0);
    expect(ranks[1]).toBeLessThan(ranks[2] ?? 0);
    expect(ranks[2]).toBeLessThan(ranks[3] ?? 0);

    expect(baby.aiLevelWeights.baby).toBeGreaterThan(easy.aiLevelWeights.baby);
    expect(easy.aiLevelWeights.baby).toBeGreaterThan(medium.aiLevelWeights.baby);
    expect(hard.guaranteedTopCars).toBe(2);
    expect(hard.aiLevelWeights.hard).toBe(0);
  });

  test('graphics presets scale detail monotonically from low to ultra', () => {
    const presets = GRAPHICS_ORDER.map((id) => GRAPHICS_PRESETS[id]);
    for (let i = 1; i < presets.length; i++) {
      const prev = presets[i - 1];
      const cur = presets[i];
      if (!prev || !cur) continue;
      expect(cur.detail).toBeGreaterThan(prev.detail);
      expect(cur.rainCount).toBeGreaterThan(prev.rainCount);
      expect(cur.maxPixelRatio).toBeGreaterThanOrEqual(prev.maxPixelRatio);
      expect(cur.shadowMapSize).toBeGreaterThanOrEqual(prev.shadowMapSize);
      expect(cur.sceneryFactor).toBeGreaterThan(prev.sceneryFactor);
    }
    expect(GRAPHICS_PRESETS.low.shadows).toBe(false);
    expect(GRAPHICS_PRESETS.medium.shadows).toBe(true);
    expect(GRAPHICS_PRESETS.high.bloom).toBe(true);
    expect(GRAPHICS_PRESETS.low.bloom).toBe(false);
  });

  test('wet weather mandates full wet tyres', () => {
    expect(resolveTyre('rain', 'soft')).toBe('wet');
    expect(resolveTyre('rain', 'hard')).toBe('wet');
    expect(resolveTyre('sunny', 'soft')).toBe('soft');
    expect(resolveTyre('sunny', 'wet')).toBe('medium');
    expect(TYRES.soft.dryGrip).toBeGreaterThan(TYRES.medium.dryGrip);
    expect(TYRES.medium.dryGrip).toBeGreaterThan(TYRES.hard.dryGrip);
    expect(TYRES.soft.wearMultiplier).toBeGreaterThan(TYRES.hard.wearMultiplier);
    expect(TYRES.wet.wetGrip).toBe(1);
  });

  test('twenty-car grid has unique drivers and a player entry', () => {
    expect(MODE_ORDER).toEqual(['standard', 'grand-prix']);
    expect(DRIVERS).toHaveLength(20);
    expect(new Set(DRIVERS.map((driver) => driver.code)).size).toBe(20);
    expect(new Set(DRIVERS.map((driver) => driver.number)).size).toBe(20);
    expect(DRIVERS.filter((driver) => driver.isPlayer)).toHaveLength(1);
    expect(DRIVERS[0]?.isPlayer).toBe(true);
  });

  test('lap options include sprint, feature and long-run distances', () => {
    expect(LAP_OPTIONS.map((option) => option.laps)).toEqual([3, 5, 8]);
  });

  test('sanitizeConfig keeps valid values and rejects malformed ones', () => {
    const cleaned = sanitizeConfig({
      mode: 'grand-prix',
      trackId: 'monaco',
      difficulty: 'hard',
      weather: 'rain',
      gearbox: 'manual',
      tyre: 'soft',
      laps: 5,
      graphics: 'ultra',
      seed: 99,
    });
    expect(cleaned).toEqual({
      mode: 'grand-prix',
      trackId: 'monaco',
      difficulty: 'hard',
      weather: 'rain',
      gearbox: 'manual',
      tyre: 'soft',
      laps: 5,
      graphics: 'ultra',
      seed: 99,
    });

    expect(sanitizeConfig({ mode: 'sprint' }).mode).toBe('standard');
    expect(sanitizeConfig({ difficulty: 'baby' }).difficulty).toBe('baby');
    for (const level of AI_LEVEL_ORDER) {
      expect(sanitizeConfig({ difficulty: level as AiLevel }).difficulty).toBe(level);
    }

    const fallback = sanitizeConfig({
      mode: 'elimination',
      trackId: 'mars',
      difficulty: 'impossible',
      weather: 'snow',
      gearbox: 'cvt',
      tyre: 'banana',
      laps: 99,
      graphics: '8k',
      seed: Number.NaN,
    });
    expect(fallback).toEqual(DEFAULT_CONFIG);
    expect(sanitizeConfig(null)).toEqual(DEFAULT_CONFIG);
    expect(sanitizeConfig('nope')).toEqual(DEFAULT_CONFIG);
  });
});
