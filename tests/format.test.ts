import { describe, expect, test } from 'bun:test';
import {
  formatClock,
  formatGap,
  formatLapTime,
  formatSectorTime,
  formatSpeed,
  ordinal,
} from '../src/game/format';

describe('formatting', () => {
  test('lap times carry minutes, seconds and milliseconds', () => {
    expect(formatLapTime(0)).toBe('0:00.000');
    expect(formatLapTime(65.4321)).toBe('1:05.432');
    expect(formatLapTime(9.9999)).toBe('0:09.999');
    expect(formatLapTime(null)).toBe('--:--.---');
    expect(formatLapTime(Number.NaN)).toBe('--:--.---');
    expect(formatLapTime(-1)).toBe('--:--.---');
  });

  test('gaps, clocks, speeds and ordinals stay display-safe', () => {
    expect(formatGap(1.2345)).toBe('+1.235');
    expect(formatGap(1.2345, 1)).toBe('+1.2');
    expect(formatGap(-4)).toBe('+0.000');
    expect(formatGap(null)).toBe('—');
    expect(formatSectorTime(28.4123)).toBe('28.412');
    expect(formatSectorTime(0)).toBe('0.000');
    expect(formatSectorTime(null)).toBe('--.---');
    expect(formatSectorTime(Number.NaN)).toBe('--.---');
    expect(formatClock(83.47)).toBe('1:23.4');
    expect(formatSpeed(27.7778)).toBe('100');
    expect(formatSpeed(-3)).toBe('0');
    expect(ordinal(1)).toBe('1st');
    expect(ordinal(2)).toBe('2nd');
    expect(ordinal(3)).toBe('3rd');
    expect(ordinal(4)).toBe('4th');
    expect(ordinal(11)).toBe('11th');
    expect(ordinal(23)).toBe('23rd');
  });
});
