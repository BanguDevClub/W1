import { CatmullRomCurve3, Vector3 } from 'three';
import type { TrackId } from './config';

/** Curvature above this threshold (radius under 400 m) counts as a corner. */
export const CORNER_CURVATURE_THRESHOLD = 1 / 400;

export type AtmosphereMode = 'sunny' | 'rain';

export interface AtmospherePalette {
  skyTop: number;
  skyHorizon: number;
  skyBottom: number;
  sunColor: number;
  /** Direction pointing towards the sun, in world space. */
  sunDir: readonly [number, number, number];
  sunIntensity: number;
  sunGlow: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  ambientIntensity: number;
  fogColor: number;
  fogDensity: number;
  exposure: number;
  cloudAmount: number;
  cloudColor: number;
  environmentIntensity: number;
  bloomStrength: number;
  roadRoughness: number;
  roadMetalness: number;
  rain: boolean;
}

export interface TrackTheme {
  kind: 'park' | 'strip' | 'harbor';
  ground: number;
  groundWet: number;
  runoff: number;
  runoffWet: number;
  kerbA: number;
  kerbB: number;
  barrier: number;
  barrierWet: number;
  accent: number;
  accentAlt: number;
  roadTint: number;
  roadWetTint: number;
  barrierStyle: 'banners' | 'neon' | 'guardrail';
  tunnel?: { start: { x: number; z: number }; end: { x: number; z: number } };
}

export type TrackPointTuple = readonly [x: number, z: number, y: number];

export interface TrackDef {
  id: TrackId;
  name: string;
  shortName: string;
  city: string;
  country: string;
  countryCode: string;
  tagline: string;
  description: string;
  turns: number;
  halfWidth: number;
  runoff: number;
  vmax: number;
  aiLatAccel: number;
  aiBrake: number;
  fuelPerLap: number;
  tyreWear: number;
  points: readonly TrackPointTuple[];
  palettes: Record<AtmosphereMode, AtmospherePalette>;
  theme: TrackTheme;
}

const INTERLAGOS_RAW: readonly TrackPointTuple[] = [
  [0, 530, 8],
  [75, 530, 8],
  [160, 530, 8],
  [245, 530, 8],
  [330, 526, 8],
  [415, 500, 7.2],
  [462, 448, 6.4],
  [470, 388, 5.6],
  [505, 335, 4.8],
  [552, 286, 4.0],
  [560, 220, 3.2],
  [520, 160, 2.6],
  [432, 126, 2.2],
  [320, 118, 2.4],
  [190, 113, 2.8],
  [60, 110, 3.2],
  [-70, 105, 3.6],
  [-185, 108, 4.8],
  [-275, 88, 6.2],
  [-335, 40, 7.8],
  [-352, -25, 9.2],
  [-385, -85, 10.4],
  [-440, -110, 11.2],
  [-485, -70, 11.4],
  [-485, -5, 11.0],
  [-440, 58, 10.0],
  [-372, 112, 9.0],
  [-310, 165, 8.2],
  [-288, 232, 7.4],
  [-320, 292, 6.8],
  [-262, 344, 6.2],
  [-185, 350, 5.8],
  [-125, 386, 5.6],
  [-152, 442, 5.6],
  [-222, 456, 5.8],
  [-255, 495, 6.2],
  [-225, 523, 6.8],
  [-150, 530, 7.3],
  [-75, 530, 7.7],
];

const LAS_VEGAS_RAW: readonly TrackPointTuple[] = [
  [0, -420, 6],
  [85, -420, 6],
  [170, -420, 6],
  [255, -420, 6],
  [340, -414, 6],
  [425, -396, 5.8],
  [500, -355, 5.5],
  [545, -290, 5.2],
  [558, -215, 5.0],
  [548, -140, 4.9],
  [578, -65, 4.8],
  [602, 20, 4.6],
  [612, 110, 4.4],
  [612, 195, 4.2],
  [595, 275, 4.1],
  [550, 342, 4.2],
  [482, 388, 4.4],
  [400, 408, 4.5],
  [310, 414, 4.6],
  [220, 416, 4.6],
  [130, 420, 4.5],
  [60, 443, 4.4],
  [0, 430, 4.4],
  [-55, 446, 4.5],
  [-125, 454, 4.5],
  [-215, 445, 4.6],
  [-310, 440, 4.7],
  [-410, 445, 4.8],
  [-510, 428, 5.0],
  [-600, 378, 5.2],
  [-665, 298, 5.4],
  [-692, 210, 5.5],
  [-685, 120, 5.6],
  [-668, 30, 5.6],
  [-652, -60, 5.6],
  [-645, -150, 5.6],
  [-628, -235, 5.8],
  [-580, -310, 5.9],
  [-505, -360, 6.0],
  [-415, -392, 6.0],
  [-325, -410, 6.0],
  [-235, -420, 6.0],
  [-145, -420, 6.0],
  [-65, -420, 6.0],
];

const MONACO_RAW: readonly TrackPointTuple[] = [
  [20, 443, 2.0],
  [-55, 441, 2.0],
  [-135, 435, 2.1],
  [-215, 424, 2.4],
  [-295, 408, 3.0],
  [-370, 382, 4.2],
  [-415, 330, 5.8],
  [-422, 260, 7.8],
  [-402, 180, 10.2],
  [-368, 105, 12.5],
  [-330, 35, 14.5],
  [-285, -35, 16.2],
  [-225, -85, 17.2],
  [-145, -110, 17.8],
  [-60, -105, 18.0],
  [25, -88, 17.6],
  [95, -62, 16.8],
  [125, -15, 15.8],
  [140, 40, 14.5],
  [155, 88, 13.2],
  [188, 112, 12.0],
  [228, 98, 11.2],
  [247, 60, 10.6],
  [232, 24, 10.2],
  [195, 9, 10.0],
  [152, 12, 10.0],
  [108, 32, 10.0],
  [73, 72, 10.2],
  [57, 122, 10.4],
  [62, 172, 10.2],
  [98, 216, 9.8],
  [156, 237, 9.2],
  [218, 246, 8.4],
  [272, 254, 7.4],
  [304, 282, 6.2],
  [278, 303, 5.2],
  [302, 332, 4.2],
  [310, 365, 3.4],
  [286, 398, 2.8],
  [307, 425, 2.3],
  [265, 447, 2.0],
  [200, 438, 1.9],
  [140, 432, 1.9],
  [85, 438, 1.9],
];

const INTERLAGOS_SCALE = 1.32;
const LAS_VEGAS_SCALE = 1.3;
const MONACO_SCALE = 1.2;

function scaledTrackPoints(
  points: readonly TrackPointTuple[],
  factor: number,
): readonly TrackPointTuple[] {
  return points.map(([x, z, y]) => [x * factor, z * factor, y] as const);
}

const INTERLAGOS_POINTS = scaledTrackPoints(INTERLAGOS_RAW, INTERLAGOS_SCALE);
const LAS_VEGAS_POINTS = scaledTrackPoints(LAS_VEGAS_RAW, LAS_VEGAS_SCALE);
const MONACO_POINTS = scaledTrackPoints(MONACO_RAW, MONACO_SCALE);

export const TRACK_DEFS: Record<TrackId, TrackDef> = {
  interlagos: {
    id: 'interlagos',
    name: 'Interlagos',
    shortName: 'Interlagos',
    city: 'São Paulo',
    country: 'Brazil',
    countryCode: 'BRA',
    tagline: 'Rollercoaster in the green hills',
    description:
      'A breathless anti-clockwise lap with a long uphill main straight, a downhill esses complex and a tight infield finale.',
    turns: 15,
    halfWidth: 5.6,
    runoff: 4.6,
    vmax: 92,
    aiLatAccel: 36,
    aiBrake: 35,
    fuelPerLap: 2.05,
    tyreWear: 1,
    points: INTERLAGOS_POINTS,
    palettes: {
      sunny: {
        skyTop: 0x0d5cc2,
        skyHorizon: 0x8dc9f3,
        skyBottom: 0x6f9a7f,
        sunColor: 0xfff2d2,
        sunDir: [-0.42, 0.64, 0.38],
        sunIntensity: 2.9,
        sunGlow: 0.32,
        hemiSky: 0xa4d4ff,
        hemiGround: 0x37522a,
        hemiIntensity: 1.0,
        ambientIntensity: 0.22,
        fogColor: 0xb3d8ee,
        fogDensity: 0.00042,
        exposure: 1.0,
        cloudAmount: 0.32,
        cloudColor: 0xffffff,
        environmentIntensity: 0.72,
        bloomStrength: 0,
        roadRoughness: 0.86,
        roadMetalness: 0.04,
        rain: false,
      },
      rain: {
        skyTop: 0x182838,
        skyHorizon: 0x6f8494,
        skyBottom: 0x30463c,
        sunColor: 0xaebdca,
        sunDir: [-0.2, 0.82, 0.22],
        sunIntensity: 1.15,
        sunGlow: 0.08,
        hemiSky: 0x9db4c8,
        hemiGround: 0x2b4030,
        hemiIntensity: 1.32,
        ambientIntensity: 0.38,
        fogColor: 0x667985,
        fogDensity: 0.0017,
        exposure: 1.02,
        cloudAmount: 0.95,
        cloudColor: 0x9aa9b6,
        environmentIntensity: 0.76,
        bloomStrength: 0.08,
        roadRoughness: 0.2,
        roadMetalness: 0.18,
        rain: true,
      },
    },
    theme: {
      kind: 'park',
      ground: 0x3f6d2f,
      groundWet: 0x2d4b2c,
      runoff: 0x56614a,
      runoffWet: 0x343f3a,
      kerbA: 0xe5e0d3,
      kerbB: 0xd62822,
      barrier: 0xe9e5dc,
      barrierWet: 0xb4bcc0,
      accent: 0x0f9d58,
      accentAlt: 0xffd21f,
      roadTint: 0xffffff,
      roadWetTint: 0xb8c2cc,
      barrierStyle: 'banners',
    },
  },
  'las-vegas': {
    id: 'las-vegas',
    name: 'Las Vegas',
    shortName: 'Vegas',
    city: 'Las Vegas',
    country: 'United States',
    countryCode: 'USA',
    tagline: 'Neon, desert air and flat-out speed',
    description:
      'A wide, hungry street circuit built for slipstreams and late-braking. Three huge straights surround a neon-soaked Strip.',
    turns: 17,
    halfWidth: 6.1,
    runoff: 4.2,
    vmax: 96,
    aiLatAccel: 35,
    aiBrake: 34,
    fuelPerLap: 2.45,
    tyreWear: 0.9,
    points: LAS_VEGAS_POINTS,
    palettes: {
      sunny: {
        skyTop: 0x143f92,
        skyHorizon: 0xf3a25e,
        skyBottom: 0x9a684f,
        sunColor: 0xffd29c,
        sunDir: [-0.55, 0.38, 0.55],
        sunIntensity: 2.85,
        sunGlow: 0.5,
        hemiSky: 0xffd4ad,
        hemiGround: 0x473126,
        hemiIntensity: 0.86,
        ambientIntensity: 0.24,
        fogColor: 0xe3a976,
        fogDensity: 0.00036,
        exposure: 1.0,
        cloudAmount: 0.16,
        cloudColor: 0xffd9be,
        environmentIntensity: 0.86,
        bloomStrength: 0.05,
        roadRoughness: 0.84,
        roadMetalness: 0.05,
        rain: false,
      },
      rain: {
        skyTop: 0x070b1c,
        skyHorizon: 0x38285c,
        skyBottom: 0x100b1c,
        sunColor: 0xa8b6e8,
        sunDir: [-0.3, 0.76, 0.42],
        sunIntensity: 1.35,
        sunGlow: 0.06,
        hemiSky: 0x8a8cff,
        hemiGround: 0x2a1f3a,
        hemiIntensity: 1.35,
        ambientIntensity: 0.38,
        fogColor: 0x241a38,
        fogDensity: 0.0015,
        exposure: 1.16,
        cloudAmount: 0.9,
        cloudColor: 0x312c50,
        environmentIntensity: 1.0,
        bloomStrength: 0.16,
        roadRoughness: 0.18,
        roadMetalness: 0.24,
        rain: true,
      },
    },
    theme: {
      kind: 'strip',
      ground: 0xa67c58,
      groundWet: 0x3a3048,
      runoff: 0x5b5558,
      runoffWet: 0x2a2838,
      kerbA: 0xf4f1ea,
      kerbB: 0xff2b3d,
      barrier: 0x181c2b,
      barrierWet: 0x121522,
      accent: 0x16e0ff,
      accentAlt: 0xff2f87,
      roadTint: 0xffffff,
      roadWetTint: 0xc9d4ee,
      barrierStyle: 'neon',
    },
  },
  monaco: {
    id: 'monaco',
    name: 'Monaco',
    shortName: 'Monaco',
    city: 'Monte Carlo',
    country: 'Monaco',
    countryCode: 'MCO',
    tagline: 'Every millimetre counts',
    description:
      'A claustrophobic ribbon of harbour-front tarmac, climbing past grand hotels before diving through the tunnel and back to the sea.',
    turns: 19,
    halfWidth: 4.85,
    runoff: 2.4,
    vmax: 84,
    aiLatAccel: 34,
    aiBrake: 35,
    fuelPerLap: 1.6,
    tyreWear: 1.04,
    points: MONACO_POINTS,
    palettes: {
      sunny: {
        skyTop: 0x0e6fd8,
        skyHorizon: 0x96d4f8,
        skyBottom: 0x3b83a6,
        sunColor: 0xfff6df,
        sunDir: [0.4, 0.64, -0.32],
        sunIntensity: 3.0,
        sunGlow: 0.32,
        hemiSky: 0xade0ff,
        hemiGround: 0xcfbca1,
        hemiIntensity: 1.0,
        ambientIntensity: 0.22,
        fogColor: 0xb7e0f4,
        fogDensity: 0.00038,
        exposure: 1.0,
        cloudAmount: 0.2,
        cloudColor: 0xffffff,
        environmentIntensity: 0.78,
        bloomStrength: 0.06,
        roadRoughness: 0.84,
        roadMetalness: 0.05,
        rain: false,
      },
      rain: {
        skyTop: 0x1b2a3a,
        skyHorizon: 0x73899b,
        skyBottom: 0x364a58,
        sunColor: 0xc2d0dd,
        sunDir: [0.2, 0.84, 0.2],
        sunIntensity: 1.15,
        sunGlow: 0.06,
        hemiSky: 0x9ab0c5,
        hemiGround: 0x5e5650,
        hemiIntensity: 1.32,
        ambientIntensity: 0.38,
        fogColor: 0x70838f,
        fogDensity: 0.0017,
        exposure: 1.02,
        cloudAmount: 0.95,
        cloudColor: 0x9aa9b6,
        environmentIntensity: 0.78,
        bloomStrength: 0.1,
        roadRoughness: 0.18,
        roadMetalness: 0.18,
        rain: true,
      },
    },
    theme: {
      kind: 'harbor',
      ground: 0xbeb3a2,
      groundWet: 0x7b838a,
      runoff: 0x8b8882,
      runoffWet: 0x4a525b,
      kerbA: 0xf4f0e7,
      kerbB: 0xd52028,
      barrier: 0xd8d9dc,
      barrierWet: 0x9da4ad,
      accent: 0xe23b3b,
      accentAlt: 0x30b6e8,
      roadTint: 0xffffff,
      roadWetTint: 0xaab6c4,
      barrierStyle: 'guardrail',
      tunnel: {
        start: { x: 57 * MONACO_SCALE, z: 122 * MONACO_SCALE },
        end: { x: 218 * MONACO_SCALE, z: 246 * MONACO_SCALE },
      },
    },
  },
};

export const TRACK_ORDER: readonly TrackId[] = ['interlagos', 'las-vegas', 'monaco'];

export interface TrackSample {
  x: number;
  y: number;
  z: number;
  /** Unit horizontal tangent pointing in the driving direction. */
  tx: number;
  tz: number;
  /** Vertical slope dy/ds. */
  slope: number;
  /** Unit horizontal normal pointing to the left of the driving direction. */
  nx: number;
  nz: number;
  /** Signed curvature, positive for left-hand turns (1/m). */
  curvature: number;
  /** Preferred lateral racing line in metres, positive to the left. */
  racingLat: number;
  /** Arc length from the start line to this sample. */
  dist: number;
}

export interface TrackFrame {
  x: number;
  y: number;
  z: number;
  tx: number;
  tz: number;
  slope: number;
  nx: number;
  nz: number;
  curvature: number;
  racingLat: number;
  s: number;
  index: number;
}

export interface NearestInfo {
  index: number;
  s: number;
  lat: number;
  distance: number;
}

export interface GridSlot {
  /** Unwrapped race distance at the start. Negative values sit behind the line. */
  d: number;
  lat: number;
}

export interface MapProjection {
  scale: number;
  cx: number;
  cz: number;
}

export interface TunnelRange {
  startIndex: number;
  endIndex: number;
  startS: number;
  endS: number;
}

export type TrackRuntimeCache = Map<TrackId, TrackRuntime>;

const runtimeCache: TrackRuntimeCache = new Map();

function wrap(value: number, length: number): number {
  return ((value % length) + length) % length;
}

export function shortestDelta(from: number, to: number, length: number): number {
  let delta = to - from;
  if (delta > length / 2) delta -= length;
  if (delta < -length / 2) delta += length;
  return delta;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function pointToVec(point: TrackPointTuple): Vector3 {
  return new Vector3(point[0], point[2], point[1]);
}

export class TrackRuntime {
  readonly def: TrackDef;
  readonly length: number;
  readonly count: number;
  readonly ds: number;
  readonly samples: readonly TrackSample[];
  readonly cornerMask: Uint8Array;
  readonly bounds: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    minZ: number;
    maxZ: number;
  };
  readonly mapProjection: MapProjection;
  readonly tunnel: TunnelRange | null;

  constructor(def: TrackDef) {
    this.def = def;
    const controlPoints = def.points.map(pointToVec);
    const curve = new CatmullRomCurve3(controlPoints, true, 'centripetal');
    const approxLength = curve.getLength();
    const n = clamp(Math.round(approxLength / 3.2), 720, 1600);
    const spaced = curve.getSpacedPoints(n);
    const points = spaced.slice(0, n);

    let total = 0;
    for (let i = 0; i < n; i++) {
      const a = points[i];
      const b = points[(i + 1) % n];
      if (!a || !b) continue;
      total += a.distanceTo(b);
    }
    this.length = total;
    this.count = n;
    this.ds = total / n;

    const tangentsXZ: { x: number; z: number }[] = [];
    for (let i = 0; i < n; i++) {
      const prev = points[(i - 1 + n) % n];
      const next = points[(i + 1) % n];
      if (!prev || !next) {
        tangentsXZ.push({ x: 0, z: -1 });
        continue;
      }
      const dx = next.x - prev.x;
      const dz = next.z - prev.z;
      const len = Math.hypot(dx, dz) || 1;
      tangentsXZ.push({ x: dx / len, z: dz / len });
    }

    const rawCurvature: number[] = [];
    for (let i = 0; i < n; i++) {
      const prev = tangentsXZ[(i - 1 + n) % n] ?? { x: 0, z: -1 };
      const cur = tangentsXZ[i] ?? { x: 0, z: -1 };
      const next = tangentsXZ[(i + 1) % n] ?? { x: 0, z: -1 };
      const nx = cur.z;
      const nz = -cur.x;
      const d1 = Math.atan2(cur.x * nx + cur.z * nz, prev.x * cur.x + prev.z * cur.z);
      const d2 = Math.atan2(next.x * nx + next.z * nz, cur.x * next.x + cur.z * next.z);
      rawCurvature.push((d1 + d2) / (2 * this.ds));
    }

    const smoothCurvature = smoothCircular(rawCurvature, 3);
    const lineCurvature = smoothCircular(rawCurvature, 9);
    const maxLineLat = Math.max(0.5, def.halfWidth - 2.05);

    const samples: TrackSample[] = [];
    for (let i = 0; i < n; i++) {
      const p = points[i];
      const t2 = tangentsXZ[i];
      if (!p || !t2) continue;
      const nextP = points[(i + 1) % n] ?? p;
      const prevP = points[(i - 1 + n) % n] ?? p;
      const dy = nextP.y - prevP.y;
      const horizontal = Math.hypot(nextP.x - prevP.x, nextP.z - prevP.z) || 1;
      const curvature = smoothCurvature[i] ?? 0;
      const lineCurv = lineCurvature[i] ?? 0;
      const racingLat = clamp(lineCurv * 150, -1, 1) * maxLineLat;
      samples.push({
        x: p.x,
        y: p.y,
        z: p.z,
        tx: t2.x,
        tz: t2.z,
        slope: dy / horizontal,
        nx: t2.z,
        nz: -t2.x,
        curvature,
        racingLat,
        dist: i * this.ds,
      });
    }
    this.samples = samples;
    this.cornerMask = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const curvature = samples[i]?.curvature ?? 0;
      this.cornerMask[i] = Math.abs(curvature) >= CORNER_CURVATURE_THRESHOLD ? 1 : 0;
    }

    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    let minZ = Number.POSITIVE_INFINITY;
    let maxZ = Number.NEGATIVE_INFINITY;
    for (const sample of samples) {
      minX = Math.min(minX, sample.x);
      maxX = Math.max(maxX, sample.x);
      minY = Math.min(minY, sample.y);
      maxY = Math.max(maxY, sample.y);
      minZ = Math.min(minZ, sample.z);
      maxZ = Math.max(maxZ, sample.z);
    }
    this.bounds = { minX, maxX, minY, maxY, minZ, maxZ };
    const spanX = Math.max(1, maxX - minX);
    const spanZ = Math.max(1, maxZ - minZ);
    const padding = 9;
    const scale = Math.min((100 - padding * 2) / spanX, (100 - padding * 2) / spanZ);
    this.mapProjection = {
      scale,
      cx: (minX + maxX) / 2,
      cz: (minZ + maxZ) / 2,
    };

    if (def.theme.tunnel) {
      const startIndex = this.nearestGlobal(def.theme.tunnel.start.x, def.theme.tunnel.start.z);
      const endIndex = this.nearestGlobal(def.theme.tunnel.end.x, def.theme.tunnel.end.z);
      this.tunnel = {
        startIndex,
        endIndex,
        startS: startIndex * this.ds,
        endS: endIndex * this.ds,
      };
    } else {
      this.tunnel = null;
    }
  }

  private nearestGlobal(x: number, z: number): number {
    let best = 0;
    let bestDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < this.samples.length; i++) {
      const s = this.samples[i];
      if (!s) continue;
      const dx = x - s.x;
      const dz = z - s.z;
      const d = dx * dx + dz * dz;
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return best;
  }

  wrapS(s: number): number {
    return wrap(s, this.length);
  }

  /** True when the track sample at distance s sits in a corner. */
  isCornerAt(s: number): boolean {
    const index = Math.floor(this.wrapS(s) / this.ds) % this.count;
    return this.cornerMask[index] === 1;
  }

  sampleAt(s: number): TrackFrame {
    const wrapped = wrap(s, this.length);
    const raw = wrapped / this.ds;
    const i0 = Math.floor(raw) % this.count;
    const i1 = (i0 + 1) % this.count;
    const f = raw - Math.floor(raw);
    const a = this.samples[i0];
    const b = this.samples[i1];
    if (!a) {
      return {
        x: 0,
        y: 0,
        z: 0,
        tx: 0,
        tz: -1,
        slope: 0,
        nx: -1,
        nz: 0,
        curvature: 0,
        racingLat: 0,
        s: wrapped,
        index: 0,
      };
    }
    const bb = b ?? a;
    let tx = a.tx + (bb.tx - a.tx) * f;
    let tz = a.tz + (bb.tz - a.tz) * f;
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;
    return {
      x: a.x + (bb.x - a.x) * f,
      y: a.y + (bb.y - a.y) * f,
      z: a.z + (bb.z - a.z) * f,
      tx,
      tz,
      slope: a.slope + (bb.slope - a.slope) * f,
      nx: tz,
      nz: -tx,
      curvature: a.curvature + (bb.curvature - a.curvature) * f,
      racingLat: a.racingLat + (bb.racingLat - a.racingLat) * f,
      s: wrapped,
      index: i0,
    };
  }

  worldPoint(s: number, lat: number, lift = 0): { x: number; y: number; z: number } {
    const frame = this.sampleAt(s);
    return {
      x: frame.x + frame.nx * lat,
      y: frame.y + lift,
      z: frame.z + frame.nz * lat,
    };
  }

  nearest(x: number, z: number, hintIndex: number): NearestInfo {
    const n = this.count;
    let bestIndex = 0;
    let bestDist = Number.POSITIVE_INFINITY;
    if (hintIndex >= 0 && hintIndex < n) {
      for (let offset = -18; offset <= 18; offset++) {
        const idx = (hintIndex + offset + n) % n;
        const sample = this.samples[idx];
        if (!sample) continue;
        const dx = x - sample.x;
        const dz = z - sample.z;
        const d = dx * dx + dz * dz;
        if (d < bestDist) {
          bestDist = d;
          bestIndex = idx;
        }
      }
    } else {
      bestIndex = this.nearestGlobal(x, z);
      const sample = this.samples[bestIndex];
      bestDist = sample ? (x - sample.x) ** 2 + (z - sample.z) ** 2 : 0;
    }

    const sample = this.samples[bestIndex];
    if (!sample) {
      return { index: 0, s: 0, lat: 0, distance: 0 };
    }
    // If the local search landed on a boundary, fall back to a global lookup.
    if (hintIndex >= 0 && hintIndex < n && bestDist > (this.ds * 22) ** 2) {
      bestIndex = this.nearestGlobal(x, z);
    }

    let s =
      (this.samples[bestIndex]?.dist ?? 0) +
      (x - (this.samples[bestIndex]?.x ?? 0)) * sample.tx +
      (z - (this.samples[bestIndex]?.z ?? 0)) * sample.tz;
    let frame = this.sampleAt(s);
    const along = (x - frame.x) * frame.tx + (z - frame.z) * frame.tz;
    s = wrap(s + along, this.length);
    frame = this.sampleAt(s);
    const lat = (x - frame.x) * frame.nx + (z - frame.z) * frame.nz;
    return {
      index: Math.round(s / this.ds) % n,
      s,
      lat,
      distance: Math.hypot(x - frame.x, z - frame.z),
    };
  }

  projectMap(x: number, z: number): { x: number; y: number } {
    const { scale, cx, cz } = this.mapProjection;
    return {
      x: 50 + (x - cx) * scale,
      y: 50 + (z - cz) * scale,
    };
  }

  mapPath(): string {
    const step = Math.max(1, Math.floor(this.count / 130));
    const parts: string[] = [];
    for (let i = 0; i < this.count; i += step) {
      const sample = this.samples[i];
      if (!sample) continue;
      const p = this.projectMap(sample.x, sample.z);
      parts.push(`${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`);
    }
    parts.push('Z');
    return parts.join(' ');
  }

  /** Returns the lateral limit (in metres from the centreline) before hitting the barrier. */
  wallLat(): number {
    return this.def.halfWidth + this.def.runoff;
  }

  /** True when the unwrapped distance d sits inside the tunnel segment. */
  inTunnel(d: number): boolean {
    if (!this.tunnel) return false;
    const s = wrap(d, this.length);
    return s >= this.tunnel.startS && s <= this.tunnel.endS;
  }
}

function smoothCircular(values: readonly number[], radius: number): number[] {
  const n = values.length;
  const out = new Array<number>(n).fill(0);
  let sigma = 0;
  for (let k = -radius; k <= radius; k++) sigma += Math.exp(-(k * k) / (2 * (radius / 1.8) ** 2));
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let k = -radius; k <= radius; k++) {
      const w = Math.exp(-(k * k) / (2 * (radius / 1.8) ** 2));
      sum += (values[(i + k + n) % n] ?? 0) * w;
    }
    out[i] = sum / sigma;
  }
  return out;
}

export function getTrack(id: TrackId): TrackRuntime {
  const cached = runtimeCache.get(id);
  if (cached) return cached;
  const runtime = new TrackRuntime(TRACK_DEFS[id]);
  runtimeCache.set(id, runtime);
  return runtime;
}

export function buildGridSlots(track: TrackRuntime, carCount = 20): GridSlot[] {
  const side = Math.min(2.15, Math.max(1.3, track.def.halfWidth - 2.5));
  const slots: GridSlot[] = [];
  for (let i = 0; i < carCount; i++) {
    slots.push({
      d: -9 - i * 9,
      lat: i % 2 === 0 ? -side : side,
    });
  }
  return slots;
}

export function trackLengthLabel(track: TrackRuntime): string {
  return `${(track.length / 1000).toFixed(3)} km`;
}

export function assertTrackIntegrity(track: TrackRuntime): string[] {
  const issues: string[] = [];
  for (let i = 0; i < track.count; i++) {
    const s = track.samples[i];
    if (!s) {
      issues.push(`missing sample ${i}`);
      continue;
    }
    if (![s.x, s.y, s.z, s.tx, s.tz, s.nx, s.nz, s.curvature].every(Number.isFinite)) {
      issues.push(`non-finite sample ${i}`);
    }
  }
  const minRadius = minCornerRadius(track);
  if (minRadius < 7) issues.push(`corner radius too tight: ${minRadius.toFixed(2)}m`);
  return issues;
}

export function minCornerRadius(track: TrackRuntime): number {
  let maxCurv = 0;
  for (const sample of track.samples) {
    const c = Math.abs(sample.curvature);
    if (c > maxCurv) maxCurv = c;
  }
  return maxCurv > 1e-6 ? 1 / maxCurv : Number.POSITIVE_INFINITY;
}
