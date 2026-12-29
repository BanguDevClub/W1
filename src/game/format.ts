export function formatLapTime(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return '--:--.---';
  }
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds - minutes * 60;
  const whole = Math.floor(remainder);
  const millis = Math.floor((remainder - whole) * 1000 + 1e-6);
  return `${minutes}:${String(whole).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

/** Sector times are short; show raw seconds with millisecond precision. */
export function formatSectorTime(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return '--.---';
  }
  return (Math.round((seconds + Number.EPSILON) * 1000) / 1000).toFixed(3);
}

export function formatGap(seconds: number | null | undefined, precision = 3): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '—';
  const factor = 10 ** precision;
  const rounded = Math.round((Math.max(0, seconds) + Number.EPSILON) * factor) / factor;
  return `+${rounded.toFixed(precision)}`;
}

export function formatClock(seconds: number): string {
  const safe = Math.max(0, seconds);
  const minutes = Math.floor(safe / 60);
  const remainder = safe - minutes * 60;
  const whole = Math.floor(remainder);
  const tenths = Math.floor((remainder - whole) * 10 + 1e-6);
  return `${minutes}:${String(whole).padStart(2, '0')}.${tenths}`;
}

export function formatSpeed(ms: number): string {
  return String(Math.max(0, Math.round(ms * 3.6)));
}

export function ordinal(value: number): string {
  const mod100 = value % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${value}th`;
  const mod10 = value % 10;
  if (mod10 === 1) return `${value}st`;
  if (mod10 === 2) return `${value}nd`;
  if (mod10 === 3) return `${value}rd`;
  return `${value}th`;
}
