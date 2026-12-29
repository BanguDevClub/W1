import {
  BoxGeometry,
  BufferGeometry,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import type { DriverSpec } from './config';

export interface WheelVisual {
  pivot: Group;
  spinner: Group;
  front: boolean;
  radius: number;
}

export interface CarModelHandle {
  root: Group;
  bodyPivot: Group;
  wheels: WheelVisual[];
  frontWing: Group;
  rearWing: Group;
  rainLight: Mesh;
  rainLightMat: MeshBasicMaterial;
  tyreBandMats: MeshStandardMaterial[];
  setTyreColor: (color: string) => void;
}

interface LoftStation {
  z: number;
  rx: number;
  ry: number;
  cy: number;
}

function loftGeometry(stations: readonly LoftStation[], segments = 14): BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const power = 0.78;

  for (const station of stations) {
    for (let j = 0; j < segments; j++) {
      const angle = (j / segments) * Math.PI * 2;
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      const x = Math.sign(c) * Math.abs(c) ** power * station.rx;
      const y = station.cy + Math.sign(s) * Math.abs(s) ** power * station.ry;
      positions.push(x, y, station.z);
    }
  }

  for (let i = 0; i < stations.length - 1; i++) {
    for (let j = 0; j < segments; j++) {
      const next = (j + 1) % segments;
      const a = i * segments + j;
      const b = i * segments + next;
      const c = (i + 1) * segments + j;
      const d = (i + 1) * segments + next;
      indices.push(a, b, c, b, d, c);
    }
  }

  const first = stations[0];
  const last = stations[stations.length - 1];
  if (first) {
    const centerIndex = positions.length / 3;
    positions.push(0, first.cy, first.z);
    for (let j = 0; j < segments; j++) {
      const next = (j + 1) % segments;
      indices.push(centerIndex, next, j);
    }
  }
  if (last) {
    const centerIndex = positions.length / 3;
    positions.push(0, last.cy, last.z);
    const base = (stations.length - 1) * segments;
    for (let j = 0; j < segments; j++) {
      const next = (j + 1) % segments;
      indices.push(centerIndex, base + j, base + next);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

const GEO = {
  nose: loftGeometry([
    { z: -2.88, rx: 0.04, ry: 0.03, cy: 0.3 },
    { z: -2.62, rx: 0.085, ry: 0.06, cy: 0.32 },
    { z: -2.3, rx: 0.135, ry: 0.095, cy: 0.355 },
  ]),
  monocoque: loftGeometry([
    { z: -2.3, rx: 0.135, ry: 0.095, cy: 0.355 },
    { z: -1.85, rx: 0.19, ry: 0.13, cy: 0.39 },
    { z: -1.35, rx: 0.28, ry: 0.19, cy: 0.44 },
    { z: -0.9, rx: 0.38, ry: 0.24, cy: 0.47 },
    { z: -0.35, rx: 0.45, ry: 0.3, cy: 0.5 },
    { z: 0.25, rx: 0.48, ry: 0.32, cy: 0.5 },
    { z: 0.8, rx: 0.42, ry: 0.29, cy: 0.49 },
    { z: 1.35, rx: 0.28, ry: 0.23, cy: 0.47 },
    { z: 1.85, rx: 0.16, ry: 0.14, cy: 0.45 },
    { z: 2.3, rx: 0.065, ry: 0.06, cy: 0.44 },
  ]),
  engineCover: loftGeometry([
    { z: 0.2, rx: 0.21, ry: 0.33, cy: 0.65 },
    { z: 0.55, rx: 0.25, ry: 0.31, cy: 0.66 },
    { z: 1.05, rx: 0.22, ry: 0.24, cy: 0.62 },
    { z: 1.55, rx: 0.14, ry: 0.17, cy: 0.57 },
    { z: 2.05, rx: 0.07, ry: 0.095, cy: 0.51 },
    { z: 2.36, rx: 0.03, ry: 0.045, cy: 0.48 },
  ]),
  sidepod: new CapsuleGeometry(0.255, 1.46, 5, 14).rotateX(Math.PI / 2),
  floor: new BoxGeometry(1.5, 0.05, 3.55),
  floorEdge: new BoxGeometry(0.13, 0.08, 2.9),
  cockpit: new SphereGeometry(0.5, 18, 10),
  helmet: new SphereGeometry(0.175, 18, 12),
  visor: new BoxGeometry(0.25, 0.065, 0.07),
  haloRing: new TorusGeometry(0.31, 0.03, 8, 36).rotateX(Math.PI / 2),
  haloPillar: new CylinderGeometry(0.034, 0.042, 0.44, 8),
  frontWingMain: new BoxGeometry(1.96, 0.045, 0.42),
  frontWingFlap: new BoxGeometry(1.78, 0.034, 0.23),
  frontWingPlate: new BoxGeometry(0.055, 0.27, 0.56),
  rearWingMain: new BoxGeometry(1.16, 0.055, 0.42),
  rearWingFlap: new BoxGeometry(1.08, 0.04, 0.23),
  rearWingPlate: new BoxGeometry(0.055, 0.57, 0.52),
  rearPylon: new BoxGeometry(0.055, 0.58, 0.14),
  rainLight: new BoxGeometry(0.1, 0.1, 0.045),
  diffuser: new BoxGeometry(1.25, 0.1, 0.44),
  sideInlet: new BoxGeometry(0.36, 0.25, 0.16),
  sideStripe: new BoxGeometry(0.018, 0.085, 1.42),
  sharkFin: new BoxGeometry(0.032, 0.2, 1.02),
  airbox: new BoxGeometry(0.2, 0.2, 0.14),
  tcam: new BoxGeometry(0.16, 0.055, 0.16),
  bargeboard: new BoxGeometry(0.04, 0.19, 0.44),
  mirror: new BoxGeometry(0.15, 0.085, 0.055),
  mirrorStalk: new CylinderGeometry(0.014, 0.018, 0.24, 6),
  tire: new TorusGeometry(0.25, 0.122, 10, 26).rotateY(Math.PI / 2),
  rim: new CylinderGeometry(0.225, 0.225, 0.25, 22).rotateZ(Math.PI / 2),
  hub: new CylinderGeometry(0.062, 0.062, 0.31, 10).rotateZ(Math.PI / 2),
  tyreBand: new TorusGeometry(0.268, 0.009, 6, 26).rotateY(Math.PI / 2),
  strut: new CylinderGeometry(0.022, 0.022, 1, 6),
};

function shadow(mesh: Mesh, cast = true, receive = false): Mesh {
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}

function addBox(
  parent: Group,
  material: MeshStandardMaterial | MeshPhysicalMaterial | MeshBasicMaterial,
  geometry: BufferGeometry,
  x: number,
  y: number,
  z: number,
  rotationX = 0,
  rotationY = 0,
  rotationZ = 0,
): Mesh {
  const mesh = shadow(new Mesh(geometry, material));
  mesh.position.set(x, y, z);
  mesh.rotation.set(rotationX, rotationY, rotationZ);
  parent.add(mesh);
  return mesh;
}

function addStrut(parent: Group, material: MeshStandardMaterial, from: Vector3, to: Vector3): void {
  const mesh = shadow(new Mesh(GEO.strut, material), true, false);
  const direction = new Vector3().subVectors(to, from);
  const length = direction.length();
  mesh.position.copy(from).addScaledVector(direction, 0.5);
  mesh.scale.set(1, length, 1);
  mesh.quaternion.copy(
    new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize()),
  );
  parent.add(mesh);
}

export function createCarModel(driver: DriverSpec, tyreColor = '#ffd43b'): CarModelHandle {
  const root = new Group();
  root.name = `car-${driver.id}`;
  const bodyPivot = new Group();
  bodyPivot.name = 'body';
  root.add(bodyPivot);

  const paintPrimary = new MeshPhysicalMaterial({
    color: new Color(driver.primary),
    roughness: 0.28,
    metalness: 0.3,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.25,
  });
  const paintSecondary = new MeshPhysicalMaterial({
    color: new Color(driver.secondary),
    roughness: 0.32,
    metalness: 0.24,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.1,
  });
  const accentMat = new MeshStandardMaterial({
    color: new Color(driver.accent),
    roughness: 0.38,
    metalness: 0.3,
    envMapIntensity: 1.05,
  });
  const carbon = new MeshStandardMaterial({
    color: 0x111318,
    roughness: 0.5,
    metalness: 0.26,
    envMapIntensity: 0.8,
  });
  const matte = new MeshStandardMaterial({ color: 0x050607, roughness: 0.9 });
  const rubber = new MeshStandardMaterial({ color: 0x0e0f11, roughness: 0.86 });
  const visor = new MeshPhysicalMaterial({
    color: 0x070b12,
    roughness: 0.08,
    metalness: 0.85,
    clearcoat: 1,
    envMapIntensity: 1.5,
  });
  const tyreBandMat = new MeshStandardMaterial({
    color: new Color(tyreColor),
    roughness: 0.5,
    metalness: 0.08,
  });
  const rainLightMat = new MeshBasicMaterial({ color: 0xff2418, toneMapped: false });

  // --- Floor & aero furniture ------------------------------------------------
  addBox(bodyPivot, carbon, GEO.floor, 0, 0.145, -0.08);
  addBox(bodyPivot, carbon, GEO.floorEdge, 0.79, 0.19, -0.12);
  addBox(bodyPivot, carbon, GEO.floorEdge, -0.79, 0.19, -0.12);
  addBox(bodyPivot, carbon, GEO.diffuser, 0, 0.21, 1.84, -0.38);
  addBox(bodyPivot, carbon, GEO.bargeboard, 0.74, 0.3, -0.85, 0, 0.18, 0);
  addBox(bodyPivot, carbon, GEO.bargeboard, -0.74, 0.3, -0.85, 0, -0.18, 0);

  // --- Monocoque & nose ------------------------------------------------------
  bodyPivot.add(shadow(new Mesh(GEO.monocoque, paintPrimary)));
  bodyPivot.add(shadow(new Mesh(GEO.nose, paintSecondary)));

  // Nose accent stripes
  addBox(bodyPivot, accentMat, new BoxGeometry(0.022, 0.035, 0.86), 0, 0.43, -2.0, -0.04);
  addBox(bodyPivot, carbon, new BoxGeometry(0.16, 0.045, 0.28), 0, 0.255, -2.64);

  // --- Sidepods --------------------------------------------------------------
  for (const side of [-1, 1]) {
    const pod = shadow(new Mesh(GEO.sidepod, paintPrimary));
    pod.position.set(side * 0.63, 0.435, 0.42);
    pod.scale.set(1, 0.76, 1);
    bodyPivot.add(pod);

    addBox(bodyPivot, matte, GEO.sideInlet, side * 0.63, 0.47, -0.54);
    addBox(bodyPivot, accentMat, new BoxGeometry(0.37, 0.035, 0.04), side * 0.63, 0.61, -0.61);
    addBox(bodyPivot, paintSecondary, GEO.sideStripe, side * 0.885, 0.46, 0.42);
  }

  // --- Engine cover, airbox & fin --------------------------------------------
  bodyPivot.add(shadow(new Mesh(GEO.engineCover, paintPrimary)));
  addBox(bodyPivot, matte, GEO.airbox, 0, 0.9, 0.25, -0.14);
  addBox(bodyPivot, paintSecondary, GEO.sharkFin, 0, 0.87, 1.34, 0.09);
  addBox(bodyPivot, accentMat, new BoxGeometry(0.036, 0.055, 0.98), 0, 0.975, 1.34, 0.09);
  addBox(bodyPivot, matte, GEO.tcam, 0, 1.075, 0.36);
  addBox(bodyPivot, accentMat, new BoxGeometry(0.1, 0.02, 0.03), 0, 1.11, 0.36);

  // --- Cockpit, driver & halo ------------------------------------------------
  const cockpit = shadow(new Mesh(GEO.cockpit, matte), false);
  cockpit.position.set(0, 0.74, -0.28);
  cockpit.scale.set(0.68, 0.28, 1.34);
  bodyPivot.add(cockpit);

  const helmetMat = new MeshPhysicalMaterial({
    color: new Color(driver.secondary),
    roughness: 0.24,
    metalness: 0.35,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.3,
  });
  const helmet = shadow(new Mesh(GEO.helmet, helmetMat));
  helmet.position.set(0, 0.84, -0.24);
  helmet.scale.set(1, 1, 1.06);
  bodyPivot.add(helmet);
  const helmetStripe = shadow(new Mesh(new TorusGeometry(0.171, 0.017, 6, 22), accentMat));
  helmetStripe.rotation.y = Math.PI / 2;
  helmetStripe.position.set(0, 0.84, -0.24);
  helmetStripe.scale.set(1, 1, 1.02);
  bodyPivot.add(helmetStripe);
  addBox(bodyPivot, visor, GEO.visor, 0, 0.865, -0.405, -0.12);

  const halo = shadow(new Mesh(GEO.haloRing, carbon));
  halo.position.set(0, 0.92, -0.26);
  halo.scale.set(1, 1, 1.25);
  bodyPivot.add(halo);
  const haloPillar = shadow(new Mesh(GEO.haloPillar, carbon));
  haloPillar.position.set(0, 0.75, -0.86);
  haloPillar.rotation.x = 0.68;
  bodyPivot.add(haloPillar);

  // Mirrors
  for (const side of [-1, 1]) {
    const stalk = shadow(new Mesh(GEO.mirrorStalk, carbon));
    stalk.position.set(side * 0.53, 0.72, -0.44);
    stalk.rotation.z = side * -0.95;
    bodyPivot.add(stalk);
    addBox(bodyPivot, paintSecondary, GEO.mirror, side * 0.66, 0.77, -0.46, 0, side * -0.15, 0);
  }

  // --- Front wing ------------------------------------------------------------
  const frontWing = new Group();
  frontWing.name = 'frontWing';
  addBox(frontWing, paintPrimary, GEO.frontWingMain, 0, 0.165, -2.55, 0.06);
  addBox(frontWing, accentMat, GEO.frontWingFlap, 0, 0.235, -2.72, -0.24);
  addBox(frontWing, paintPrimary, GEO.frontWingPlate, 0.97, 0.225, -2.56);
  addBox(frontWing, paintPrimary, GEO.frontWingPlate, -0.97, 0.225, -2.56);
  addBox(frontWing, accentMat, new BoxGeometry(0.065, 0.07, 0.58), 0.97, 0.355, -2.56);
  addBox(frontWing, accentMat, new BoxGeometry(0.065, 0.07, 0.58), -0.97, 0.355, -2.56);
  addBox(frontWing, carbon, new BoxGeometry(1.5, 0.022, 0.24), 0, 0.205, -2.7, -0.18);
  bodyPivot.add(frontWing);

  // --- Rear wing -------------------------------------------------------------
  const rearWing = new Group();
  rearWing.name = 'rearWing';
  addBox(rearWing, carbon, GEO.rearPylon, 0.24, 0.8, 2.3);
  addBox(rearWing, carbon, GEO.rearPylon, -0.24, 0.8, 2.3);
  addBox(rearWing, paintPrimary, GEO.rearWingMain, 0, 1.06, 2.16, -0.2);
  addBox(rearWing, accentMat, GEO.rearWingFlap, 0, 1.17, 2.4, -0.52);
  addBox(rearWing, paintPrimary, GEO.rearWingPlate, 0.61, 0.98, 2.23);
  addBox(rearWing, paintPrimary, GEO.rearWingPlate, -0.61, 0.98, 2.23);
  // Endplate accent edges
  addBox(rearWing, accentMat, new BoxGeometry(0.062, 0.06, 0.54), 0.61, 1.255, 2.23);
  addBox(rearWing, accentMat, new BoxGeometry(0.062, 0.06, 0.54), -0.61, 1.255, 2.23);
  bodyPivot.add(rearWing);

  const rainLight = shadow(new Mesh(GEO.rainLight, rainLightMat), false);
  rainLight.position.set(0, 0.52, 2.48);
  bodyPivot.add(rainLight);

  // --- Wheels & suspension ---------------------------------------------------
  const wheels: WheelVisual[] = [];
  const wheelConfigs = [
    { front: true, side: -1, x: -0.93, z: -1.7, width: 0.35 },
    { front: true, side: 1, x: 0.93, z: -1.7, width: 0.35 },
    { front: false, side: -1, x: -0.96, z: 1.62, width: 0.42 },
    { front: false, side: 1, x: 0.96, z: 1.62, width: 0.42 },
  ];

  for (const cfg of wheelConfigs) {
    const pivot = new Group();
    pivot.position.set(cfg.x, 0.372, cfg.z);
    root.add(pivot);
    const spinner = new Group();
    pivot.add(spinner);

    const tire = shadow(new Mesh(GEO.tire, rubber));
    const widthScale = cfg.width / 0.25;
    tire.scale.set(widthScale, 1, 1);
    spinner.add(tire);

    const rim = shadow(new Mesh(GEO.rim, carbon));
    rim.scale.set(cfg.width / 0.25, 1, 1);
    spinner.add(rim);

    const hub = shadow(new Mesh(GEO.hub, accentMat));
    hub.scale.set(cfg.width / 0.25, 1, 1);
    spinner.add(hub);

    for (const face of [-1, 1]) {
      const band = new Mesh(GEO.tyreBand, tyreBandMat);
      band.position.x = face * (cfg.width * 0.5 + 0.004);
      band.scale.set(face, 1, 1.0);
      spinner.add(band);
    }

    wheels.push({ pivot, spinner, front: cfg.front, radius: 0.372 });

    // Suspension wishbones
    const hubPoint = new Vector3(cfg.x, 0.372, cfg.z);
    const innerTop = new Vector3(
      cfg.side * 0.38,
      cfg.front ? 0.44 : 0.56,
      cfg.z + (cfg.front ? 0.28 : -0.1),
    );
    const innerLow = new Vector3(cfg.side * 0.42, 0.27, cfg.z + (cfg.front ? 0.36 : 0.28));
    const innerRear = new Vector3(
      cfg.side * 0.36,
      cfg.front ? 0.4 : 0.5,
      cfg.z + (cfg.front ? -0.34 : -0.28),
    );
    addStrut(bodyPivot, carbon, innerTop, new Vector3(cfg.x, 0.47, cfg.z));
    addStrut(bodyPivot, carbon, innerLow, new Vector3(cfg.x, 0.29, cfg.z));
    addStrut(bodyPivot, carbon, innerRear, hubPoint.clone().lerp(innerTop, 0.35));
  }

  const setTyreColor = (color: string) => {
    tyreBandMat.color.set(color);
  };

  return {
    root,
    bodyPivot,
    wheels,
    frontWing,
    rearWing,
    rainLight,
    rainLightMat,
    tyreBandMats: [tyreBandMat],
    setTyreColor,
  };
}

/** Orient a car model to face along a track tangent. */
export function yawFromTangent(tx: number, tz: number): number {
  return Math.atan2(-tx, -tz);
}
