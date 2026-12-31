export type TiltAxis = 'beta' | 'gamma';

export interface TiltSample {
  beta: number;
  gamma: number;
  angle: number;
}

export interface TiltCalibration {
  beta: number;
  gamma: number;
  angle: number;
}

export interface TiltAxisMapping {
  axis: TiltAxis;
  sign: 1 | -1;
}

/** Turn levels per side; with centre included the wheel has seven positions. */
export const TILT_LEVELS_PER_SIDE = 3;
export const TILT_STEER_LEVELS = TILT_LEVELS_PER_SIDE * 2 + 1;
/** Degrees of tilt needed for levels 1, 2 and 3 (full lock). */
export const TILT_THRESHOLDS = [6, 16, 26] as const;
/** Hysteresis band in degrees so a held tilt does not flicker across levels. */
export const TILT_HYSTERESIS = 2.5;

export function normalizeAngle(angle: number): 0 | 90 | 180 | 270 {
  const rounded = Math.round(angle / 90) * 90;
  const normalized = ((rounded % 360) + 360) % 360;
  if (normalized === 90) return 90;
  if (normalized === 180) return 180;
  if (normalized === 270) return 270;
  return 0;
}

/**
 * Pick the steering axis and direction for the current screen orientation.
 * Positive turn degrees always mean "steer left" so it maps directly onto the
 * game's steer input (positive left, negative right).
 *
 * DeviceOrientationEvent keeps beta/gamma in hardware axes regardless of screen
 * rotation: portrait rolls around gamma, landscape rolls around beta.
 */
export function tiltAxisForAngle(angle: number): TiltAxisMapping {
  const normalized = normalizeAngle(angle);
  if (normalized === 0) return { axis: 'gamma', sign: -1 };
  if (normalized === 180) return { axis: 'gamma', sign: 1 };
  if (normalized === 90) return { axis: 'beta', sign: -1 };
  return { axis: 'beta', sign: 1 };
}

export function calibrateTilt(sample: TiltSample): TiltCalibration {
  return {
    beta: sample.beta,
    gamma: sample.gamma,
    angle: normalizeAngle(sample.angle),
  };
}

function wrapDegrees(degrees: number): number {
  const wrapped = ((((degrees + 180) % 360) + 360) % 360) - 180;
  return wrapped === -180 ? 180 : wrapped;
}

/** Signed tilt from the calibrated neutral pose. Positive means steer left. */
export function tiltTurnDegrees(
  sample: TiltSample,
  calibration: TiltCalibration,
  invert = false,
): number {
  const mapping = tiltAxisForAngle(calibration.angle);
  const raw =
    mapping.axis === 'beta' ? sample.beta - calibration.beta : sample.gamma - calibration.gamma;
  const delta = mapping.axis === 'beta' ? wrapDegrees(raw) : raw;
  return delta * mapping.sign * (invert ? -1 : 1);
}

/**
 * Quantize turn degrees into seven granular steering levels (-3..3) with
 * hysteresis around the current level. Positive levels steer left.
 */
export function quantizeTilt(turnDegrees: number, currentLevel = 0): number {
  if (!Number.isFinite(turnDegrees)) return 0;
  const clampedCurrent = Math.max(
    -TILT_LEVELS_PER_SIDE,
    Math.min(TILT_LEVELS_PER_SIDE, Math.round(currentLevel)),
  );
  const direction = turnDegrees > 0 ? 1 : turnDegrees < 0 ? -1 : 0;
  if (direction === 0) return 0;

  const sameDirection = clampedCurrent !== 0 && Math.sign(clampedCurrent) === direction;
  const currentMagnitude = sameDirection ? Math.abs(clampedCurrent) : 0;
  const magnitude = Math.abs(turnDegrees);

  let next = 0;
  for (let level = 1; level <= TILT_LEVELS_PER_SIDE; level++) {
    const enter = TILT_THRESHOLDS[level - 1] ?? Number.POSITIVE_INFINITY;
    const exit = enter - TILT_HYSTERESIS;
    const threshold = currentMagnitude >= level ? exit : enter;
    if (magnitude >= threshold) next = level;
  }
  return next * direction;
}

export function tiltLevelToSteer(level: number): number {
  const clamped = Math.max(
    -TILT_LEVELS_PER_SIDE,
    Math.min(TILT_LEVELS_PER_SIDE, Math.round(level)),
  );
  return clamped / TILT_LEVELS_PER_SIDE;
}
