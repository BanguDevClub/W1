export const REPO_URL = 'https://github.com/BanguDevClub/W1';
export const GAME_VERSION = '2.1.0';

export type TrackId = 'interlagos' | 'las-vegas' | 'monaco';
export type RaceMode = 'standard' | 'grand-prix';
export type Difficulty = 'baby' | 'easy' | 'medium' | 'hard';
export type AiLevel = 'baby' | 'easy' | 'medium' | 'hard';
export type Weather = 'sunny' | 'rain';
export type GearboxMode = 'auto' | 'manual';
export type TyreCompound = 'soft' | 'medium' | 'hard' | 'wet';
export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';
export type LapOption = 3 | 5 | 8;

export interface RaceConfig {
  mode: RaceMode;
  trackId: TrackId;
  difficulty: Difficulty;
  weather: Weather;
  gearbox: GearboxMode;
  tyre: TyreCompound;
  laps: LapOption;
  graphics: GraphicsQuality;
  seed?: number;
}

export interface GraphicsPreset {
  id: GraphicsQuality;
  label: string;
  short: string;
  description: string;
  detail: number;
  maxPixelRatio: number;
  shadows: boolean;
  shadowMapSize: number;
  bloom: boolean;
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
  rainCount: number;
  sceneryFactor: number;
  anisotropy: number;
}

export const GRAPHICS_PRESETS: Record<GraphicsQuality, GraphicsPreset> = {
  low: {
    id: 'low',
    label: 'Low',
    short: 'LOW',
    description: 'Fastest frames. Minimal trackside detail.',
    detail: 0,
    maxPixelRatio: 0.8,
    shadows: false,
    shadowMapSize: 512,
    bloom: false,
    bloomStrength: 0,
    bloomRadius: 0.2,
    bloomThreshold: 0.9,
    rainCount: 500,
    sceneryFactor: 0.42,
    anisotropy: 1,
  },
  medium: {
    id: 'medium',
    label: 'Medium',
    short: 'MED',
    description: 'Balanced visuals with real-time shadows.',
    detail: 1,
    maxPixelRatio: 1,
    shadows: true,
    shadowMapSize: 1024,
    bloom: false,
    bloomStrength: 0,
    bloomRadius: 0.25,
    bloomThreshold: 0.86,
    rainCount: 1000,
    sceneryFactor: 0.72,
    anisotropy: 4,
  },
  high: {
    id: 'high',
    label: 'High',
    short: 'HIGH',
    description: 'Rich scenery, crisp shadows and bloom.',
    detail: 2,
    maxPixelRatio: 1.5,
    shadows: true,
    shadowMapSize: 2048,
    bloom: true,
    bloomStrength: 0.24,
    bloomRadius: 0.4,
    bloomThreshold: 0.86,
    rainCount: 1800,
    sceneryFactor: 1,
    anisotropy: 8,
  },
  ultra: {
    id: 'ultra',
    label: 'Ultra',
    short: 'ULTRA',
    description: 'Maximum density, effects and resolution.',
    detail: 3,
    maxPixelRatio: 2,
    shadows: true,
    shadowMapSize: 2048,
    bloom: true,
    bloomStrength: 0.33,
    bloomRadius: 0.5,
    bloomThreshold: 0.84,
    rainCount: 2900,
    sceneryFactor: 1.38,
    anisotropy: 16,
  },
};

export interface AiLevelPreset {
  id: AiLevel;
  label: string;
  pace: readonly [number, number];
  corner: readonly [number, number];
  reaction: readonly [number, number];
  brakeFactor: number;
  mistakeChancePerSecond: number;
  mistakeDuration: readonly [number, number];
  mistakeSeverity: number;
  rubberBand: number;
  avoidanceSkill: number;
}

export const AI_LEVELS: Record<AiLevel, AiLevelPreset> = {
  baby: {
    id: 'baby',
    label: 'Baby',
    pace: [0.66, 0.74] as const,
    corner: [0.55, 0.64] as const,
    reaction: [1.15, 1.9] as const,
    brakeFactor: 0.68,
    mistakeChancePerSecond: 0.08,
    mistakeDuration: [0.65, 1.35] as const,
    mistakeSeverity: 0.22,
    rubberBand: 0.03,
    avoidanceSkill: 0.45,
  },
  easy: {
    id: 'easy',
    label: 'Rookie',
    pace: [0.8, 0.86] as const,
    corner: [0.72, 0.8] as const,
    reaction: [0.65, 1.05] as const,
    brakeFactor: 0.84,
    mistakeChancePerSecond: 0.036,
    mistakeDuration: [0.55, 1.15] as const,
    mistakeSeverity: 0.17,
    rubberBand: 0.04,
    avoidanceSkill: 0.55,
  },
  medium: {
    id: 'medium',
    label: 'Pro',
    pace: [0.89, 0.95] as const,
    corner: [0.88, 0.945] as const,
    reaction: [0.28, 0.52] as const,
    brakeFactor: 0.93,
    mistakeChancePerSecond: 0.014,
    mistakeDuration: [0.4, 0.8] as const,
    mistakeSeverity: 0.1,
    rubberBand: 0.022,
    avoidanceSkill: 0.8,
  },
  hard: {
    id: 'hard',
    label: 'Legend',
    pace: [0.96, 0.998] as const,
    corner: [0.965, 1.0] as const,
    reaction: [0.12, 0.24] as const,
    brakeFactor: 1.0,
    mistakeChancePerSecond: 0.0045,
    mistakeDuration: [0.3, 0.55] as const,
    mistakeSeverity: 0.07,
    rubberBand: 0.01,
    avoidanceSkill: 1,
  },
};

export interface DifficultyPreset {
  id: Difficulty;
  label: string;
  sublabel: string;
  description: string;
  /** Number of rivals forced to the highest AI level before the rest are rolled. */
  guaranteedTopCars: number;
  /** Relative RNG weights used to assign an AI level to each remaining rival. */
  aiLevelWeights: Readonly<Record<AiLevel, number>>;
}

export const DIFFICULTIES: Record<Difficulty, DifficultyPreset> = {
  baby: {
    id: 'baby',
    label: 'Baby',
    sublabel: 'Very Easy',
    description: 'A gentle field of mostly Baby rivals with a few Rookies. Cruise to the win.',
    guaranteedTopCars: 0,
    aiLevelWeights: { baby: 0.8, easy: 0.2, medium: 0, hard: 0 },
  },
  easy: {
    id: 'easy',
    label: 'Rookie',
    sublabel: 'Easy',
    description: 'Mostly Rookie rivals, with a chance of Baby or Pro entries.',
    guaranteedTopCars: 0,
    aiLevelWeights: { baby: 0.35, easy: 0.5, medium: 0.15, hard: 0 },
  },
  medium: {
    id: 'medium',
    label: 'Pro',
    sublabel: 'Medium',
    description: 'Mostly Pro rivals, mixing in Rookies, Babies and the odd Legend.',
    guaranteedTopCars: 0,
    aiLevelWeights: { baby: 0.05, easy: 0.3, medium: 0.5, hard: 0.15 },
  },
  hard: {
    id: 'hard',
    label: 'Legend',
    sublabel: 'Hard',
    description: 'Two Legend rivals guaranteed. The rest are random, mostly Pro with easier cars.',
    guaranteedTopCars: 2,
    aiLevelWeights: { baby: 0.05, easy: 0.25, medium: 0.7, hard: 0 },
  },
};

export interface TyreSpec {
  id: TyreCompound;
  label: string;
  short: string;
  color: string;
  dryGrip: number;
  wetGrip: number;
  wearMultiplier: number;
  description: string;
}

export const TYRES: Record<TyreCompound, TyreSpec> = {
  soft: {
    id: 'soft',
    label: 'Soft',
    short: 'S',
    color: '#ff4038',
    dryGrip: 1.065,
    wetGrip: 0.58,
    wearMultiplier: 1.3,
    description: 'Maximum grip, shortest life.',
  },
  medium: {
    id: 'medium',
    label: 'Medium',
    short: 'M',
    color: '#ffd43b',
    dryGrip: 1,
    wetGrip: 0.57,
    wearMultiplier: 1,
    description: 'The balanced race compound.',
  },
  hard: {
    id: 'hard',
    label: 'Hard',
    short: 'H',
    color: '#f4f1ea',
    dryGrip: 0.945,
    wetGrip: 0.56,
    wearMultiplier: 0.75,
    description: 'Slightly slower, longest stint.',
  },
  wet: {
    id: 'wet',
    label: 'Full Wet',
    short: 'W',
    color: '#3b93ff',
    dryGrip: 0.86,
    wetGrip: 1,
    wearMultiplier: 0.68,
    description: 'Mandatory in the rain. Clears standing water.',
  },
};

export const MODE_ORDER: readonly RaceMode[] = ['standard', 'grand-prix'];
export const DIFFICULTY_ORDER: readonly Difficulty[] = ['baby', 'easy', 'medium', 'hard'];
export const AI_LEVEL_ORDER: readonly AiLevel[] = ['baby', 'easy', 'medium', 'hard'];
export const WEATHER_ORDER: readonly Weather[] = ['sunny', 'rain'];
export const GEARBOX_ORDER: readonly GearboxMode[] = ['auto', 'manual'];
export const DRY_TYRE_ORDER: readonly TyreCompound[] = ['soft', 'medium', 'hard'];
export const GRAPHICS_ORDER: readonly GraphicsQuality[] = ['low', 'medium', 'high', 'ultra'];
export const LAP_OPTIONS: readonly { laps: LapOption; label: string; hint: string }[] = [
  { laps: 3, label: 'Sprint', hint: '3 laps' },
  { laps: 5, label: 'Feature', hint: '5 laps' },
  { laps: 8, label: 'Long run', hint: '8 laps' },
];

export const WEATHER_LABELS: Record<Weather, string> = {
  sunny: 'Sunny',
  rain: 'Rain',
};

export const WEATHER_GRIP: Record<Weather, number> = {
  sunny: 1,
  rain: 0.68,
};

export function resolveTyre(weather: Weather, selected: TyreCompound): TyreCompound {
  if (weather === 'rain') return 'wet';
  return selected === 'wet' ? 'medium' : selected;
}

export interface DriverSpec {
  id: string;
  name: string;
  code: string;
  team: string;
  number: number;
  primary: string;
  secondary: string;
  accent: string;
  isPlayer?: boolean;
}

export const DRIVERS: readonly DriverSpec[] = [
  {
    id: 'player',
    name: 'You',
    code: 'YOU',
    team: 'W1 Works',
    number: 1,
    primary: '#e10600',
    secondary: '#f6f1e7',
    accent: '#ffd23f',
    isPlayer: true,
  },
  {
    id: 'voss',
    name: 'Mika Voss',
    code: 'VOS',
    team: 'Vanta GP',
    number: 7,
    primary: '#ff7417',
    secondary: '#14171f',
    accent: '#1ec8ff',
  },
  {
    id: 'marchetti',
    name: 'Luca Marchetti',
    code: 'MAR',
    team: 'Solace Corse',
    number: 16,
    primary: '#1c4dff',
    secondary: '#f5f7ff',
    accent: '#ff2e88',
  },
  {
    id: 'tanaka',
    name: 'Kei Tanaka',
    code: 'TAN',
    team: 'Kestrel F1',
    number: 22,
    primary: '#11bfa8',
    secondary: '#0b1a1c',
    accent: '#f3f6f4',
  },
  {
    id: 'duval',
    name: 'Anaïs Duval',
    code: 'DUV',
    team: 'Azzurro Corse',
    number: 31,
    primary: '#ffd21f',
    secondary: '#12141b',
    accent: '#2e67ff',
  },
  {
    id: 'silva',
    name: 'Rafael Silva',
    code: 'SIL',
    team: 'Verde Dynamics',
    number: 63,
    primary: '#0d8e4d',
    secondary: '#f5d400',
    accent: '#ffffff',
  },
  {
    id: 'novak',
    name: 'Petr Novak',
    code: 'NOV',
    team: 'Vanta GP',
    number: 11,
    primary: '#ff9a3d',
    secondary: '#14171f',
    accent: '#1ec8ff',
  },
  {
    id: 'laurent',
    name: 'Élodie Laurent',
    code: 'LAU',
    team: 'Solace Corse',
    number: 27,
    primary: '#4d78ff',
    secondary: '#f5f7ff',
    accent: '#ff2e88',
  },
  {
    id: 'sato',
    name: 'Ren Sato',
    code: 'SAT',
    team: 'Kestrel F1',
    number: 38,
    primary: '#22d3c4',
    secondary: '#0b1a1c',
    accent: '#f3f6f4',
  },
  {
    id: 'moreau',
    name: 'Théo Moreau',
    code: 'MOR',
    team: 'Azzurro Corse',
    number: 10,
    primary: '#ffe066',
    secondary: '#12141b',
    accent: '#2e67ff',
  },
  {
    id: 'coste',
    name: 'Beatriz Coste',
    code: 'COS',
    team: 'Verde Dynamics',
    number: 14,
    primary: '#27b36b',
    secondary: '#f5d400',
    accent: '#ffffff',
  },
  {
    id: 'lindqvist',
    name: 'Astrid Lindqvist',
    code: 'LIN',
    team: 'Nordic Apex',
    number: 5,
    primary: '#00a8e8',
    secondary: '#f0f4f8',
    accent: '#ffcc00',
  },
  {
    id: 'okafor',
    name: 'Chidi Okafor',
    code: 'OKA',
    team: 'Nordic Apex',
    number: 24,
    primary: '#4fc3ff',
    secondary: '#f0f4f8',
    accent: '#ffcc00',
  },
  {
    id: 'kowalski',
    name: 'Marek Kowalski',
    code: 'KOW',
    team: 'Meridian Racing',
    number: 9,
    primary: '#7a5cff',
    secondary: '#eef0ff',
    accent: '#ffb800',
  },
  {
    id: 'fernandez',
    name: 'Diego Fernández',
    code: 'FER',
    team: 'Meridian Racing',
    number: 18,
    primary: '#9b7dff',
    secondary: '#eef0ff',
    accent: '#ffb800',
  },
  {
    id: 'almeida',
    name: 'Tiago Almeida',
    code: 'ALM',
    team: 'Lusitania Motorsport',
    number: 21,
    primary: '#e91e63',
    secondary: '#fff0f5',
    accent: '#ffd54f',
  },
  {
    id: 'rousseau',
    name: 'Camille Rousseau',
    code: 'ROU',
    team: 'Lusitania Motorsport',
    number: 28,
    primary: '#ff5c8a',
    secondary: '#fff0f5',
    accent: '#ffd54f',
  },
  {
    id: 'bergstrom',
    name: 'Nils Bergström',
    code: 'BER',
    team: 'Aurora Grand Prix',
    number: 6,
    primary: '#00b894',
    secondary: '#062a24',
    accent: '#fdcb6e',
  },
  {
    id: 'chen',
    name: 'Wei Chen',
    code: 'CHE',
    team: 'Aurora Grand Prix',
    number: 77,
    primary: '#2ecc71',
    secondary: '#062a24',
    accent: '#fdcb6e',
  },
  {
    id: 'bauer',
    name: 'Felix Bauer',
    code: 'BAU',
    team: 'Titan Motorsport',
    number: 33,
    primary: '#ff5252',
    secondary: '#1a1a1a',
    accent: '#ffd740',
  },
];

export const PLAYER_DRIVER = DRIVERS[0] as DriverSpec;
export const AI_DRIVERS = DRIVERS.slice(1);
export const FIELD_SIZE = DRIVERS.length;

export const DEFAULT_CONFIG: RaceConfig = {
  mode: 'standard',
  trackId: 'interlagos',
  difficulty: 'medium',
  weather: 'sunny',
  gearbox: 'auto',
  tyre: 'medium',
  laps: 3,
  graphics: 'high',
};

const TRACK_IDS: readonly string[] = ['interlagos', 'las-vegas', 'monaco'];

export function sanitizeConfig(value: unknown): RaceConfig {
  const raw = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const config: RaceConfig = { ...DEFAULT_CONFIG };

  if (raw.mode === 'standard' || raw.mode === 'grand-prix') config.mode = raw.mode;
  if (typeof raw.trackId === 'string' && TRACK_IDS.includes(raw.trackId)) {
    config.trackId = raw.trackId as TrackId;
  }
  if (typeof raw.difficulty === 'string' && raw.difficulty in DIFFICULTIES) {
    config.difficulty = raw.difficulty as Difficulty;
  }
  if (raw.weather === 'sunny' || raw.weather === 'rain') config.weather = raw.weather;
  if (raw.gearbox === 'auto' || raw.gearbox === 'manual') config.gearbox = raw.gearbox;
  if (raw.tyre === 'soft' || raw.tyre === 'medium' || raw.tyre === 'hard' || raw.tyre === 'wet') {
    config.tyre = raw.tyre;
  }
  if (raw.laps === 3 || raw.laps === 5 || raw.laps === 8) config.laps = raw.laps;
  if (typeof raw.graphics === 'string' && raw.graphics in GRAPHICS_PRESETS) {
    config.graphics = raw.graphics as GraphicsQuality;
  }
  if (typeof raw.seed === 'number' && Number.isFinite(raw.seed)) config.seed = raw.seed;
  return config;
}
