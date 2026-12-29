import {
  BoxGeometry,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
} from 'three';
import type { GraphicsPreset } from './config';
import {
  addBuilding,
  addFerrisWheel,
  addFlag,
  addHills,
  addPalms,
  addPyramid,
  addStand,
  addTrees,
  addYacht,
  type BuildingSign,
  createSceneryContext,
  disposeScenery,
  facadeBoxGeometry,
  type PalmSpot,
  type SceneryContext,
  type StandSpec,
  type StandStyle,
  updateScenery,
} from './sceneryCore';
import { facadeTextures, signTexture } from './textures';
import { yawForTangent } from './trackScene';
import type { AtmospherePalette, TrackRuntime } from './tracks';

export interface SceneryHandle {
  group: Group;
  update: (time: number) => void;
  dispose: () => void;
}

function pick<T>(items: readonly T[], rng: () => number): T {
  const value = items[Math.floor(rng() * items.length)];
  if (value === undefined) throw new Error('Cannot pick from an empty list');
  return value;
}

function cssHex(value: number): string {
  return `#${value.toString(16).padStart(6, '0')}`;
}

function seedForTrack(track: TrackRuntime): number {
  switch (track.def.id) {
    case 'interlagos':
      return 0x1a71a605;
    case 'las-vegas':
      return 0x5a5c4a51;
    case 'monaco':
      return 0x3300a1c0;
  }
}

// ---------------------------------------------------------------------------
// Interlagos — green hills, tropical light and packed grandstands
// ---------------------------------------------------------------------------

function buildPark(ctx: SceneryContext): void {
  const style: StandStyle = {
    crowdColors: [0x1e9d55, 0xffd21f, 0x2557c8, 0xf5f0e6],
    roofColor: 0xece8df,
    fasciaColor: 0x0e8a4a,
    concreteColor: 0x99958c,
    labelBg: '#0d4b31',
    labelFg: '#f8f3e9',
    labelGlow: '#ffd23f',
    darkSteel: 0x282e33,
    baseBanner: { style: 'banners', accent: 0x0e8a4a, accentAlt: 0xffd23f },
  };
  const stands: StandSpec[] = [
    { s: 58, side: 1, length: 118, depth: 17, tiers: 6, label: 'GRANDE PREMIO', seed: 401 },
    { s: -55, side: -1, length: 84, depth: 14, tiers: 5, label: 'BANGU DEV CLUB', seed: 402 },
    { s: 596, side: -1, length: 54, depth: 12, tiers: 4, label: 'SENNA S', seed: 403 },
    {
      s: ctx.track.length * 0.53,
      side: 1,
      length: 46,
      depth: 11,
      tiers: 4,
      label: 'INTERLAGOS',
      seed: 404,
    },
  ];
  for (const spec of stands) addStand(ctx, spec, style);

  const flagSpots: readonly [number, 1 | -1][] = [
    [8, 1],
    [38, 1],
    [68, 1],
    [98, 1],
    [-78, -1],
    [-52, -1],
    [-28, -1],
    [-104, -1],
  ];
  flagSpots.forEach(([s, side], index) => {
    addFlag(ctx, s, side, 'brazil', index * 0.75);
  });

  // Race control tower behind the main straight.
  addBuilding(ctx, {
    s: -130,
    side: -1,
    frontOffset: ctx.wallLat + 24,
    width: 16,
    depth: 12,
    height: 26,
    color: 0xe7e2d9,
    variant: 1,
    roof: 'flat',
    emissiveIntensity: ctx.wet ? 0.35 : 0.05,
    sign: {
      text: 'W1 RACE CONTROL',
      background: '#0b1110',
      foreground: '#f7f3e8',
      glow: '#ff3b2f',
      hdr: 1.25,
      yFraction: 0.7,
    },
  });

  // Far skyline of São Paulo.
  const cityTarget = Math.round(14 * ctx.preset.sceneryFactor);
  const cityColors = ctx.wet
    ? [0x58626d, 0x68727d, 0x4c5762, 0x737b83]
    : [0xdcd8cf, 0xc6ccd2, 0xe6dfd2, 0xb8c2ca, 0xd2c9be];
  let cityPlaced = 0;
  let cityAttempts = 0;
  while (cityPlaced < cityTarget && cityAttempts < cityTarget * 10) {
    cityAttempts++;
    const s = ctx.rng() * ctx.track.length;
    const side = ctx.rng() < 0.5 ? -1 : 1;
    const frontOffset = ctx.wallLat + 54 + ctx.rng() * 58;
    const width = 13 + ctx.rng() * 10;
    const depth = 11 + ctx.rng() * 8;
    const height = 16 + ctx.rng() * 30;
    const building = addBuilding(ctx, {
      s,
      side,
      frontOffset,
      width,
      depth,
      height,
      color: pick(cityColors, ctx.rng),
      roof: 'flat',
      emissiveIntensity: ctx.wet ? 0.5 : 0.04,
      clearance: 2,
    });
    if (building) cityPlaced++;
  }

  const greenery = ctx.wet
    ? [0x1f4a2a, 0x2a5e30, 0x356d34, 0x274c2b, 0x3e7838]
    : [0x2d6a2e, 0x3e7e35, 0x4d903c, 0x275b2c, 0x6a9a3f];
  addTrees(ctx, { target: 190, colors: greenery });

  const hillColors = ctx.wet
    ? [0x2b4532, 0x35523a, 0x3d5838, 0x263f2f]
    : [0x4d7c3c, 0x5d8b44, 0x6c9950, 0x416f3b, 0x7c9d52];
  addHills(ctx, {
    count: 17,
    colors: hillColors,
    minRadius: 65,
    maxRadius: 138,
    minHeight: 24,
    maxHeight: 70,
    radialSegments: 10,
    extraDistance: 170,
    hemisphere: true,
  });
}

// ---------------------------------------------------------------------------
// Las Vegas — desert dusk, neon towers, palms and landmarks
// ---------------------------------------------------------------------------

function buildStrip(ctx: SceneryContext): void {
  const { track } = ctx;
  const neonHdr = ctx.wet ? 2.9 : 1.25;
  const signHdr = ctx.wet ? 3.0 : 1.38;
  const style: StandStyle = {
    crowdColors: [0xff2f87, 0x16e0ff, 0xffd23f, 0xf2f2ff],
    roofColor: 0x151928,
    fasciaColor: 0x16b9d8,
    concreteColor: 0x4d5260,
    labelBg: '#090b16',
    labelFg: '#9ff6ff',
    labelGlow: '#ff2f87',
    darkSteel: 0x2b3040,
    baseBanner: { style: 'neon', accent: 0x16b9d8, accentAlt: 0xff2f87 },
  };
  const stands: StandSpec[] = [
    { s: 52, side: 1, length: 108, depth: 16, tiers: 6, label: 'W1 APEX SERIES', seed: 501 },
    { s: -52, side: -1, length: 84, depth: 14, tiers: 5, label: 'STRIP CIRCUIT', seed: 502 },
    { s: 688, side: -1, length: 48, depth: 12, tiers: 4, label: 'NEON', seed: 503 },
    {
      s: track.length * 0.56,
      side: 1,
      length: 44,
      depth: 11,
      tiers: 4,
      label: 'LAS VEGAS',
      seed: 504,
    },
    { s: track.length * 0.86, side: 1, length: 44, depth: 11, tiers: 4, label: 'W1', seed: 505 },
  ];
  for (const spec of stands) addStand(ctx, spec, style);

  const flagSpots: readonly [number, 1 | -1][] = [
    [6, 1],
    [36, 1],
    [66, 1],
    [96, 1],
    [-80, -1],
    [-54, -1],
    [-28, -1],
  ];
  flagSpots.forEach(([s, side], index) => {
    addFlag(ctx, s, side, 'vegas', index * 0.8);
  });

  const facadeColors = ctx.wet
    ? [0x3e4a70, 0x574276, 0x2e4964, 0x653e5e, 0x40536c, 0x534a61]
    : [0xc8b191, 0xb7bcc8, 0xd8b29f, 0xa99fb8, 0xccba97, 0xd9d0c2, 0xa08e87];

  interface SkylineEntry {
    s: number;
    side: 1 | -1;
    extra: number;
    width: number;
    depth: number;
    height: number;
    name: string;
    neon: number;
  }

  const skyline: SkylineEntry[] = [
    {
      s: -150,
      side: 1,
      extra: 26,
      width: 24,
      depth: 20,
      height: 64,
      name: 'KINETIC',
      neon: 0x39ff9c,
    },
    { s: 32, side: 1, extra: 25, width: 26, depth: 20, height: 86, name: 'NOVA', neon: 0x16e0ff },
    {
      s: 92,
      side: 1,
      extra: 27,
      width: 22,
      depth: 18,
      height: 62,
      name: 'ECLIPSE',
      neon: 0xff2f87,
    },
    {
      s: 150,
      side: 1,
      extra: 26,
      width: 28,
      depth: 20,
      height: 94,
      name: 'AURORA',
      neon: 0xffd23f,
    },
    { s: 214, side: 1, extra: 25, width: 22, depth: 18, height: 66, name: 'VOLT', neon: 0x39ff9c },
    { s: 282, side: 1, extra: 25, width: 24, depth: 20, height: 72, name: 'PRISM', neon: 0xb06bff },
    {
      s: -162,
      side: -1,
      extra: 26,
      width: 24,
      depth: 20,
      height: 58,
      name: 'ZEPHYR',
      neon: 0xb06bff,
    },
    {
      s: -122,
      side: -1,
      extra: 26,
      width: 26,
      depth: 20,
      height: 82,
      name: 'PULSE',
      neon: 0xff2f87,
    },
    {
      s: -38,
      side: -1,
      extra: 26,
      width: 24,
      depth: 20,
      height: 76,
      name: 'LUMEN',
      neon: 0xff7a18,
    },
    { s: 24, side: -1, extra: 27, width: 22, depth: 18, height: 90, name: 'ORBIT', neon: 0x16e0ff },
    { s: 92, side: -1, extra: 27, width: 24, depth: 20, height: 66, name: 'HELIX', neon: 0x39ff9c },
    {
      s: 160,
      side: -1,
      extra: 25,
      width: 24,
      depth: 20,
      height: 78,
      name: 'VELVET',
      neon: 0xff2f87,
    },
    {
      s: 230,
      side: -1,
      extra: 25,
      width: 22,
      depth: 18,
      height: 62,
      name: 'IONIC',
      neon: 0x16e0ff,
    },
    {
      s: 300,
      side: -1,
      extra: 26,
      width: 24,
      depth: 20,
      height: 86,
      name: 'SOLARIS',
      neon: 0xffd23f,
    },
  ];

  skyline.forEach((entry, index) => {
    addBuilding(ctx, {
      s: entry.s,
      side: entry.side,
      frontOffset: ctx.wallLat + entry.extra,
      width: entry.width,
      depth: entry.depth,
      height: entry.height,
      color: facadeColors[index % facadeColors.length] ?? 0xb7bcc8,
      variant: index % 4,
      roof: 'neon',
      neonColor: entry.neon,
      neonHdr,
      emissiveIntensity: ctx.wet ? 1.3 : 0.16,
      sign: {
        text: entry.name,
        background: '#090b16',
        foreground: '#f9f7ff',
        glow: cssHex(entry.neon),
        hdr: signHdr,
        yFraction: 0.72,
      },
    });
  });

  // Ferris wheel just beyond the gantry, angled towards the hero camera.
  const heroFrame = track.sampleAt(20);
  const wheelFrame = track.sampleAt(-58);
  for (const extra of [42, 48, 54]) {
    const lat = ctx.wallLat + extra;
    const x = wheelFrame.x + wheelFrame.nx * lat;
    const z = wheelFrame.z + wheelFrame.nz * lat;
    if (ctx.trackDistSq(x, z) < (ctx.wallLat + extra - 10) ** 2) continue;
    if (!ctx.isFree(x, z, 39)) continue;
    const facingYaw = Math.atan2(heroFrame.x - x, heroFrame.z - z);
    addFerrisWheel(ctx, x, z, {
      neonColors: [0xff2f87, 0x16e0ff],
      hdr: ctx.wet ? 2.2 : 1.25,
      facingYaw,
    });
    break;
  }

  // Pyramid landmark in the infield.
  const bounds = track.bounds;
  const centerX = (bounds.minX + bounds.maxX) / 2;
  const centerZ = (bounds.minZ + bounds.maxZ) / 2;
  const pyramidX = centerX - (bounds.maxX - bounds.minX) * 0.12;
  const pyramidZ = centerZ + (bounds.maxZ - bounds.minZ) * 0.13;
  if (ctx.isFree(pyramidX, pyramidZ, 72) && ctx.trackDistSq(pyramidX, pyramidZ) > 90 ** 2) {
    addPyramid(ctx, pyramidX, pyramidZ, 62, 138, {
      wet: ctx.wet,
      baseColor: ctx.wet ? 0x181b38 : 0x363254,
      glowColor: 0xffc35a,
    });
  }

  const signNames = ['NOVA', 'VOLT', 'PRISM', 'AURORA', 'PULSE', 'LUMEN', 'ORBIT', 'ZEPHYR'];
  const target = 16 + Math.round(22 * ctx.preset.sceneryFactor);
  let placed = 0;
  let attempts = 0;
  while (placed < target && attempts < target * 10) {
    attempts++;
    const s = ctx.rng() * track.length;
    const side = ctx.rng() < 0.5 ? -1 : 1;
    const width = 14 + ctx.rng() * 10;
    const depth = 12 + ctx.rng() * 8;
    const height = 22 + ctx.rng() * 46;
    const frontOffset = ctx.wallLat + 3.1 + ctx.rng() * 8.4;
    const neonColor = pick([0xff2f87, 0x16e0ff, 0xffd23f, 0xb06bff, 0x39ff9c, 0xff7a18], ctx.rng);
    const useNeon = ctx.rng() < 0.72;
    const name = pick(signNames, ctx.rng);
    const sign: BuildingSign | undefined =
      height > 29 && ctx.rng() < 0.68
        ? {
            text: name,
            background: '#090b16',
            foreground: '#f9f7ff',
            glow: cssHex(neonColor),
            hdr: signHdr,
            yFraction: 0.68 + ctx.rng() * 0.08,
          }
        : undefined;
    const building = addBuilding(ctx, {
      s,
      side,
      frontOffset,
      width,
      depth,
      height,
      color: pick(facadeColors, ctx.rng),
      roof: useNeon ? 'neon' : 'flat',
      neonColor,
      neonHdr,
      emissiveIntensity: ctx.wet ? 1.2 : 0.14,
      sign,
    });
    if (building) placed++;
  }

  const mountainColors = ctx.wet
    ? [0x2b2a4a, 0x3a3256, 0x242944, 0x463a5c]
    : [0x7e5e50, 0x6e5350, 0x8d6a55, 0x5d4a4a, 0x96735c];
  addHills(ctx, {
    count: 16,
    colors: mountainColors,
    minRadius: 80,
    maxRadius: 160,
    minHeight: 52,
    maxHeight: 120,
    radialSegments: 6,
    extraDistance: 250,
    hemisphere: false,
  });

  const palmGreen = ctx.wet
    ? [0x1f5a45, 0x2a6b4e, 0x387754]
    : [0x2d7a44, 0x3d8f4d, 0x246a3d, 0x519556];
  const explicitPalms: PalmSpot[] = [
    { s: 118, side: 1, offset: 5.2 },
    { s: 126, side: 1, offset: 7.4 },
    { s: 222, side: 1, offset: 5.2 },
    { s: 238, side: 1, offset: 5.2 },
    { s: 224, side: -1, offset: 5.2 },
    { s: -190, side: 1, offset: 5.2 },
    { s: -190, side: -1, offset: 5.2 },
    { s: 398, side: 1, offset: 5.4 },
  ];
  addPalms(ctx, {
    target: 62,
    colors: palmGreen,
    minScale: 0.85,
    maxScale: 1.5,
    explicit: explicitPalms,
  });
}

// ---------------------------------------------------------------------------
// Monaco — harbour, yachts, pastel hillside and the tunnel hotel
// ---------------------------------------------------------------------------

function addTunnelHotels(ctx: SceneryContext): void {
  const tunnel = ctx.track.tunnel;
  if (!tunnel) return;
  const { track } = ctx;
  const span = tunnel.endS - tunnel.startS;
  const innerSpan = Math.max(40, span - 10);
  const blocks = Math.max(2, Math.round(span / 42));
  const blockSpan = innerSpan / blocks;
  const halfTunnel = ctx.wallLat + 1.1;
  const hotelWidth = 28;
  const labels = ['AZUR PALACE', 'HOTEL LUMIERE', 'GRAND HOTEL', 'LE ROCHE'];
  const colors = ctx.wet
    ? [0xcab99f, 0xc99f87, 0xbe8b7d, 0xcfc094]
    : [0xead8b4, 0xe8b99a, 0xdd9f90, 0xecdfbc];
  const signHdr = ctx.wet ? 2.2 : 1.05;

  for (let i = 0; i < blocks; i++) {
    const sMid = tunnel.startS + 5 + (i + 0.5) * blockSpan;
    const frame = track.sampleAt(sMid);
    const yaw = yawForTangent(frame.tx, frame.tz);
    const root = new Group();
    root.position.set(frame.x, frame.y - 0.25, frame.z);
    root.rotation.y = yaw;

    const len = blockSpan - 0.85;
    const height = 22 + (i % 3) * 4 + ctx.rng() * 4;
    const facade = facadeTextures(i % 4);
    facade.map.anisotropy = ctx.anisotropy;
    facade.emissiveMap.anisotropy = ctx.anisotropy;
    const facadeMat = new MeshStandardMaterial({
      color: colors[i % colors.length] ?? 0xead8b4,
      map: facade.map,
      emissiveMap: facade.emissiveMap,
      emissive: new Color(0xffffff),
      emissiveIntensity: ctx.wet ? 1.3 : 0.13,
      roughness: ctx.wet ? 0.34 : 0.62,
      metalness: ctx.wet ? 0.26 : 0.1,
      envMapIntensity: ctx.wet ? 1 : 0.55,
    });
    const supportMat = new MeshStandardMaterial({
      color: ctx.wet ? 0xa99c8a : 0xd2c4ac,
      roughness: 0.85,
      metalness: 0.02,
    });

    // Side wings flanking the tunnel mouth, from ground to the hotel base.
    const supportWidth = hotelWidth / 2 - halfTunnel + 0.4;
    const supportCenter = halfTunnel + supportWidth / 2 - 0.2;
    for (const side of [-1, 1]) {
      const support = new Mesh(new BoxGeometry(supportWidth, 5.6, len), supportMat);
      support.position.set(side * supportCenter, 2.8, 0);
      support.castShadow = ctx.preset.shadows;
      support.receiveShadow = ctx.preset.shadows;
      root.add(support);
    }

    const baseY = 5.25;
    const body = new Mesh(facadeBoxGeometry(hotelWidth, height, len), facadeMat);
    body.position.set(0, baseY + height * 0.5, 0);
    body.castShadow = ctx.preset.shadows;
    root.add(body);

    const topY = baseY + height;
    const zincMat = new MeshStandardMaterial({
      color: ctx.wet ? 0x414957 : 0x6d7480,
      roughness: 0.5,
      metalness: 0.5,
      envMapIntensity: 0.7,
    });
    const roof = new Mesh(new BoxGeometry(hotelWidth + 1.1, 0.52, len + 1.0), zincMat);
    roof.position.set(0, topY + 0.26, 0);
    roof.castShadow = ctx.preset.shadows;
    root.add(roof);
    const roofRidge = new Mesh(
      new BoxGeometry(hotelWidth * 0.5, 1.1, len * 0.72),
      new MeshStandardMaterial({ color: 0x2e4a5d, roughness: 0.45, metalness: 0.5 }),
    );
    roofRidge.position.set(0, topY + 1.05, 0);
    root.add(roofRidge);

    // Rooftop lantern boxes.
    const lanternMat = new MeshBasicMaterial({
      color: new Color().setRGB(2.4, 1.8, 1.0),
      toneMapped: false,
    });
    for (const along of [-0.3, 0.3]) {
      const lantern = new Mesh(new BoxGeometry(hotelWidth * 0.36, 0.24, 0.34), lanternMat);
      lantern.position.set(0, topY + 1.62, len * along);
      root.add(lantern);
    }

    const label = labels[i % labels.length] ?? 'AZUR PALACE';
    const signWidth = Math.min(len * 0.62, 11.5);
    const signHeight = signWidth / 4;
    const signY = baseY + height * 0.66;
    const map = signTexture(label, '#171a20', '#fff1d2', '#ffbe63', {
      width: 768,
      height: 192,
    });
    map.anisotropy = ctx.anisotropy;
    const darkMat = new MeshStandardMaterial({ color: 0x15181f, roughness: 0.55, metalness: 0.4 });
    const signMat = new MeshBasicMaterial({
      map,
      transparent: true,
      toneMapped: false,
      color: new Color().setRGB(signHdr, signHdr, signHdr),
    });
    for (const side of [-1, 1]) {
      const backing = new Mesh(new BoxGeometry(0.22, signHeight + 0.36, signWidth + 0.36), darkMat);
      backing.position.set(side * (hotelWidth * 0.5 + 0.05), signY, 0);
      root.add(backing);
      const sign = new Mesh(new PlaneGeometry(signWidth, signHeight), signMat);
      sign.position.set(side * (hotelWidth * 0.5 + 0.18), signY, 0);
      sign.rotation.y = side * (Math.PI / 2);
      root.add(sign);
    }

    ctx.group.add(root);
    ctx.addOccupied(frame.x, frame.z, 22);
  }
}

function buildHarbor(ctx: SceneryContext): void {
  const { track } = ctx;
  const bounds = track.bounds;
  const spanX = bounds.maxX - bounds.minX;
  const spanZ = bounds.maxZ - bounds.minZ;
  const waterY = ctx.baseY + 0.12;
  const signHdr = ctx.wet ? 2.1 : 1.05;

  const seaMat = new MeshPhysicalMaterial({
    color: ctx.wet ? 0x1b3348 : 0x1c7ea9,
    roughness: ctx.wet ? 0.2 : 0.09,
    metalness: 0.32,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.55,
  });
  const sea = new Mesh(new PlaneGeometry(3600, 3600), seaMat);
  sea.rotation.x = -Math.PI / 2;
  sea.position.set((bounds.minX + bounds.maxX) / 2, waterY, (bounds.minZ + bounds.maxZ) / 2);
  ctx.group.add(sea);

  const style: StandStyle = {
    crowdColors: [0xd8262c, 0xf4efe6, 0x2557b8, 0xe8bf4a],
    roofColor: 0xeadfcc,
    fasciaColor: 0xd52b2f,
    concreteColor: 0xc4b9a7,
    labelBg: '#7c1418',
    labelFg: '#fff4e3',
    labelGlow: '#ffbf5e',
    darkSteel: 0x2f3338,
    baseBanner: { style: 'guardrail', accent: 0xd52b2f, accentAlt: 0xf2f0e9 },
  };
  const stands: StandSpec[] = [
    { s: -52, side: 1, length: 58, depth: 10, tiers: 5, label: 'MONACO', seed: 601 },
    { s: -96, side: -1, length: 38, depth: 8, tiers: 4, label: 'W1', seed: 602 },
    { s: 120, side: 1, length: 38, depth: 9, tiers: 4, label: 'AZUR', seed: 603 },
    {
      s: track.length * 0.42,
      side: 1,
      length: 34,
      depth: 8,
      tiers: 4,
      label: 'GRAND PRIX',
      seed: 604,
    },
  ];
  for (const spec of stands) addStand(ctx, spec, style);

  const flagSpots: readonly [number, 1 | -1][] = [
    [-78, 1],
    [-52, 1],
    [-26, 1],
    [6, 1],
    [36, 1],
    [66, 1],
    [-106, -1],
    [-84, -1],
    [20, -1],
    [60, -1],
  ];
  flagSpots.forEach(([s, side], index) => {
    addFlag(ctx, s, side, 'monaco', index * 0.85);
  });

  addTunnelHotels(ctx);

  const pastel = ctx.wet
    ? [0xd2c2a7, 0xd0a68e, 0xc69283, 0xd5c69b, 0xc39580, 0xcfaea7, 0xaeb79f, 0xdcd0bc]
    : [0xead9b8, 0xe7b89a, 0xdca08f, 0xead9a2, 0xd5a48c, 0xe3c0b9, 0xbcc6ad, 0xf1e5d0];
  const hotelNames = [
    'HOTEL AZUR',
    'CAFE LUMIERE',
    'GRAND HOTEL',
    'VISTA MARE',
    'LE ROCHE',
    'CASINO',
    'BELLE EPOQUE',
  ];
  const signGlows = ['#ffbf5e', '#ff9f5a', '#ffe2a8', '#ff7d9c', '#ffbf5e', '#ffd36a', '#ffb36b'];

  // Promenade row behind the start-line grandstands (hillside side).
  const promenadeS = [-208, -158, -110, -62, -16, 30, 76, 122, 168, 214, 260, 306, 352, 396];
  promenadeS.forEach((s, index) => {
    const height = 18 + ctx.rng() * 20;
    const width = 11 + ctx.rng() * 5;
    const depth = 11 + ctx.rng() * 3.5;
    const showSign = height > 24 && index % 2 === 0;
    addBuilding(ctx, {
      s,
      side: 1,
      frontOffset: ctx.wallLat + 18 + ctx.rng() * 3.5,
      width,
      depth,
      height,
      color: pastel[index % pastel.length] ?? 0xead9b8,
      variant: index % 4,
      roof: 'tile',
      emissiveIntensity: ctx.wet ? 1.1 : 0.12,
      sign: showSign
        ? {
            text: hotelNames[index % hotelNames.length] ?? 'HOTEL AZUR',
            background: '#1b1512',
            foreground: '#fff0d2',
            glow: signGlows[index % signGlows.length] ?? '#ffbf5e',
            hdr: signHdr,
            yFraction: 0.66,
          }
        : undefined,
    });
  });

  const harbor = {
    minX: bounds.minX + spanX * 0.17,
    maxX: bounds.maxX - spanX * 0.03,
    minZ: bounds.minZ + spanZ * 0.27,
    maxZ: bounds.maxZ - spanZ * 0.02,
  };
  const inHarbor = (x: number, z: number): boolean =>
    x > harbor.minX && x < harbor.maxX && z > harbor.minZ && z < harbor.maxZ;

  const tunnel = track.tunnel;
  const target = 12 + Math.round(42 * ctx.preset.sceneryFactor);
  let placed = 0;
  let attempts = 0;
  while (placed < target && attempts < target * 16) {
    attempts++;
    const s = ctx.rng() * track.length;
    if (
      s > track.length - 250 ||
      s < 390 ||
      (tunnel && s > tunnel.startS - 28 && s < tunnel.endS + 28)
    ) {
      if (ctx.rng() < 0.8) continue;
    }
    if (tunnel && s > tunnel.startS - 22 && s < tunnel.endS + 22) continue;
    const side = ctx.rng() < 0.5 ? -1 : 1;
    const width = 9 + ctx.rng() * 7;
    const depth = 9 + ctx.rng() * 6;
    const height = 14 + ctx.rng() * 24;
    const frontOffset = ctx.wallLat + 3.1 + ctx.rng() * 5.2;
    const frame = track.sampleAt(s);
    const centerDist = frontOffset + depth / 2;
    const cx = frame.x + frame.nx * side * centerDist;
    const cz = frame.z + frame.nz * side * centerDist;
    if (inHarbor(cx, cz)) continue;
    const showSign = height > 25 && ctx.rng() < 0.4;
    const color = pick(pastel, ctx.rng);
    const building = addBuilding(ctx, {
      s,
      side,
      frontOffset,
      width,
      depth,
      height,
      color,
      roof: 'tile',
      emissiveIntensity: ctx.wet ? 1.05 : 0.11,
      sign: showSign
        ? {
            text: pick(hotelNames, ctx.rng),
            background: '#1b1512',
            foreground: '#fff0d2',
            glow: pick(signGlows, ctx.rng),
            hdr: signHdr,
            yFraction: 0.64 + ctx.rng() * 0.1,
          }
        : undefined,
    });
    if (building) placed++;
  }

  // Hills rising behind the city.
  const hillColors = ctx.wet
    ? [0x384846, 0x43514b, 0x304143, 0x4d564d]
    : [0x5f7554, 0x6f815f, 0x506951, 0x7c8267, 0x8a8873];
  addHills(ctx, {
    count: 17,
    colors: hillColors,
    minRadius: 45,
    maxRadius: 88,
    minHeight: 24,
    maxHeight: 62,
    radialSegments: 12,
    extraDistance: 320,
    hemisphere: true,
  });

  // Yachts moored in the harbour basin.
  const accentColors = [0x1d3f6e, 0x9b1c24, 0x1f6c6a, 0xc9a24b, 0x2a4f8f];
  let yachts = 0;
  const moorings = [-18, 34, 86, 138, 190, 244];
  for (const s of moorings) {
    const frame = track.sampleAt(s);
    const offset = ctx.wallLat + 55 + ctx.rng() * 9;
    const lat = -offset;
    const x = frame.x + frame.nx * lat;
    const z = frame.z + frame.nz * lat;
    const length = 12 + ctx.rng() * 7;
    const radius = length * 0.46 + 2.5;
    const minClear = ctx.wallLat + 40;
    if (ctx.trackDistSq(x, z) < minClear * minClear) continue;
    if (ctx.rng() < 0.25) continue;
    ctx.addOccupied(x, z, radius + 2);
    addYacht(
      ctx,
      x,
      waterY + 0.06,
      z,
      length,
      yawForTangent(frame.tx, frame.tz) + (ctx.rng() - 0.5) * 0.55,
      {
        hullColor: 0xf4f0e7,
        accentColor: pick(accentColors, ctx.rng),
        lit: ctx.wet || ctx.rng() < 0.5,
        hdr: ctx.wet ? 2.0 : 1.2,
      },
    );
    yachts++;
  }
  let yachtAttempts = 0;
  while (yachts < 10 && yachtAttempts < 220) {
    yachtAttempts++;
    const x = harbor.minX + 28 + ctx.rng() * (harbor.maxX - harbor.minX - 56);
    const z = harbor.minZ + 28 + ctx.rng() * (harbor.maxZ - harbor.minZ - 56);
    const length = 11 + ctx.rng() * 11;
    const radius = length * 0.46 + 2.5;
    const minClear = ctx.wallLat + 39;
    if (ctx.trackDistSq(x, z) < minClear * minClear) continue;
    if (!ctx.isFree(x, z, radius + 2)) continue;
    addYacht(ctx, x, waterY + 0.06, z, length, ctx.rng() * Math.PI * 2, {
      hullColor: ctx.rng() < 0.85 ? 0xf4f0e7 : 0xe8dcc4,
      accentColor: pick(accentColors, ctx.rng),
      lit: ctx.wet || ctx.rng() < 0.35,
      hdr: ctx.wet ? 2.3 : 1.2,
    });
    ctx.addOccupied(x, z, radius + 2);
    yachts++;
  }

  const palmGreen = ctx.wet
    ? [0x25583f, 0x2f6747, 0x1f4e3b, 0x3b7350]
    : [0x2f7843, 0x3f8c4b, 0x286a3d, 0x549752];
  const explicitPalms: PalmSpot[] = [
    { s: -8, side: -1, offset: 6.8 },
    { s: 44, side: -1, offset: 6.8 },
    { s: 86, side: -1, offset: 6.8 },
    { s: 130, side: -1, offset: 6.8 },
    { s: 174, side: -1, offset: 6.8 },
    { s: 218, side: -1, offset: 6.8 },
    { s: 262, side: -1, offset: 6.8 },
    { s: 306, side: -1, offset: 6.8 },
    { s: 342, side: -1, offset: 6.8 },
    { s: -25, side: 1, offset: 5.2 },
    { s: 404, side: 1, offset: 5.4 },
    { s: 440, side: 1, offset: 5.4 },
  ];
  addPalms(ctx, {
    target: 36,
    colors: palmGreen,
    minScale: 0.72,
    maxScale: 1.1,
    explicit: explicitPalms,
  });
}

export function buildScenery(
  track: TrackRuntime,
  palette: AtmospherePalette,
  preset: GraphicsPreset,
): SceneryHandle {
  const ctx = createSceneryContext(track, palette, preset, seedForTrack(track));
  ctx.group.name = `scenery-${track.def.id}`;

  switch (track.def.theme.kind) {
    case 'park':
      buildPark(ctx);
      break;
    case 'strip':
      buildStrip(ctx);
      break;
    case 'harbor':
      buildHarbor(ctx);
      break;
  }

  return {
    group: ctx.group,
    update: (time: number) => updateScenery(ctx, time),
    dispose: () => disposeScenery(ctx),
  };
}
