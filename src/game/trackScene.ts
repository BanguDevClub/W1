import {
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  type Texture,
} from 'three';
import { FIELD_SIZE, type GraphicsPreset } from './config';
import {
  asphaltTexture,
  barrierTexture,
  checkerTexture,
  gantryBoardTexture,
  gridSlotTexture,
  kerbTexture,
  signTexture,
} from './textures';
import {
  buildGridSlots,
  type AtmospherePalette,
  type TrackFrame,
  type TrackRuntime,
  type TrackTheme,
} from './tracks';

export interface TrackSceneHandle {
  group: Group;
  setStartLights: (litCount: number) => void;
  dispose: () => void;
}

export function yawForTangent(tx: number, tz: number): number {
  return Math.atan2(-tx, -tz);
}

function ribbonGeometry(
  track: TrackRuntime,
  latA: number,
  latB: number,
  liftA: number,
  liftB: number,
  vTile: number,
): BufferGeometry {
  const n = track.count;
  const positions = new Float32Array((n + 1) * 6);
  const uvs = new Float32Array((n + 1) * 4);
  const indices: number[] = [];
  for (let i = 0; i <= n; i++) {
    const sample = track.samples[i % n];
    if (!sample) continue;
    const dist = i === n ? track.length : sample.dist;
    const ax = sample.x + sample.nx * latA;
    const az = sample.z + sample.nz * latA;
    const bx = sample.x + sample.nx * latB;
    const bz = sample.z + sample.nz * latB;
    positions[i * 6] = ax;
    positions[i * 6 + 1] = sample.y + liftA;
    positions[i * 6 + 2] = az;
    positions[i * 6 + 3] = bx;
    positions[i * 6 + 4] = sample.y + liftB;
    positions[i * 6 + 5] = bz;
    const v = dist / vTile;
    uvs[i * 4] = 0;
    uvs[i * 4 + 1] = v;
    uvs[i * 4 + 2] = 1;
    uvs[i * 4 + 3] = v;
  }
  for (let i = 0; i < n; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, c, b, b, c, d);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function wallGeometry(
  track: TrackRuntime,
  side: 1 | -1,
  latAbs: number,
  height: number,
  uTile: number,
  lift = 0,
): BufferGeometry {
  const n = track.count;
  const positions = new Float32Array((n + 1) * 6);
  const uvs = new Float32Array((n + 1) * 4);
  const indices: number[] = [];
  for (let i = 0; i <= n; i++) {
    const sample = track.samples[i % n];
    if (!sample) continue;
    const dist = i === n ? track.length : sample.dist;
    const lat = side * latAbs;
    const x = sample.x + sample.nx * lat;
    const z = sample.z + sample.nz * lat;
    positions[i * 6] = x;
    positions[i * 6 + 1] = sample.y + lift;
    positions[i * 6 + 2] = z;
    positions[i * 6 + 3] = x;
    positions[i * 6 + 4] = sample.y + lift + height;
    positions[i * 6 + 5] = z;
    const u = (side > 0 ? dist : track.length - dist) / uTile;
    uvs[i * 4] = u;
    uvs[i * 4 + 1] = 0;
    uvs[i * 4 + 2] = u;
    uvs[i * 4 + 3] = 1;
  }
  for (let i = 0; i < n; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

interface CrossSectionPoint {
  lat: number;
  height: number;
}

function tunnelShellGeometry(
  track: TrackRuntime,
  startIndex: number,
  endIndex: number,
  halfWidth: number,
): BufferGeometry {
  const cross: CrossSectionPoint[] = [
    { lat: -halfWidth, height: 0.05 },
    { lat: -halfWidth, height: 4.4 },
    { lat: -halfWidth * 0.72, height: 5.2 },
    { lat: halfWidth * 0.72, height: 5.2 },
    { lat: halfWidth, height: 4.4 },
    { lat: halfWidth, height: 0.05 },
  ];
  const span = Math.max(2, endIndex - startIndex);
  const positions: number[] = [];
  const indices: number[] = [];
  const rings = span + 1;
  const m = cross.length;
  for (let r = 0; r < rings; r++) {
    const idx = startIndex + Math.round((r / span) * (endIndex - startIndex));
    const sample = track.samples[((idx % track.count) + track.count) % track.count];
    if (!sample) continue;
    for (const point of cross) {
      positions.push(
        sample.x + sample.nx * point.lat,
        sample.y + point.height,
        sample.z + sample.nz * point.lat,
      );
    }
  }
  for (let r = 0; r < rings - 1; r++) {
    for (let j = 0; j < m - 1; j++) {
      const a = r * m + j;
      const b = a + 1;
      const c = (r + 1) * m + j;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function setTextureAnisotropy(texture: Texture, anisotropy: number): void {
  texture.anisotropy = anisotropy;
}

export function buildTrackScene(
  track: TrackRuntime,
  palette: AtmospherePalette,
  theme: TrackTheme,
  preset: GraphicsPreset,
): TrackSceneHandle {
  const group = new Group();
  group.name = 'track-scene';
  const wet = palette.rain;
  const halfWidth = track.def.halfWidth;
  const kerbWidth = 0.92;
  const wallLat = track.wallLat();
  const barrierLat = wallLat - 0.12;
  const barrierHeight = 1.12;
  const anisotropy = Math.max(1, preset.anisotropy);

  // --- Surfaces --------------------------------------------------------------
  const roadTex = asphaltTexture();
  setTextureAnisotropy(roadTex, anisotropy);
  const roadMaterial = new MeshPhysicalMaterial({
    map: roadTex,
    color: wet ? theme.roadWetTint : theme.roadTint,
    roughness: palette.roadRoughness,
    metalness: palette.roadMetalness,
    clearcoat: wet ? 1 : 0.1,
    clearcoatRoughness: wet ? 0.07 : 0.55,
    envMapIntensity: wet ? 1.35 : 0.3,
  });
  const road = new Mesh(
    ribbonGeometry(track, -halfWidth, halfWidth, 0.025, 0.025, 7),
    roadMaterial,
  );
  road.receiveShadow = preset.shadows;
  road.name = 'asphalt';
  group.add(road);

  const kerbTex = kerbTexture(theme.kerbA, theme.kerbB);
  setTextureAnisotropy(kerbTex, anisotropy);
  const kerbMaterial = new MeshStandardMaterial({
    map: kerbTex,
    roughness: wet ? 0.32 : 0.6,
    metalness: wet ? 0.1 : 0.02,
    envMapIntensity: wet ? 0.85 : 0.25,
  });
  const kerbV = 3.8;
  const kerbRight = new Mesh(
    ribbonGeometry(track, -halfWidth - kerbWidth, -halfWidth, 0.015, 0.04, kerbV),
    kerbMaterial,
  );
  const kerbLeft = new Mesh(
    ribbonGeometry(track, halfWidth, halfWidth + kerbWidth, 0.04, 0.015, kerbV),
    kerbMaterial,
  );
  kerbRight.receiveShadow = preset.shadows;
  kerbLeft.receiveShadow = preset.shadows;
  group.add(kerbRight, kerbLeft);

  const lineMaterial = new MeshStandardMaterial({
    color: 0xf2eee4,
    roughness: wet ? 0.3 : 0.62,
    metalness: wet ? 0.08 : 0.01,
    envMapIntensity: wet ? 0.8 : 0.2,
  });
  const lineWidth = 0.16;
  const lineRight = new Mesh(
    ribbonGeometry(track, -halfWidth + 0.04, -halfWidth + 0.04 + lineWidth, 0.046, 0.046, 8),
    lineMaterial,
  );
  const lineLeft = new Mesh(
    ribbonGeometry(track, halfWidth - 0.04 - lineWidth, halfWidth - 0.04, 0.046, 0.046, 8),
    lineMaterial,
  );
  group.add(lineRight, lineLeft);

  const runoffMaterial = new MeshStandardMaterial({
    color: wet ? theme.runoffWet : theme.runoff,
    roughness: wet ? 0.3 : 0.9,
    metalness: wet ? 0.1 : 0,
    envMapIntensity: wet ? 0.75 : 0.15,
  });
  const runoffRight = new Mesh(
    ribbonGeometry(track, -wallLat, -halfWidth - kerbWidth, 0.0, 0.012, 9),
    runoffMaterial,
  );
  const runoffLeft = new Mesh(
    ribbonGeometry(track, halfWidth + kerbWidth, wallLat, 0.012, 0.0, 9),
    runoffMaterial,
  );
  runoffRight.receiveShadow = preset.shadows;
  runoffLeft.receiveShadow = preset.shadows;
  group.add(runoffRight, runoffLeft);

  // Decorative painted runoff band for park and harbor circuits.
  if (theme.kind !== 'strip' && preset.detail >= 1) {
    const accentMat = new MeshStandardMaterial({
      color: theme.accent,
      roughness: wet ? 0.32 : 0.82,
      metalness: wet ? 0.08 : 0,
      envMapIntensity: wet ? 0.6 : 0.12,
    });
    const accentMat2 = new MeshStandardMaterial({
      color: theme.accentAlt,
      roughness: wet ? 0.32 : 0.82,
      metalness: wet ? 0.08 : 0,
      envMapIntensity: wet ? 0.6 : 0.12,
    });
    const inner = halfWidth + kerbWidth + 0.45;
    const outer = Math.min(wallLat - 0.15, inner + 1.15);
    if (outer - inner > 0.25) {
      const bandGeo = ribbonGeometry(track, -outer, -inner, 0.018, 0.018, 20);
      const band = new Mesh(bandGeo, accentMat);
      const bandInnerGeo = ribbonGeometry(track, -outer + 0.35, -outer + 0.68, 0.02, 0.02, 20);
      const bandInner = new Mesh(bandInnerGeo, accentMat2);
      const bandLeftGeo = ribbonGeometry(track, inner, outer, 0.018, 0.018, 20);
      const bandLeft = new Mesh(bandLeftGeo, accentMat);
      const bandLeftInnerGeo = ribbonGeometry(track, outer - 0.68, outer - 0.35, 0.02, 0.02, 20);
      const bandLeftInner = new Mesh(bandLeftInnerGeo, accentMat2);
      group.add(band, bandInner, bandLeft, bandLeftInner);
    }
  }

  // --- Embankment skirt ------------------------------------------------------
  const skirtMaterial = new MeshStandardMaterial({
    color: wet ? theme.groundWet : theme.ground,
    roughness: wet ? 0.76 : 0.96,
    metalness: 0,
    envMapIntensity: 0.12,
  });
  const skirtWidth = 34;
  const skirtDrop = theme.kind === 'harbor' ? 2.6 : 2.0;
  const skirtRight = new Mesh(
    ribbonGeometry(track, -(wallLat + skirtWidth), -(wallLat + 0.25), -skirtDrop, 0.02, 18),
    skirtMaterial,
  );
  const skirtLeft = new Mesh(
    ribbonGeometry(track, wallLat + 0.25, wallLat + skirtWidth, 0.02, -skirtDrop, 18),
    skirtMaterial,
  );
  skirtRight.receiveShadow = preset.shadows;
  skirtLeft.receiveShadow = preset.shadows;
  group.add(skirtRight, skirtLeft);

  // --- Barriers --------------------------------------------------------------
  const barrierTex = barrierTexture(theme.barrierStyle, theme.accent, theme.accentAlt);
  setTextureAnisotropy(barrierTex, anisotropy);
  const barrierMaterial =
    theme.barrierStyle === 'neon'
      ? new MeshStandardMaterial({
          map: barrierTex,
          emissiveMap: barrierTex,
          emissive: new Color(0xffffff),
          emissiveIntensity: wet ? 2.1 : 0.55,
          roughness: wet ? 0.28 : 0.52,
          metalness: wet ? 0.3 : 0.18,
          envMapIntensity: 0.7,
          side: DoubleSide,
        })
      : new MeshStandardMaterial({
          map: barrierTex,
          roughness: wet ? 0.34 : 0.68,
          metalness: theme.barrierStyle === 'guardrail' ? 0.55 : 0.06,
          envMapIntensity: wet ? 0.8 : 0.25,
          side: DoubleSide,
        });
  const wallRight = new Mesh(
    wallGeometry(track, -1, barrierLat, barrierHeight, 12),
    barrierMaterial,
  );
  const wallLeft = new Mesh(wallGeometry(track, 1, barrierLat, barrierHeight, 12), barrierMaterial);
  wallRight.castShadow = preset.shadows;
  wallRight.receiveShadow = preset.shadows;
  wallLeft.castShadow = preset.shadows;
  wallLeft.receiveShadow = preset.shadows;
  group.add(wallRight, wallLeft);

  const capMaterial = new MeshStandardMaterial({
    color: theme.barrierStyle === 'neon' ? theme.accent : 0x6e747c,
    roughness: 0.4,
    metalness: 0.55,
    emissive: theme.barrierStyle === 'neon' ? new Color(theme.accent) : new Color(0x000000),
    emissiveIntensity: theme.barrierStyle === 'neon' && wet ? 1.8 : 0,
    envMapIntensity: 0.8,
  });
  const capWidth = 0.1;
  const capRight = new Mesh(
    ribbonGeometry(
      track,
      -barrierLat - capWidth,
      -barrierLat + capWidth,
      barrierHeight + 0.005,
      barrierHeight + 0.005,
      8,
    ),
    capMaterial,
  );
  const capLeft = new Mesh(
    ribbonGeometry(
      track,
      barrierLat - capWidth,
      barrierLat + capWidth,
      barrierHeight + 0.005,
      barrierHeight + 0.005,
      8,
    ),
    capMaterial,
  );
  group.add(capRight, capLeft);

  // --- Start / finish line & grid markings ----------------------------------
  const startFrame = track.sampleAt(0);
  const startGroup = new Group();
  startGroup.position.set(startFrame.x, startFrame.y, startFrame.z);
  startGroup.rotation.y = yawForTangent(startFrame.tx, startFrame.tz);
  const startPlane = new Mesh(
    new PlaneGeometry(halfWidth * 2, 3.6),
    new MeshBasicMaterial({
      map: checkerTexture(),
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
  );
  startPlane.rotation.x = -Math.PI / 2;
  startPlane.position.y = 0.055;
  startPlane.receiveShadow = false;
  startGroup.add(startPlane);
  group.add(startGroup);

  if (preset.detail >= 1) {
    const slotMaterial = new MeshBasicMaterial({
      map: gridSlotTexture(),
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    const slotGeo = new PlaneGeometry(2.15, 1.05);
    const slots = buildGridSlots(track, FIELD_SIZE);
    for (const gridSlot of slots) {
      const frame = track.sampleAt(gridSlot.d);
      const slot = new Group();
      slot.position.set(
        frame.x + frame.nx * gridSlot.lat,
        frame.y + 0.062,
        frame.z + frame.nz * gridSlot.lat,
      );
      slot.rotation.y = yawForTangent(frame.tx, frame.tz);
      const plane = new Mesh(slotGeo, slotMaterial);
      plane.rotation.x = -Math.PI / 2;
      plane.position.z = -1.55;
      slot.add(plane);
      group.add(slot);
    }
  }

  // --- Start gantry ----------------------------------------------------------
  const gantry = buildGantry(track, startFrame, anisotropy);
  group.add(gantry.group);

  // --- Tunnel (Monaco) -------------------------------------------------------
  if (track.tunnel) {
    const tunnel = buildTunnel(
      track,
      track.tunnel.startIndex,
      track.tunnel.endIndex,
      wallLat,
      preset,
      anisotropy,
    );
    group.add(tunnel);
  }

  const startLightMaterials = gantry.lightMaterials;
  let lastLit = -1;
  const setStartLights = (litCount: number) => {
    const clamped = Math.max(0, Math.min(startLightMaterials.length, litCount));
    if (clamped === lastLit) return;
    lastLit = clamped;
    startLightMaterials.forEach((material, index) => {
      if (index < clamped) material.color.setRGB(5.5, 0.24, 0.1);
      else material.color.setRGB(0.07, 0.014, 0.012);
    });
  };
  setStartLights(0);

  return {
    group,
    setStartLights,
    dispose: () => {
      disposeGroup(group);
    },
  };
}

interface GantryHandle {
  group: Group;
  lightMaterials: MeshBasicMaterial[];
}

function buildGantry(track: TrackRuntime, frame: TrackFrame, anisotropy: number): GantryHandle {
  const group = new Group();
  group.name = 'start-gantry';
  group.position.set(frame.x, frame.y, frame.z);
  group.rotation.y = yawForTangent(frame.tx, frame.tz);

  const postX = track.wallLat() + 1.15;
  const steel = new MeshStandardMaterial({
    color: 0x1a1e26,
    roughness: 0.42,
    metalness: 0.72,
    envMapIntensity: 0.8,
  });
  const steelLight = new MeshStandardMaterial({
    color: 0x343a45,
    roughness: 0.36,
    metalness: 0.65,
    envMapIntensity: 0.8,
  });
  const span = postX * 2 + 1.0;

  const postGeo = new BoxGeometry(0.44, 8.6, 0.44);
  for (const side of [-1, 1]) {
    const post = new Mesh(postGeo, steel);
    post.position.set(side * postX, 4.1, 0);
    post.castShadow = true;
    group.add(post);
    const footer = new Mesh(new BoxGeometry(0.9, 0.35, 0.9), steelLight);
    footer.position.set(side * postX, 0.12, 0);
    group.add(footer);
    // Diagonal bracing
    const brace = new Mesh(new BoxGeometry(0.11, 3.4, 0.11), steelLight);
    brace.position.set(side * (postX + 0.55), 4.6, 0);
    brace.rotation.z = side * 0.32;
    group.add(brace);
  }

  const topBeam = new Mesh(new BoxGeometry(span, 0.46, 0.52), steel);
  topBeam.position.set(0, 8.35, 0);
  topBeam.castShadow = true;
  group.add(topBeam);

  const midBeam = new Mesh(new BoxGeometry(span, 0.3, 0.4), steelLight);
  midBeam.position.set(0, 6.1, 0.06);
  group.add(midBeam);

  // Sign board
  const boardTexture = gantryBoardTexture();
  setTextureAnisotropy(boardTexture, anisotropy);
  const boardBacking = new Mesh(
    new BoxGeometry(7.7, 1.52, 0.18),
    new MeshStandardMaterial({ color: 0x0b0d11, roughness: 0.5, metalness: 0.45 }),
  );
  boardBacking.position.set(0, 7.2, 0.25);
  boardBacking.castShadow = true;
  group.add(boardBacking);

  const boardMaterial = new MeshBasicMaterial({ map: boardTexture, toneMapped: true });
  const board = new Mesh(new PlaneGeometry(7.5, 1.32), boardMaterial);
  board.position.set(0, 7.2, 0.345);
  group.add(board);
  const backBoard = new Mesh(new PlaneGeometry(7.5, 1.32), boardMaterial);
  backBoard.position.set(0, 7.2, 0.155);
  backBoard.rotation.y = Math.PI;
  group.add(backBoard);

  // Light pods
  const lightPod = new Mesh(new BoxGeometry(4.9, 0.72, 0.34), steel);
  lightPod.position.set(0, 6.1, 0.3);
  lightPod.castShadow = true;
  group.add(lightPod);

  const lightHousingGeo = new BoxGeometry(0.66, 0.56, 0.2);
  const lightGeo = new CircleGeometry(0.21, 24);
  const lightMaterials: MeshBasicMaterial[] = [];
  for (let i = 0; i < 5; i++) {
    const x = (i - 2) * 0.86;
    const housing = new Mesh(
      lightHousingGeo,
      new MeshStandardMaterial({ color: 0x08090b, roughness: 0.6 }),
    );
    housing.position.set(x, 6.1, 0.48);
    group.add(housing);

    const material = new MeshBasicMaterial({ color: 0x100303, toneMapped: false });
    lightMaterials.push(material);
    const light = new Mesh(lightGeo, material);
    light.position.set(x, 6.1, 0.585);
    group.add(light);
  }

  // Small yellow LED strips under the board for depth.
  const ledMat = new MeshBasicMaterial({
    color: new Color().setRGB(1.8, 1.3, 0.35),
    toneMapped: false,
  });
  for (const side of [-1, 1]) {
    const led = new Mesh(new BoxGeometry(0.4, 0.07, 0.06), ledMat);
    led.position.set(side * 3.05, 6.62, 0.4);
    group.add(led);
  }

  return { group, lightMaterials };
}

function buildTunnel(
  track: TrackRuntime,
  startIndex: number,
  endIndex: number,
  wallLat: number,
  preset: GraphicsPreset,
  anisotropy: number,
): Group {
  const tunnelGroup = new Group();
  tunnelGroup.name = 'tunnel';
  const halfWidth = wallLat + 1.1;
  const shell = new Mesh(
    tunnelShellGeometry(track, startIndex, endIndex, halfWidth),
    new MeshStandardMaterial({
      color: 0x343941,
      roughness: 0.86,
      metalness: 0.06,
      side: DoubleSide,
    }),
  );
  shell.receiveShadow = false;
  tunnelGroup.add(shell);

  // Warm ceiling light strips.
  const lightMat = new MeshBasicMaterial({
    color: new Color().setRGB(3.6, 2.65, 1.55),
    toneMapped: false,
  });
  const lightGeo = new BoxGeometry(0.34, 0.06, 2.1);
  const startS = startIndex * track.ds;
  const endS = endIndex * track.ds;
  const lightCount = Math.max(6, Math.round((endS - startS) / 16));
  for (let i = 0; i < lightCount; i++) {
    const s = startS + ((i + 0.5) / lightCount) * (endS - startS);
    const frame = track.sampleAt(s);
    for (const lat of [-halfWidth * 0.34, halfWidth * 0.34]) {
      const strip = new Mesh(lightGeo, lightMat);
      strip.position.set(frame.x + frame.nx * lat, frame.y + 5.06, frame.z + frame.nz * lat);
      strip.rotation.y = yawForTangent(frame.tx, frame.tz);
      tunnelGroup.add(strip);
    }
  }

  if (preset.detail >= 2) {
    for (const fraction of [0.28, 0.72]) {
      const s = startS + (endS - startS) * fraction;
      const frame = track.sampleAt(s);
      const light = new PointLight(0xffd7a0, 115, 48, 2);
      light.position.set(frame.x, frame.y + 4.2, frame.z);
      tunnelGroup.add(light);
    }
  }

  const facadeMat = new MeshStandardMaterial({
    color: 0xa69c8d,
    roughness: 0.88,
    metalness: 0.02,
  });
  const facadeTrim = new MeshStandardMaterial({
    color: 0x5d564d,
    roughness: 0.8,
    metalness: 0.05,
  });
  const facadeLight = new MeshBasicMaterial({
    color: new Color().setRGB(2.4, 1.9, 1.1),
    toneMapped: false,
  });

  for (const [index, entry] of [[startIndex, true] as const, [endIndex, false] as const]) {
    const frame = track.sampleAt(index * track.ds);
    const portal = new Group();
    portal.position.set(frame.x, frame.y, frame.z);
    portal.rotation.y = yawForTangent(frame.tx, frame.tz);

    const openingHeight = 4.45;
    const facadeWidth = halfWidth * 2 + 13;
    const pierWidth = (facadeWidth - halfWidth * 2) / 2;
    const totalHeight = 10.4;
    const depth = 1.8;
    for (const side of [-1, 1]) {
      const pier = new Mesh(new BoxGeometry(pierWidth, totalHeight, depth), facadeMat);
      pier.position.set(side * (halfWidth + pierWidth / 2), totalHeight / 2, 0);
      pier.castShadow = preset.shadows;
      pier.receiveShadow = true;
      portal.add(pier);
    }
    const lintel = new Mesh(
      new BoxGeometry(halfWidth * 2, totalHeight - openingHeight, depth),
      facadeMat,
    );
    lintel.position.set(0, openingHeight + (totalHeight - openingHeight) / 2, 0);
    lintel.castShadow = preset.shadows;
    lintel.receiveShadow = true;
    portal.add(lintel);

    // Stone trim and glowing lintel strip facing approaching traffic.
    const faceZ = entry ? depth / 2 + 0.02 : -depth / 2 - 0.02;
    const faceRot = entry ? 0 : Math.PI;
    const trim = new Mesh(new BoxGeometry(halfWidth * 2 + 0.4, 0.3, 0.22), facadeTrim);
    trim.position.set(0, openingHeight + 0.05, entry ? depth / 2 + 0.03 : -depth / 2 - 0.03);
    portal.add(trim);

    const glow = new Mesh(new BoxGeometry(halfWidth * 2 - 1.2, 0.12, 0.08), facadeLight);
    glow.position.set(0, openingHeight + 0.36, entry ? depth / 2 + 0.16 : -depth / 2 - 0.16);
    portal.add(glow);

    const signTex = signTexture(entry ? 'TUNNEL' : 'MONACO', '#16181d', '#f3e5c2', '#ffbf5e', {
      width: 640,
      height: 150,
      sub: 'W1 HARBOUR CIRCUIT',
    });
    setTextureAnisotropy(signTex, anisotropy);
    const sign = new Mesh(
      new PlaneGeometry(5.4, 1.28),
      new MeshBasicMaterial({ map: signTex, toneMapped: true }),
    );
    sign.position.set(0, 7.75, faceZ);
    sign.rotation.y = faceRot;
    portal.add(sign);

    // Decorative windows on the facade.
    const windowMat = new MeshBasicMaterial({
      color: new Color().setRGB(2.4, 1.7, 0.85),
      toneMapped: false,
    });
    for (let w = 0; w < 4; w++) {
      for (const side of [-1, 1]) {
        const win = new Mesh(new BoxGeometry(0.55, 0.8, 0.06), windowMat);
        win.position.set(
          side * (halfWidth + 2.0 + w * 1.55),
          6.6 + (w % 2) * 1.4,
          entry ? depth / 2 + 0.05 : -depth / 2 - 0.05,
        );
        portal.add(win);
      }
    }
    tunnelGroup.add(portal);
  }

  return tunnelGroup;
}

export function disposeGroup(root: Group): void {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<MeshStandardMaterial | MeshPhysicalMaterial | MeshBasicMaterial>();
  root.traverse((object) => {
    if (object instanceof Mesh) {
      geometries.add(object.geometry);
      const mat = object.material;
      if (Array.isArray(mat)) {
        for (const entry of mat) materials.add(entry as MeshStandardMaterial);
      } else {
        materials.add(mat as MeshStandardMaterial);
      }
    }
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
}
