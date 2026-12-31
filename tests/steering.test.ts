import { describe, expect, test } from 'bun:test';
import {
  calibrateTilt,
  normalizeAngle,
  quantizeTilt,
  TILT_HYSTERESIS,
  TILT_LEVELS_PER_SIDE,
  TILT_STEER_LEVELS,
  TILT_THRESHOLDS,
  tiltAxisForAngle,
  tiltLevelToSteer,
  tiltTurnDegrees,
} from '../src/game/steering';

describe('tilt steering', () => {
  test('normalizes device angles to portrait/landscape quadrants', () => {
    expect(normalizeAngle(0)).toBe(0);
    expect(normalizeAngle(-90)).toBe(270);
    expect(normalizeAngle(89)).toBe(90);
    expect(normalizeAngle(450)).toBe(90);
    expect(normalizeAngle(179)).toBe(180);
  });

  test('selects gamma in portrait and beta in landscape', () => {
    expect(tiltAxisForAngle(0)).toEqual({ axis: 'gamma', sign: -1 });
    expect(tiltAxisForAngle(180)).toEqual({ axis: 'gamma', sign: 1 });
    expect(tiltAxisForAngle(90)).toEqual({ axis: 'beta', sign: -1 });
    expect(tiltAxisForAngle(270)).toEqual({ axis: 'beta', sign: 1 });
  });

  test('maps portrait tilt right to negative steer (right)', () => {
    const calibration = calibrateTilt({ beta: 0, gamma: 10, angle: 0 });
    // gamma increases when the right edge dips; steering right is negative.
    expect(tiltTurnDegrees({ beta: 0, gamma: 40, angle: 0 }, calibration)).toBeLessThan(0);
    expect(tiltTurnDegrees({ beta: 0, gamma: -20, angle: 0 }, calibration)).toBeGreaterThan(0);
  });

  test('maps landscape roll to steer and handles beta wraparound', () => {
    const calibration = calibrateTilt({ beta: 20, gamma: 0, angle: 90 });
    expect(tiltTurnDegrees({ beta: 50, gamma: 0, angle: 90 }, calibration)).toBeLessThan(0);
    const wrapped = calibrateTilt({ beta: 175, gamma: 0, angle: 270 });
    // Crossing the ±180 boundary should stay a small 10° delta.
    expect(tiltTurnDegrees({ beta: -175, gamma: 0, angle: 270 }, wrapped)).toBeCloseTo(10, 5);
  });

  test('invert flips the steering direction', () => {
    const calibration = calibrateTilt({ beta: 20, gamma: 0, angle: 90 });
    const sample = { beta: 45, gamma: 0, angle: 90 };
    const normal = tiltTurnDegrees(sample, calibration);
    const inverted = tiltTurnDegrees(sample, calibration, true);
    expect(inverted).toBeCloseTo(-normal, 5);
  });

  test('quantizes into seven granular levels with thresholds and hysteresis', () => {
    expect(TILT_STEER_LEVELS).toBe(7);
    expect(quantizeTilt(0)).toBe(0);
    expect(quantizeTilt(5.9)).toBe(0);
    expect(quantizeTilt(6)).toBe(1);
    expect(quantizeTilt(16)).toBe(2);
    expect(quantizeTilt(26)).toBe(3);
    expect(quantizeTilt(40)).toBe(3);
    expect(quantizeTilt(-40)).toBe(-3);

    // Holding level 3 tolerates a dip below the entry threshold.
    expect(quantizeTilt(TILT_THRESHOLDS[2] - TILT_HYSTERESIS + 0.1, 3)).toBe(3);
    expect(quantizeTilt(TILT_THRESHOLDS[2] - TILT_HYSTERESIS - 0.1, 3)).toBe(2);
    // Crossing zero resets hysteresis and needs the entry threshold again.
    expect(quantizeTilt(6, -3)).toBe(1);
    expect(quantizeTilt(-6, 3)).toBe(-1);
    expect(quantizeTilt(Number.NaN)).toBe(0);
  });

  test('maps levels to symmetric steer values in [-1, 1]', () => {
    expect(tiltLevelToSteer(0)).toBe(0);
    for (let level = 1; level <= TILT_LEVELS_PER_SIDE; level++) {
      expect(tiltLevelToSteer(level)).toBeCloseTo(level / TILT_LEVELS_PER_SIDE, 6);
      expect(tiltLevelToSteer(-level)).toBeCloseTo(-level / TILT_LEVELS_PER_SIDE, 6);
    }
    expect(tiltLevelToSteer(10)).toBe(1);
    expect(tiltLevelToSteer(-10)).toBe(-1);
  });
});
