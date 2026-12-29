import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  CapsuleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import type { BufferGeometry, Material } from 'three';
import type { GraphicsPreset } from './config';
import { disposeGroup, yawForTangent } from './trackScene';
import type { AtmospherePalette, TrackFrame, TrackRuntime, TrackTheme } from './tracks';
import { barrierTexture, crowdTexture, facadeTextures, flagTexture, signTexture } from './textures';

export type SceneryRng = () => number;

export interface OccupiedZone {
  x: number;
  z: number;
  r: number;
  /** Optional oriented footprint (aligned with the local track space). */
  yaw?: number;
  halfAlong?: number;
  halfAcross?: number;
}

export interface FlagWave {
  mesh: Mesh;
  base: Float32Array;
  phase: number;
}

export interface Spinner {
  object: Group;
  axis: 'x' | 'y' | 'z';
  speed: number;
  phase: number;
}

export interface Bobber {
  object: Group;
  baseY: number;
  phase: number;
  amp: number;
  rollAmp: number;
}

export interface SceneryContext {
  track: TrackRuntime;
  palette: AtmospherePalette;
  theme: TrackTheme;
  preset: GraphicsPreset;
  wet: boolean;
  anisotropy: number;
  group: Group;
  rng: SceneryRng;
  wallLat: number;
  halfWidth: number;
  drop: number;
  baseY: number;
  coarse: readonly { x: number; z: number }[];
  occupied: OccupiedZone[];
  flags: FlagWave[];
  spinners: Spinner[];
  bobbers: Bobber[];
  plinthMaterial: MeshStandardMaterial;
  addOccupied: (
    x: number,
    z: number,
    r: number,
    obb?: { yaw: number; halfAlong: number; halfAcross: number },
  ) => void;
  isFree: (x: number, z: number, r: number) => boolean;
  isAreaFree: (x: number, z: number, yaw: number, halfAlong: number, halfAcross: number) => boolean;
  trackDistSq: (x: number, z: number) => number;
}

export function createSeededRng(seed: number): SceneryRng {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function skirtDropFor(theme: TrackTheme): number {
  return theme.kind === 'harbor' ? 2.6 : 2.0;
}

export function groundBaseY(track: TrackRuntime, theme: TrackTheme): number {
  return track.bounds.minY - skirtDropFor(theme) - 0.25;
}

interface Footprint {
  x: number;
  z: number;
  yaw: number;
  halfAlong: number;
  halfAcross: number;
}

function rectsOverlap(a: Footprint, b: Footprint): boolean {
  const axes: readonly [number, number][] = [
    [Math.cos(a.yaw), -Math.sin(a.yaw)],
    [Math.sin(a.yaw), Math.cos(a.yaw)],
    [Math.cos(b.yaw), -Math.sin(b.yaw)],
    [Math.sin(b.yaw), Math.cos(b.yaw)],
  ];
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const aX: [number, number] = [Math.cos(a.yaw), -Math.sin(a.yaw)];
  const aZ: [number, number] = [Math.sin(a.yaw), Math.cos(a.yaw)];
  const bX: [number, number] = [Math.cos(b.yaw), -Math.sin(b.yaw)];
  const bZ: [number, number] = [Math.sin(b.yaw), Math.cos(b.yaw)];
  for (const [ax, az] of axes) {
    const distance = Math.abs(dx * ax + dz * az);
    const radiusA =
      a.halfAcross * Math.abs(ax * aX[0] + az * aX[1]) +
      a.halfAlong * Math.abs(ax * aZ[0] + az * aZ[1]);
    const radiusB =
      b.halfAcross * Math.abs(ax * bX[0] + az * bX[1]) +
      b.halfAlong * Math.abs(ax * bZ[0] + az * bZ[1]);
    if (distance > radiusA + radiusB) return false;
  }
  return true;
}

function circleTouchesRect(x: number, z: number, radius: number, rect: Footprint): boolean {
  const dx = x - rect.x;
  const dz = z - rect.z;
  const cos = Math.cos(rect.yaw);
  const sin = Math.sin(rect.yaw);
  const localX = dx * cos - dz * sin;
  const localZ = dx * sin + dz * cos;
  const closestX = Math.max(-rect.halfAcross, Math.min(rect.halfAcross, localX));
  const closestZ = Math.max(-rect.halfAlong, Math.min(rect.halfAlong, localZ));
  const ex = localX - closestX;
  const ez = localZ - closestZ;
  return ex * ex + ez * ez < radius * radius;
}

export function createSceneryContext(
  track: TrackRuntime,
  palette: AtmospherePalette,
  preset: GraphicsPreset,
  seed: number,
): SceneryContext {
  const theme = track.def.theme;
  const drop = skirtDropFor(theme);
  const baseY = track.bounds.minY - drop - 0.25;
  const coarse = track.samples.filter((_, index) => index % 2 === 0);
  const group = new Group();
  group.name = 'scenery';
  const occupied: OccupiedZone[] = [];
  const rng = createSeededRng(seed);

  const trackDistSq = (x: number, z: number): number => {
    let best = Number.POSITIVE_INFINITY;
    for (const sample of coarse) {
      const dx = x - sample.x;
      const dz = z - sample.z;
      const d = dx * dx + dz * dz;
      if (d < best) best = d;
    }
    return best;
  };

  const ctx: SceneryContext = {
    track,
    palette,
    theme,
    preset,
    wet: palette.rain,
    anisotropy: Math.max(1, preset.anisotropy),
    group,
    rng,
    wallLat: track.wallLat(),
    halfWidth: track.def.halfWidth,
    drop,
    baseY,
    coarse,
    occupied,
    flags: [],
    spinners: [],
    bobbers: [],
    plinthMaterial: new MeshStandardMaterial({
      color: palette.rain
        ? new Color(theme.groundWet).multiplyScalar(0.62)
        : new Color(theme.ground).multiplyScalar(0.62),
      roughness: 0.9,
      metalness: 0.02,
    }),
    addOccupied: (x, z, r, obb) => {
      occupied.push({ x, z, r, ...(obb ?? {}) });
    },
    isFree: (x, z, r) => {
      for (const zone of occupied) {
        const dx = x - zone.x;
        const dz = z - zone.z;
        const min = r + zone.r;
        if (dx * dx + dz * dz < min * min) return false;
      }
      return true;
    },
    isAreaFree: (x, z, yaw, halfAlong, halfAcross) => {
      const candidate: Footprint = { x, z, yaw, halfAlong, halfAcross };
      for (const zone of occupied) {
        if (
          zone.yaw !== undefined &&
          zone.halfAlong !== undefined &&
          zone.halfAcross !== undefined
        ) {
          if (
            rectsOverlap(candidate, {
              x: zone.x,
              z: zone.z,
              yaw: zone.yaw,
              halfAlong: zone.halfAlong,
              halfAcross: zone.halfAcross,
            })
          ) {
            return false;
          }
        } else if (circleTouchesRect(zone.x, zone.z, zone.r, candidate)) {
          return false;
        }
      }
      return true;
    },
    trackDistSq,
  };
  return ctx;
}

export function updateScenery(ctx: SceneryContext, time: number): void {
  for (const flag of ctx.flags) {
    const attr = flag.mesh.geometry.getAttribute('position');
    if (attr instanceof BufferAttribute) {
      const array = attr.array as Float32Array;
      for (let i = 0; i < array.length; i += 3) {
        const bx = flag.base[i] ?? 0;
        const by = flag.base[i + 1] ?? 0;
        const f = bx / 2.4;
        array[i + 1] = by + Math.sin(bx * 2.1 - time * 4.3 + flag.phase) * 0.055 * f;
        array[i + 2] =
          Math.sin(bx * 2.8 - time * 5.4 + flag.phase) * 0.19 * f +
          Math.sin(by * 2.4 + time * 3.2 + flag.phase) * 0.045 * f;
      }
      attr.needsUpdate = true;
    }
  }
  for (const spinner of ctx.spinners) {
    spinner.object.rotation[spinner.axis] = spinner.phase + time * spinner.speed;
  }
  for (const bobber of ctx.bobbers) {
    bobber.object.position.y = bobber.baseY + Math.sin(time * 0.78 + bobber.phase) * bobber.amp;
    bobber.object.rotation.z = Math.sin(time * 0.64 + bobber.phase * 1.3) * bobber.rollAmp;
  }
}

function shadowed(mesh: Mesh, ctx: SceneryContext, receive = false): Mesh {
  mesh.castShadow = ctx.preset.shadows;
  mesh.receiveShadow = receive && ctx.preset.shadows;
  return mesh;
}

function box(
  ctx: SceneryContext,
  parent: Group,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  material: Material,
  cast = true,
  receive = false,
): Mesh {
  const mesh = new Mesh(new BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = cast && ctx.preset.shadows;
  mesh.receiveShadow = receive && ctx.preset.shadows;
  parent.add(mesh);
  return mesh;
}

function hdrBasicMaterial(color: number | Color, multiplier: number): MeshBasicMaterial {
  const base = color instanceof Color ? color.clone() : new Color(color);
  return new MeshBasicMaterial({
    color: base.multiplyScalar(multiplier),
    toneMapped: false,
  });
}

export function isFootprintClear(
  ctx: SceneryContext,
  frame: TrackFrame,
  side: 1 | -1,
  frontOffset: number,
  depth: number,
  width: number,
  extra = 0.8,
): boolean {
  const yaw = yawForTangent(frame.tx, frame.tz);
  const centerDist = frontOffset + depth / 2;
  const cx = frame.x + frame.nx * side * centerDist;
  const cz = frame.z + frame.nz * side * centerDist;
  const rightX = Math.cos(yaw);
  const rightZ = -Math.sin(yaw);
  const forwardX = Math.sin(yaw);
  const forwardZ = Math.cos(yaw);
  const minAllowed = ctx.wallLat + 1.8;
  const halfDepth = depth / 2 + extra;
  const halfWidth = width / 2 + extra;
  for (const dx of [-halfDepth, 0, halfDepth]) {
    for (const dz of [-halfWidth, 0, halfWidth]) {
      const x = cx + rightX * dx + forwardX * dz;
      const z = cz + rightZ * dx + forwardZ * dz;
      if (ctx.trackDistSq(x, z) < minAllowed * minAllowed) return false;
    }
  }
  return true;
}

export function groundYAt(ctx: SceneryContext, frame: TrackFrame, lat: number): number {
  const distance = Math.abs(lat);
  const t = Math.min(1, Math.max(0, (distance - ctx.wallLat - 0.25) / 34));
  return frame.y - ctx.drop * t - 0.12;
}

// ---------------------------------------------------------------------------
// Grandstands
// ---------------------------------------------------------------------------

export interface StandSpec {
  s: number;
  side: 1 | -1;
  length: number;
  depth: number;
  tiers: number;
  label: string;
  seed: number;
}

export interface StandStyle {
  crowdColors: readonly [number, number, number, number];
  roofColor: number;
  fasciaColor: number;
  concreteColor: number;
  labelBg: string;
  labelFg: string;
  labelGlow: string;
  darkSteel: number;
  baseBanner?: {
    style: 'banners' | 'neon' | 'guardrail';
    accent: number;
    accentAlt: number;
  };
}

export function addStand(ctx: SceneryContext, spec: StandSpec, style: StandStyle): Group | null {
  const frame = ctx.track.sampleAt(spec.s);
  const frontOffset = ctx.wallLat + 3.15;
  if (!isFootprintClear(ctx, frame, spec.side, frontOffset, spec.depth, spec.length, 0.8)) {
    return null;
  }
  const yaw = yawForTangent(frame.tx, frame.tz);
  const centerDist = frontOffset + spec.depth / 2;
  const centerX = frame.x + frame.nx * spec.side * centerDist;
  const centerZ = frame.z + frame.nz * spec.side * centerDist;
  const radius = Math.max(spec.length * 0.52, spec.depth * 0.95) + 1.5;
  const halfAlong = spec.length * 0.5 + 1.2;
  const halfAcross = spec.depth * 0.5 + 1.2;
  if (!ctx.isAreaFree(centerX, centerZ, yaw, halfAlong, halfAcross)) return null;
  ctx.addOccupied(centerX, centerZ, radius, { yaw, halfAlong, halfAcross });

  const root = new Group();
  root.name = `stand-${spec.label}`;
  root.position.set(centerX, frame.y - 0.42, centerZ);
  root.rotation.y = yaw;

  const concrete = new MeshStandardMaterial({
    color: style.concreteColor,
    roughness: 0.88,
    metalness: 0.03,
  });
  const concreteDark = new MeshStandardMaterial({
    color: new Color(style.concreteColor).multiplyScalar(0.74),
    roughness: 0.9,
    metalness: 0.02,
  });
  const roofMat = new MeshStandardMaterial({
    color: style.roofColor,
    roughness: 0.52,
    metalness: 0.38,
    envMapIntensity: 0.65,
  });
  const fasciaMat = new MeshStandardMaterial({
    color: style.fasciaColor,
    roughness: 0.42,
    metalness: 0.28,
    envMapIntensity: 0.7,
    emissive: new Color(style.fasciaColor),
    emissiveIntensity: ctx.theme.kind === 'strip' ? (ctx.wet ? 0.65 : 0.2) : 0.03,
  });
  const steel = new MeshStandardMaterial({
    color: style.darkSteel,
    roughness: 0.44,
    metalness: 0.68,
    envMapIntensity: 0.7,
  });

  const side = spec.side;
  const length = spec.length;
  const depth = spec.depth;
  const tiers = Math.max(3, Math.min(spec.tiers, ctx.preset.detail === 0 ? 4 : 6));
  const baseHeight = 2.0;
  const rise = 0.62;
  const tierDepth = depth / tiers;

  box(ctx, root, depth, baseHeight, length, 0, baseHeight * 0.5, 0, concrete, true, true);

  // Advertising hoarding along the track-facing base wall.
  if (style.baseBanner && ctx.preset.detail >= 1) {
    const bannerMap = barrierTexture(
      style.baseBanner.style,
      style.baseBanner.accent,
      style.baseBanner.accentAlt,
    );
    bannerMap.anisotropy = ctx.anisotropy;
    const bannerW = length * 0.94;
    const bannerH = 1.42;
    const bannerGeo = new PlaneGeometry(bannerW, bannerH);
    const buv = bannerGeo.getAttribute('uv');
    if (buv) {
      for (let i = 0; i < buv.count; i++) {
        buv.setX(i, (buv.getX(i) as number) * (bannerW / 18));
      }
    }
    const banner = new Mesh(
      bannerGeo,
      new MeshBasicMaterial({
        map: bannerMap,
        toneMapped: true,
        color: new Color().setRGB(0.94, 0.94, 0.94),
      }),
    );
    banner.position.set(side * (depth * 0.5 + 0.045), 1.08, 0);
    banner.rotation.y = side * (Math.PI / 2);
    root.add(banner);
  }

  const crowdMap = crowdTexture(spec.seed, style.crowdColors);
  crowdMap.anisotropy = ctx.anisotropy;
  const crowdMat = new MeshStandardMaterial({
    map: crowdMap,
    roughness: 0.86,
    metalness: 0,
    envMapIntensity: 0.12,
  });

  const plateWidth = tierDepth * 0.93;
  const plateLength = length * 0.92;
  const plateGeo = new PlaneGeometry(plateWidth, plateLength);
  const uv = plateGeo.getAttribute('uv');
  if (uv) {
    for (let i = 0; i < uv.count; i++) {
      uv.setY(i, (uv.getY(i) as number) * (plateLength / 10));
      uv.setX(i, (uv.getX(i) as number) * 1.4);
    }
  }

  const tierBoxGeo = new BoxGeometry(tierDepth * 1.015, 1, length * 0.965);
  const riserGeo = new PlaneGeometry(length * 0.93, rise * 1.22);
  const riserUv = riserGeo.getAttribute('uv');
  if (riserUv) {
    for (let i = 0; i < riserUv.count; i++) {
      riserUv.setX(i, (riserUv.getX(i) as number) * (length / 22));
      riserUv.setY(i, (riserUv.getY(i) as number) * 0.34);
    }
  }
  for (let k = 0; k < tiers; k++) {
    const topY = baseHeight + rise * (k + 1);
    const tierX = side * (depth * 0.5 - tierDepth * (k + 0.5));
    const slab = new Mesh(tierBoxGeo, concrete);
    slab.position.set(tierX, topY * 0.5, 0);
    slab.scale.y = topY;
    slab.castShadow = ctx.preset.shadows;
    slab.receiveShadow = ctx.preset.shadows;
    root.add(slab);

    const plate = new Mesh(plateGeo, crowdMat);
    plate.rotation.x = -Math.PI / 2;
    plate.position.set(tierX, topY + 0.025, 0);
    plate.receiveShadow = ctx.preset.shadows;
    root.add(plate);

    const riserX = side * (depth * 0.5 - tierDepth * k);
    const riser = new Mesh(riserGeo, crowdMat);
    riser.rotation.y = side * (Math.PI / 2);
    riser.position.set(riserX + side * 0.035, baseHeight + rise * k + rise * 0.56, 0);
    riser.receiveShadow = ctx.preset.shadows;
    root.add(riser);
  }

  const backTop = baseHeight + rise * tiers;
  const roofY = backTop + 3.6;
  const roofWidth = depth + 3.4;
  const roofLength = length + 2.2;
  const roofCenterX = side * 0.35;
  const roof = box(ctx, root, roofWidth, 0.22, roofLength, roofCenterX, roofY, 0, roofMat);
  roof.rotation.z = side * 0.025;
  box(
    ctx,
    root,
    roofWidth + 0.06,
    1.18,
    roofLength + 0.06,
    roofCenterX,
    roofY - 0.55,
    0,
    fasciaMat,
  );

  // Front and rear support columns.
  const frontColumnX = side * (depth * 0.5 + 1.05);
  const rearColumnX = -side * (depth * 0.5 + 0.5);
  for (const along of [-1, 1]) {
    const z = along * (length * 0.5 - 0.55);
    box(ctx, root, 0.28, roofY, 0.28, frontColumnX, roofY * 0.5, z, steel);
    box(ctx, root, 0.24, roofY, 0.24, rearColumnX, roofY * 0.5, z, steel);
  }
  // Rear wall closes the back of the stand.
  box(
    ctx,
    root,
    0.32,
    roofY - 0.2,
    length * 0.96,
    -side * (depth * 0.5 + 0.16),
    (roofY - 0.2) * 0.5,
    0,
    concreteDark,
  );
  for (const along of [-1, 1]) {
    box(
      ctx,
      root,
      depth + 0.3,
      baseHeight + 0.55,
      0.36,
      0,
      (baseHeight + 0.55) * 0.5,
      along * (length * 0.5 + 0.18),
      concreteDark,
      true,
      true,
    );
  }

  // Track-facing banner on the roof fascia.
  const faceX = roofCenterX + side * (roofWidth * 0.5 + 0.035);
  const signHeight = 0.92;
  const signWidth = Math.min(Math.max(signHeight * 6.6, 2), length * 0.55);
  const signCanvas = signTexture(spec.label, style.labelBg, style.labelFg, style.labelGlow, {
    width: 1024,
    height: 160,
  });
  signCanvas.anisotropy = ctx.anisotropy;
  box(
    ctx,
    root,
    0.12,
    signHeight + 0.3,
    signWidth + 0.3,
    faceX - side * 0.06,
    roofY - 0.55,
    0,
    steel,
    false,
  );
  const sign = new Mesh(
    new PlaneGeometry(signWidth, signHeight),
    new MeshBasicMaterial({
      map: signCanvas,
      toneMapped: true,
      color: new Color().setRGB(1.25, 1.25, 1.25),
    }),
  );
  sign.position.set(faceX + side * 0.01, roofY - 0.55, 0);
  sign.rotation.y = side * (Math.PI / 2);
  root.add(sign);

  ctx.group.add(root);
  return root;
}

// ---------------------------------------------------------------------------
// Flags
// ---------------------------------------------------------------------------

export function addFlag(
  ctx: SceneryContext,
  s: number,
  side: 1 | -1,
  kind: 'brazil' | 'monaco' | 'vegas',
  phase: number,
): void {
  const frame = ctx.track.sampleAt(s);
  const lat = side * (ctx.wallLat + 1.0);
  const x = frame.x + frame.nx * lat;
  const z = frame.z + frame.nz * lat;
  const root = new Group();
  root.position.set(x, frame.y - 0.25, z);
  root.rotation.y = yawForTangent(frame.tx, frame.tz);

  const poleMat = new MeshStandardMaterial({
    color: 0xc9ced6,
    roughness: 0.32,
    metalness: 0.8,
    envMapIntensity: 0.8,
  });
  const pole = shadowed(new Mesh(new CylinderGeometry(0.05, 0.08, 8.6, 8), poleMat), ctx);
  pole.position.y = 4.3;
  root.add(pole);
  const finial = shadowed(new Mesh(new SphereGeometry(0.13, 10, 8), poleMat), ctx);
  finial.position.y = 8.66;
  root.add(finial);

  const geo = new PlaneGeometry(2.45, 1.52, 8, 3);
  geo.translate(1.225, 0, 0);
  const tex = flagTexture(kind);
  tex.anisotropy = ctx.anisotropy;
  const cloth = new Mesh(
    geo,
    new MeshStandardMaterial({
      map: tex,
      side: DoubleSide,
      roughness: 0.82,
      metalness: 0.02,
    }),
  );
  cloth.position.set(0.05, 7.55, 0);
  cloth.castShadow = ctx.preset.shadows;
  root.add(cloth);

  const pos = geo.getAttribute('position');
  if (pos instanceof BufferAttribute) {
    ctx.flags.push({
      mesh: cloth,
      base: new Float32Array(pos.array as Float32Array),
      phase,
    });
  }
  ctx.group.add(root);
  ctx.addOccupied(x, z, 1.2);
}

// ---------------------------------------------------------------------------
// Hills / mountains
// ---------------------------------------------------------------------------

export interface HillOptions {
  count: number;
  colors: readonly number[];
  minRadius: number;
  maxRadius: number;
  minHeight: number;
  maxHeight: number;
  radialSegments?: number;
  extraDistance?: number;
  hemisphere?: boolean;
}

export function addHills(ctx: SceneryContext, options: HillOptions): void {
  const bounds = ctx.track.bounds;
  const centerX = (bounds.minX + bounds.maxX) / 2;
  const centerZ = (bounds.minZ + bounds.maxZ) / 2;
  const halfDiagonal = Math.hypot(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ) / 2;
  const materials = new Map<number, MeshStandardMaterial>();
  for (const color of options.colors) {
    materials.set(
      color,
      new MeshStandardMaterial({
        color,
        roughness: 0.95,
        metalness: 0,
        flatShading: ctx.theme.kind === 'strip',
        envMapIntensity: 0.1,
      }),
    );
  }

  for (let i = 0; i < options.count; i++) {
    const radius = options.minRadius + ctx.rng() * (options.maxRadius - options.minRadius);
    const height = options.minHeight + ctx.rng() * (options.maxHeight - options.minHeight);
    const angle = (i / options.count) * Math.PI * 2 + (ctx.rng() - 0.5) * 0.55;
    const distance = halfDiagonal + radius * 0.72 + 35 + ctx.rng() * (options.extraDistance ?? 120);
    const x = centerX + Math.cos(angle) * distance;
    const z = centerZ + Math.sin(angle) * distance;
    if (ctx.trackDistSq(x, z) < (radius * 0.72 + 20) ** 2) continue;

    const color =
      options.colors[Math.floor(ctx.rng() * options.colors.length)] ??
      options.colors[0] ??
      0x557755;
    const material = materials.get(color) ?? materials.values().next().value;
    if (!material) continue;
    const segments = options.radialSegments ?? 9;
    let geometry: BufferGeometry;
    if (options.hemisphere) {
      geometry = new SphereGeometry(radius, segments, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    } else {
      geometry = new ConeGeometry(radius, height, segments, 2);
    }
    const mesh = new Mesh(geometry, material);
    if (options.hemisphere) {
      mesh.scale.y = height / radius;
      mesh.position.set(x, ctx.baseY - 1.4, z);
    } else {
      mesh.position.set(x, ctx.baseY - 1.4 + height * 0.5, z);
    }
    mesh.rotation.y = ctx.rng() * Math.PI * 2;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    ctx.group.add(mesh);
  }
}

// ---------------------------------------------------------------------------
// Trees and palms
// ---------------------------------------------------------------------------

export interface TreeOptions {
  target: number;
  colors: readonly number[];
  minScale?: number;
  maxScale?: number;
}

export function addTrees(ctx: SceneryContext, options: TreeOptions): void {
  const target = Math.max(4, Math.round(options.target * ctx.preset.sceneryFactor));
  const items: {
    x: number;
    y: number;
    z: number;
    scale: number;
    rot: number;
    color: number;
    spread: number;
  }[] = [];
  let attempts = 0;
  while (items.length < target && attempts < target * 12) {
    attempts++;
    const s = ctx.rng() * ctx.track.length;
    const side = ctx.rng() < 0.5 ? -1 : 1;
    const offset = ctx.wallLat + 8 + ctx.rng() * 24;
    const frame = ctx.track.sampleAt(s);
    const lat = side * offset;
    const x = frame.x + frame.nx * lat;
    const z = frame.z + frame.nz * lat;
    const minClear = ctx.wallLat + 6.4;
    if (ctx.trackDistSq(x, z) < minClear * minClear) continue;
    const scale =
      (options.minScale ?? 0.75) +
      ctx.rng() * ((options.maxScale ?? 1.55) - (options.minScale ?? 0.75));
    const clearance = 2.7 * scale + 1.2;
    if (!ctx.isFree(x, z, clearance)) continue;
    const y = groundYAt(ctx, frame, lat);
    const color =
      options.colors[Math.floor(ctx.rng() * options.colors.length)] ??
      options.colors[0] ??
      0x3f7a36;
    items.push({
      x,
      y,
      z,
      scale,
      rot: ctx.rng() * Math.PI * 2,
      color,
      spread: 0.85 + ctx.rng() * 0.35,
    });
    ctx.addOccupied(x, z, clearance);
  }
  if (items.length === 0) return;

  const trunkGeo = new CylinderGeometry(0.17, 0.32, 2.8, 6);
  trunkGeo.translate(0, 1.4, 0);
  const canopyGeo = new IcosahedronGeometry(2.55, 1);
  const trunkMat = new MeshStandardMaterial({ color: 0x5a4030, roughness: 0.95 });
  const canopyMat = new MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.9,
    metalness: 0,
    flatShading: true,
    envMapIntensity: 0.12,
  });

  const trunks = new InstancedMesh(trunkGeo, trunkMat, items.length);
  const canopies = new InstancedMesh(canopyGeo, canopyMat, items.length);
  const matrix = new Matrix4();
  const position = new Vector3();
  const quat = new Quaternion();
  const scale = new Vector3();
  const up = new Vector3(0, 1, 0);

  items.forEach((item, index) => {
    position.set(item.x, item.y, item.z);
    quat.setFromAxisAngle(up, item.rot);
    scale.setScalar(item.scale);
    matrix.compose(position, quat, scale);
    trunks.setMatrixAt(index, matrix);

    position.set(item.x, item.y + 4.35 * item.scale, item.z);
    scale.set(
      item.scale * item.spread,
      item.scale * (0.92 + item.spread * 0.16),
      item.scale * item.spread,
    );
    quat.setFromAxisAngle(up, item.rot * 1.7);
    matrix.compose(position, quat, scale);
    canopies.setMatrixAt(index, matrix);
    canopies.setColorAt(index, new Color(item.color));
  });
  trunks.instanceMatrix.needsUpdate = true;
  canopies.instanceMatrix.needsUpdate = true;
  if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
  trunks.castShadow = ctx.preset.shadows;
  canopies.castShadow = ctx.preset.shadows;
  trunks.receiveShadow = false;
  canopies.receiveShadow = false;
  trunks.frustumCulled = false;
  canopies.frustumCulled = false;
  ctx.group.add(trunks, canopies);
}

export interface PalmSpot {
  s: number;
  side: 1 | -1;
  /** Offset from the barrier, in metres. */
  offset: number;
}

export interface PalmOptions extends TreeOptions {
  explicit?: readonly PalmSpot[];
  explicitSpread?: boolean;
}

export function addPalms(ctx: SceneryContext, options: PalmOptions): void {
  const target = Math.max(4, Math.round(options.target * ctx.preset.sceneryFactor));
  const items: { x: number; y: number; z: number; scale: number; rot: number; color: number }[] =
    [];

  const tryAdd = (x: number, z: number, y: number, clearance: number) => {
    if (!ctx.isFree(x, z, clearance)) return false;
    const scale =
      (options.minScale ?? 0.8) +
      ctx.rng() * ((options.maxScale ?? 1.4) - (options.minScale ?? 0.8));
    const color =
      options.colors[Math.floor(ctx.rng() * options.colors.length)] ??
      options.colors[0] ??
      0x3d8147;
    items.push({
      x,
      y,
      z,
      scale,
      rot: ctx.rng() * Math.PI * 2,
      color,
    });
    ctx.addOccupied(x, z, clearance);
    return true;
  };

  if (options.explicit) {
    for (const spot of options.explicit) {
      const frame = ctx.track.sampleAt(spot.s);
      const offset = ctx.wallLat + spot.offset;
      const lat = spot.side * offset;
      const x = frame.x + frame.nx * lat;
      const z = frame.z + frame.nz * lat;
      const minClear = ctx.wallLat + Math.max(3.8, spot.offset - 1.6);
      if (spot.offset < 28 && ctx.trackDistSq(x, z) < minClear * minClear) continue;
      const y = groundYAt(ctx, frame, lat);
      tryAdd(x, z, y, 2.6);
    }
  }

  let attempts = 0;
  while (items.length < target && attempts < target * 12) {
    attempts++;
    const s = ctx.rng() * ctx.track.length;
    const side = ctx.rng() < 0.5 ? -1 : 1;
    const offset = ctx.wallLat + 5 + ctx.rng() * 12;
    const frame = ctx.track.sampleAt(s);
    const lat = side * offset;
    const x = frame.x + frame.nx * lat;
    const z = frame.z + frame.nz * lat;
    const minClear = ctx.wallLat + 4.2;
    if (ctx.trackDistSq(x, z) < minClear * minClear) continue;
    const y = groundYAt(ctx, frame, lat);
    tryAdd(x, z, y, 2.8);
  }
  if (items.length === 0) return;

  const trunkGeo = new CylinderGeometry(0.15, 0.33, 6.8, 6);
  trunkGeo.translate(0, 3.4, 0);
  const crownGeo = new ConeGeometry(2.65, 1.8, 7);
  const trunkMat = new MeshStandardMaterial({ color: 0x7a5c3e, roughness: 0.94 });
  const crownMat = new MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.86,
    metalness: 0,
    flatShading: true,
    envMapIntensity: 0.18,
  });
  const trunks = new InstancedMesh(trunkGeo, trunkMat, items.length);
  const crowns = new InstancedMesh(crownGeo, crownMat, items.length);
  const matrix = new Matrix4();
  const position = new Vector3();
  const quat = new Quaternion();
  const scale = new Vector3();
  const up = new Vector3(0, 1, 0);

  items.forEach((item, index) => {
    position.set(item.x, item.y, item.z);
    quat.setFromAxisAngle(up, item.rot);
    scale.set(item.scale, item.scale, item.scale);
    matrix.compose(position, quat, scale);
    trunks.setMatrixAt(index, matrix);

    position.set(item.x, item.y + 6.85 * item.scale + 0.2, item.z);
    scale.set(item.scale, item.scale * 0.95, item.scale);
    quat.setFromAxisAngle(up, item.rot * 1.4);
    matrix.compose(position, quat, scale);
    crowns.setMatrixAt(index, matrix);
    crowns.setColorAt(index, new Color(item.color));
  });
  trunks.instanceMatrix.needsUpdate = true;
  crowns.instanceMatrix.needsUpdate = true;
  if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
  trunks.castShadow = ctx.preset.shadows;
  crowns.castShadow = ctx.preset.shadows;
  crowns.receiveShadow = false;
  trunks.frustumCulled = false;
  crowns.frustumCulled = false;
  ctx.group.add(trunks, crowns);
}

// ---------------------------------------------------------------------------
// Buildings
// ---------------------------------------------------------------------------

/** Box geometry with facade UVs tiled so window panels keep a sensible scale. */
export function facadeBoxGeometry(width: number, height: number, depth: number): BoxGeometry {
  const geometry = new BoxGeometry(width, height, depth);
  const uv = geometry.getAttribute('uv');
  if (!uv) return geometry;
  for (let i = 0; i < uv.count; i++) {
    const face = Math.floor(i / 4);
    let su = 1;
    let sv = 1;
    if (face < 2) {
      su = depth / 10.5;
      sv = height / 23;
    } else if (face < 4) {
      su = width / 10.5;
      sv = depth / 10.5;
    } else {
      su = width / 10.5;
      sv = height / 23;
    }
    uv.setXY(i, (uv.getX(i) as number) * su, (uv.getY(i) as number) * sv);
  }
  return geometry;
}

export interface BuildingSign {
  text: string;
  background: string;
  foreground: string;
  glow: string;
  hdr: number;
  yFraction?: number;
}

export interface BuildingOptions {
  s: number;
  side: 1 | -1;
  /** Distance from centreline to the track-facing facade. */
  frontOffset: number;
  width: number;
  depth: number;
  height: number;
  color: number;
  variant?: number;
  roof: 'flat' | 'neon' | 'tile';
  emissiveIntensity: number;
  neonColor?: number;
  neonHdr?: number;
  sign?: BuildingSign;
  clearance?: number;
  occupy?: boolean;
}

export function addBuilding(ctx: SceneryContext, options: BuildingOptions): Group | null {
  const frame = ctx.track.sampleAt(options.s);
  const clearance = options.clearance ?? 0.8;
  if (
    !isFootprintClear(
      ctx,
      frame,
      options.side,
      options.frontOffset,
      options.depth,
      options.width,
      clearance,
    )
  ) {
    return null;
  }
  const yaw = yawForTangent(frame.tx, frame.tz);
  const centerDist = options.frontOffset + options.depth / 2;
  const centerX = frame.x + frame.nx * options.side * centerDist;
  const centerZ = frame.z + frame.nz * options.side * centerDist;
  const radius = Math.max(options.width, options.depth) * 0.58 + 1.6;
  const halfAlong = options.width * 0.5 + clearance;
  const halfAcross = options.depth * 0.5 + clearance;
  if ((options.occupy ?? true) && !ctx.isAreaFree(centerX, centerZ, yaw, halfAlong, halfAcross)) {
    return null;
  }

  const root = new Group();
  root.name = `building-${options.sign?.text ?? 'block'}`;
  const groupY = frame.y - 0.25;
  root.position.set(centerX, groupY, centerZ);
  root.rotation.y = yaw;

  const baseTop = 0.55;
  const bottomY = ctx.baseY - 0.8 - groupY;
  const plinthHeight = baseTop - bottomY;
  box(
    ctx,
    root,
    options.depth + 1.3,
    plinthHeight,
    options.width + 1.3,
    0,
    (baseTop + bottomY) * 0.5,
    0,
    ctx.plinthMaterial,
    false,
    true,
  );

  const variant = (((options.variant ?? Math.floor(ctx.rng() * 4)) % 4) + 4) % 4;
  const facade = facadeTextures(variant);
  facade.map.anisotropy = ctx.anisotropy;
  facade.emissiveMap.anisotropy = ctx.anisotropy;
  const facadeMat = new MeshStandardMaterial({
    color: options.color,
    map: facade.map,
    emissiveMap: facade.emissiveMap,
    emissive: new Color(0xffffff),
    emissiveIntensity: options.emissiveIntensity,
    roughness: ctx.wet ? 0.34 : 0.62,
    metalness: ctx.wet ? 0.28 : 0.1,
    envMapIntensity: ctx.wet ? 1.05 : 0.55,
  });

  const topY = baseTop + options.height;
  const mainMesh = new Mesh(
    facadeBoxGeometry(options.depth, options.height, options.width),
    facadeMat,
  );
  mainMesh.position.set(0, baseTop + options.height * 0.5, 0);
  mainMesh.castShadow = ctx.preset.shadows;
  root.add(mainMesh);

  const side = options.side;
  const darkMat = new MeshStandardMaterial({
    color: 0x141720,
    roughness: 0.5,
    metalness: 0.45,
  });

  if (options.roof === 'neon') {
    const neon = options.neonColor ?? 0x16e0ff;
    const hdr = options.neonHdr ?? (ctx.wet ? 2.9 : 1.2);
    const neonMat = hdrBasicMaterial(neon, hdr);
    const crownY = topY + 0.16;
    box(
      ctx,
      root,
      options.depth + 0.35,
      0.16,
      0.24,
      0,
      crownY,
      options.width * 0.5,
      neonMat,
      false,
    );
    box(
      ctx,
      root,
      options.depth + 0.35,
      0.16,
      0.24,
      0,
      crownY,
      -options.width * 0.5,
      neonMat,
      false,
    );
    box(
      ctx,
      root,
      0.24,
      0.16,
      options.width + 0.35,
      options.depth * 0.5,
      crownY,
      0,
      neonMat,
      false,
    );
    box(
      ctx,
      root,
      0.24,
      0.16,
      options.width + 0.35,
      -options.depth * 0.5,
      crownY,
      0,
      neonMat,
      false,
    );
    box(ctx, root, options.depth * 0.46, 2.0, options.width * 0.42, 0, topY + 1.0, 0, darkMat);
    if (options.height > 58) {
      const spireH = 4 + options.height * 0.045;
      const spire = new Mesh(new CylinderGeometry(0.07, 0.18, spireH, 6), darkMat);
      spire.position.set(0, topY + 2.0 + spireH * 0.5, 0);
      root.add(spire);
      const beacon = new Mesh(
        new SphereGeometry(0.24, 8, 6),
        hdrBasicMaterial(0xff2a1e, ctx.wet ? 4.2 : 2.0),
      );
      beacon.position.set(0, topY + 2.0 + spireH, 0);
      root.add(beacon);
    }
  } else if (options.roof === 'tile') {
    const corniceMat = new MeshStandardMaterial({
      color: 0xd9cdb7,
      roughness: 0.8,
      metalness: 0.02,
    });
    box(ctx, root, options.depth + 0.9, 0.34, options.width + 0.9, 0, topY + 0.17, 0, corniceMat);
    const roofHeight = 2.4 + (options.width % 5) * 0.14;
    const roofGeo = new ConeGeometry(1, 1, 4);
    roofGeo.rotateY(Math.PI / 4);
    const roofMat = new MeshStandardMaterial({
      color: ctx.wet ? 0x8a4737 : 0xb15d47,
      roughness: 0.78,
      metalness: 0.03,
      flatShading: true,
    });
    const roofMesh = shadowed(new Mesh(roofGeo, roofMat), ctx);
    roofMesh.position.set(0, topY + 0.34 + roofHeight * 0.5, 0);
    roofMesh.scale.set(options.depth * 0.735 + 0.35, roofHeight, options.width * 0.735 + 0.35);
    root.add(roofMesh);
    // Chimney stacks for silhouette.
    const chimneyMat = new MeshStandardMaterial({ color: 0xc7a58d, roughness: 0.85 });
    for (const offset of [-0.28, 0.24]) {
      box(
        ctx,
        root,
        0.65,
        1.3,
        0.65,
        options.depth * offset,
        topY + roofHeight * 0.6,
        -options.width * 0.2,
        chimneyMat,
      );
    }
  } else {
    const parapetMat = new MeshStandardMaterial({
      color: new Color(options.color).multiplyScalar(0.8),
      roughness: 0.72,
      metalness: 0.1,
    });
    box(ctx, root, options.depth * 0.96, 0.5, options.width * 0.96, 0, topY + 0.25, 0, parapetMat);
    box(ctx, root, options.depth * 0.42, 1.8, options.width * 0.36, 0, topY + 1.2, 0, darkMat);
  }

  if (options.sign) {
    const sign = options.sign;
    const signHeight = Math.min(3.1, Math.max(1.25, options.width * 0.17));
    const signWidth = Math.min(options.width * 0.82, signHeight * 4.1);
    const signTextureMap = signTexture(sign.text, sign.background, sign.foreground, sign.glow, {
      width: 768,
      height: 192,
    });
    signTextureMap.anisotropy = ctx.anisotropy;
    let signY = baseTop + options.height * (sign.yFraction ?? 0.68);
    signY = Math.min(signY, topY - signHeight * 0.5 - 0.8);
    signY = Math.max(signY, baseTop + signHeight * 0.5 + 2.2);
    box(
      ctx,
      root,
      0.2,
      signHeight + 0.42,
      signWidth + 0.42,
      side * (options.depth * 0.5 + 0.08),
      signY,
      0,
      darkMat,
      false,
    );
    const signMesh = new Mesh(
      new PlaneGeometry(signWidth, signHeight),
      new MeshBasicMaterial({
        map: signTextureMap,
        transparent: true,
        toneMapped: false,
        color: new Color().setRGB(sign.hdr, sign.hdr, sign.hdr),
      }),
    );
    signMesh.position.set(side * (options.depth * 0.5 + 0.2), signY, 0);
    signMesh.rotation.y = side * (Math.PI / 2);
    root.add(signMesh);
  }

  if (options.occupy ?? true) {
    ctx.addOccupied(centerX, centerZ, radius, { yaw, halfAlong, halfAcross });
  }
  ctx.group.add(root);
  return root;
}

// ---------------------------------------------------------------------------
// Landmarks: Ferris wheel, pyramid, yachts
// ---------------------------------------------------------------------------

export interface FerrisWheelOptions {
  neonColors: readonly [number, number];
  hdr: number;
  facingYaw?: number;
}

export function addFerrisWheel(
  ctx: SceneryContext,
  x: number,
  z: number,
  options: FerrisWheelOptions,
): void {
  const radius = 31;
  const hubHeight = radius + 8.5;
  const root = new Group();
  root.name = 'ferris-wheel';
  root.position.set(x, ctx.baseY + 0.4, z);
  root.rotation.y = options.facingYaw ?? 0;

  const steel = new MeshStandardMaterial({
    color: 0x2a2f3c,
    roughness: 0.42,
    metalness: 0.7,
    envMapIntensity: 0.7,
  });
  const lightA = hdrBasicMaterial(options.neonColors[0], options.hdr);
  const lightB = hdrBasicMaterial(options.neonColors[1], options.hdr * 0.9);
  const warm = hdrBasicMaterial(0xffd27a, options.hdr * 0.72);

  const platform = shadowed(new Mesh(new BoxGeometry(42, 1.3, 12), steel), ctx, true);
  platform.position.y = 0.65;
  root.add(platform);

  const wheel = new Group();
  wheel.position.y = hubHeight;
  root.add(wheel);
  ctx.spinners.push({ object: wheel, axis: 'z', speed: 0.11, phase: 0 });

  const rim = new Mesh(new TorusGeometry(radius, 0.82, 8, 56), lightA);
  wheel.add(rim);
  const innerRim = new Mesh(new TorusGeometry(radius * 0.72, 0.36, 6, 44), lightB);
  innerRim.position.z = 0.35;
  wheel.add(innerRim);
  const hub = shadowed(new Mesh(new CylinderGeometry(2.2, 2.2, 3.8, 16), steel), ctx);
  hub.rotation.x = Math.PI / 2;
  wheel.add(hub);
  const hubCap = new Mesh(new CylinderGeometry(1.25, 1.25, 4.1, 14), lightB);
  hubCap.rotation.x = Math.PI / 2;
  wheel.add(hubCap);

  for (let i = 0; i < 14; i++) {
    const angle = (i / 14) * Math.PI * 2;
    const spokeLen = radius * 0.72;
    const spoke = new Mesh(new CylinderGeometry(0.2, 0.2, spokeLen, 5), steel);
    spoke.position.set(
      Math.cos(angle) * spokeLen * 0.5 - 0.5,
      Math.sin(angle) * spokeLen * 0.5,
      0.75,
    );
    spoke.rotation.z = angle - Math.PI / 2;
    wheel.add(spoke);

    // Outer rim struts and gondolas.
    const strut = new Mesh(new CylinderGeometry(0.14, 0.14, radius * 0.28, 5), steel);
    strut.position.set(Math.cos(angle) * radius * 0.86, Math.sin(angle) * radius * 0.86, 0.4);
    strut.rotation.z = angle - Math.PI / 2;
    wheel.add(strut);

    const cabin = new Mesh(new BoxGeometry(2.4, 2.6, 2.6), i % 2 === 0 ? lightB : lightA);
    cabin.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius, 0.2);
    wheel.add(cabin);
  }

  // A-frame supports reaching the hub.
  for (const dir of [-1, 1]) {
    const legLen = Math.hypot(21, hubHeight - 1);
    for (const offset of [-4.5, 4.5]) {
      const leg = new Mesh(new CylinderGeometry(0.55, 0.85, legLen, 6), steel);
      leg.position.set(dir * 10.5, 1.3 + (hubHeight - 1) * 0.5, offset);
      leg.rotation.z = dir * Math.atan2(21, hubHeight - 1.2);
      leg.castShadow = ctx.preset.shadows;
      root.add(leg);
    }
  }
  const cross = new Mesh(new BoxGeometry(1.0, 1.0, 10), steel);
  cross.position.set(0, hubHeight, 0);
  root.add(cross);
  // Warm accent bulbs around the base.
  const baseGlow = new Mesh(new BoxGeometry(43, 0.22, 0.3), warm);
  baseGlow.position.set(0, 1.35, 6.05);
  root.add(baseGlow);

  ctx.group.add(root);
  ctx.addOccupied(x, z, radius + 8);
}

export interface PyramidOptions {
  wet: boolean;
  baseColor: number;
  glowColor: number;
}

export function addPyramid(
  ctx: SceneryContext,
  x: number,
  z: number,
  radius: number,
  height: number,
  options: PyramidOptions,
): void {
  const root = new Group();
  root.name = 'pyramid';
  root.position.set(x, ctx.baseY - 1.0, z);
  const geometry = new ConeGeometry(radius, height, 4, 3);
  geometry.rotateY(Math.PI / 4);
  const hullMat = new MeshStandardMaterial({
    color: options.baseColor,
    roughness: 0.24,
    metalness: 0.65,
    emissive: new Color(options.glowColor),
    emissiveIntensity: options.wet ? 0.32 : 0.04,
    flatShading: true,
    envMapIntensity: 1.1,
  });
  const pyramid = new Mesh(geometry, hullMat);
  pyramid.position.y = height * 0.5;
  root.add(pyramid);

  const glowMat = hdrBasicMaterial(options.glowColor, options.wet ? 3.2 : 1.25);
  const cap = new Mesh(new SphereGeometry(1.6, 10, 8), glowMat);
  cap.position.y = height + 1.0;
  root.add(cap);

  // Vertical light shaft.
  const beamGeo = new ConeGeometry(radius * 0.14, height * 2.4, 16, 1, true);
  beamGeo.translate(0, height * 1.2, 0);
  const beam = new Mesh(
    beamGeo,
    new MeshBasicMaterial({
      color: new Color(options.glowColor),
      transparent: true,
      opacity: options.wet ? 0.3 : 0.08,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      toneMapped: false,
      fog: false,
    }),
  );
  beam.position.y = height + 2;
  root.add(beam);

  // Neon base band.
  const band = new Mesh(
    new TorusGeometry(radius * 0.82, 0.55, 6, 4),
    hdrBasicMaterial(options.glowColor, options.wet ? 2.4 : 1.1),
  );
  band.rotation.x = Math.PI / 2;
  band.rotation.z = Math.PI / 4;
  band.position.y = 2.0;
  root.add(band);

  ctx.group.add(root);
  ctx.addOccupied(x, z, radius + 8);
}

export interface YachtOptions {
  hullColor: number;
  accentColor: number;
  lit: boolean;
  hdr: number;
}

export function addYacht(
  ctx: SceneryContext,
  x: number,
  y: number,
  z: number,
  length: number,
  rotation: number,
  options: YachtOptions,
): void {
  const beam = length * 0.25;
  const root = new Group();
  root.name = 'yacht';
  root.position.set(x, y, z);
  root.rotation.y = rotation;

  const hullMat = new MeshPhysicalMaterial({
    color: options.hullColor,
    roughness: 0.2,
    metalness: 0.18,
    clearcoat: 0.75,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.2,
  });
  const deckMat = new MeshStandardMaterial({
    color: 0xb48a58,
    roughness: 0.72,
    metalness: 0.04,
  });
  const glassMat = new MeshPhysicalMaterial({
    color: 0x0c1a26,
    roughness: 0.08,
    metalness: 0.7,
    clearcoat: 1,
    envMapIntensity: 1.5,
  });
  const stripeMat = new MeshStandardMaterial({
    color: options.accentColor,
    roughness: 0.42,
    metalness: 0.3,
    envMapIntensity: 0.8,
  });

  // Hull: a rounded capsule squashed into a sleek planing hull.
  const hullGeo = new CapsuleGeometry(beam * 0.5, length - beam, 5, 12);
  hullGeo.rotateX(Math.PI / 2);
  const hull = shadowed(new Mesh(hullGeo, hullMat), ctx);
  hull.scale.set(1, 0.82, 1);
  hull.position.y = beam * 0.08;
  root.add(hull);

  const stripe = new Mesh(new BoxGeometry(beam * 0.93, 0.16, length * 0.72), stripeMat);
  stripe.position.set(0, beam * 0.42, 0);
  root.add(stripe);

  // Deck and superstructure.
  const deck = new Mesh(new BoxGeometry(beam * 0.74, 0.18, length * 0.62), deckMat);
  deck.position.set(0, beam * 0.44, length * 0.04);
  deck.castShadow = ctx.preset.shadows;
  root.add(deck);

  const cabin = shadowed(
    new Mesh(new BoxGeometry(beam * 0.62, beam * 0.3, length * 0.3), hullMat),
    ctx,
  );
  cabin.position.set(0, beam * 0.62 + 0.02, length * 0.03);
  root.add(cabin);

  const flybridge = shadowed(
    new Mesh(new BoxGeometry(beam * 0.46, beam * 0.22, length * 0.18), hullMat),
    ctx,
  );
  flybridge.position.set(0, beam * 0.86 + 0.02, length * 0.01);
  root.add(flybridge);

  const windowStrip = new Mesh(
    new BoxGeometry(beam * 0.635, beam * 0.13, length * 0.23),
    options.lit ? hdrBasicMaterial(0xffd28a, options.hdr) : glassMat,
  );
  windowStrip.position.set(0, beam * 0.65, length * 0.03);
  root.add(windowStrip);

  const upperGlass = new Mesh(
    new BoxGeometry(beam * 0.475, beam * 0.09, length * 0.13),
    options.lit ? hdrBasicMaterial(0xffe0a8, options.hdr * 0.9) : glassMat,
  );
  upperGlass.position.set(0, beam * 0.89, length * 0.01);
  root.add(upperGlass);

  // Radar arch + mast.
  const mast = shadowed(
    new Mesh(new CylinderGeometry(0.08, 0.14, length * 0.26, 6), stripeMat),
    ctx,
  );
  mast.position.set(0, beam * 0.98 + length * 0.13, length * 0.02);
  root.add(mast);
  const radar = shadowed(new Mesh(new BoxGeometry(beam * 0.34, 0.2, 0.42), hullMat), ctx);
  radar.position.set(0, beam * 0.98 + length * 0.12, length * 0.02);
  root.add(radar);

  // Tender / bow detail.
  const bowAccent = new Mesh(new BoxGeometry(beam * 0.28, 0.2, length * 0.16), stripeMat);
  bowAccent.position.set(0, beam * 0.38, -length * 0.32);
  root.add(bowAccent);

  ctx.group.add(root);
  ctx.bobbers.push({
    object: root,
    baseY: y,
    phase: ctx.rng() * Math.PI * 2,
    amp: 0.06 + ctx.rng() * 0.05,
    rollAmp: 0.018 + ctx.rng() * 0.016,
  });
}

export function disposeScenery(ctx: SceneryContext): void {
  disposeGroup(ctx.group);
  ctx.plinthMaterial.dispose();
}
