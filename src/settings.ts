import { DEFAULT_CONFIG, type RaceConfig, sanitizeConfig } from './game/config';

const STORAGE_KEY = 'w1.preferences.v1';

export interface Preferences {
  config: RaceConfig;
  muted: boolean;
}

export function loadPreferences(): Preferences {
  const fallback: Preferences = { config: { ...DEFAULT_CONFIG }, muted: false };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return fallback;
    const record = parsed as Record<string, unknown>;
    const config = sanitizeConfig(record.config);
    delete config.seed;
    return {
      config,
      muted: record.muted === true,
    };
  } catch {
    return fallback;
  }
}

export function savePreferences(preferences: Preferences): void {
  try {
    const config = { ...preferences.config };
    delete config.seed;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ config, muted: preferences.muted }));
  } catch {
    // Private browsing or blocked storage should never break the game.
  }
}
