import {
  AdditiveBlending,
  BackSide,
  BufferGeometry,
  Color,
  DirectionalLight,
  DynamicDrawUsage,
  Float32BufferAttribute,
  FogExp2,
  Group,
  HemisphereLight,
  Mesh,
  NormalBlending,
  PCFShadowMap,
  PMREMGenerator,
  type PerspectiveCamera,
  Points,
  PointsMaterial,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  type Texture,
  type WebGLRenderer,
} from 'three';
import type { GraphicsPreset } from './config';
import { glowTexture } from './textures';
import type { AtmospherePalette, TrackTheme } from './tracks';

const SKY_VERTEX = /* glsl */ `
  varying vec3 vDirection;
  void main() {
    vDirection = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAGMENT = /* glsl */ `
  uniform vec3 uTopColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uBottomColor;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform vec3 uCloudColor;
  uniform float uSunGlow;
  uniform float uCloudAmount;
  uniform float uTime;
  varying vec3 vDirection;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float value = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 4; i++) {
      value += amp * noise2(p);
      p = p * 2.03 + vec2(13.1, 7.7);
      amp *= 0.5;
    }
    return value;
  }

  void main() {
    vec3 dir = normalize(vDirection);
    float up = clamp(dir.y, -1.0, 1.0);
    vec3 col = up >= 0.0
      ? mix(uHorizonColor, uTopColor, pow(up, 0.52))
      : mix(uHorizonColor, uBottomColor, clamp(-up * 3.0, 0.0, 1.0));

    vec3 sunDir = normalize(uSunDir);
    float sunDot = max(dot(dir, sunDir), 0.0);
    float disc = smoothstep(0.9992, 0.99975, sunDot);
    float glow = pow(sunDot, 26.0) * 0.42 + pow(sunDot, 6.0) * 0.1;
    col += uSunColor * (disc * 1.65 + glow * uSunGlow);

    if (up > -0.02 && uCloudAmount > 0.01) {
      vec2 uv = dir.xz / (max(up, 0.0) + 0.17) * 0.62;
      uv += vec2(uTime * 0.0045, uTime * 0.0012);
      float n = fbm(uv * 1.35);
      float cover = clamp(uCloudAmount, 0.0, 1.0);
      float low = 0.63 - cover * 0.35;
      float high = 0.87 - cover * 0.17;
      float cloud = smoothstep(low, high, n);
      float detail = fbm(uv * 2.7 + vec2(4.0, 1.0));
      vec3 cloudCol = uCloudColor * (0.72 + detail * 0.45);
      cloudCol += uSunColor * pow(sunDot, 7.0) * 0.24 * (1.0 - cover * 0.55);
      float horizonFade = smoothstep(-0.02, 0.16, up);
      col = mix(col, cloudCol, cloud * cover * horizonFade);
    }

    float haze = pow(1.0 - clamp(up, 0.0, 1.0), 9.0) * 0.35;
    col = mix(col, uHorizonColor, haze);

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function makeSkyMaterial(overrides?: Partial<Record<string, unknown>>): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: SKY_VERTEX,
    fragmentShader: SKY_FRAGMENT,
    side: BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTopColor: { value: new Color(0x1568c9) },
      uHorizonColor: { value: new Color(0xbfe4ff) },
      uBottomColor: { value: new Color(0x7fa487) },
      uSunColor: { value: new Color(0xfff2d2) },
      uSunDir: { value: [0, 1, 0] },
      uCloudColor: { value: new Color(0xffffff) },
      uSunGlow: { value: 0.5 },
      uCloudAmount: { value: 0.4 },
      uTime: { value: 0 },
      ...overrides,
    },
  });
}

function applyPaletteToUniforms(material: ShaderMaterial, palette: AtmospherePalette): void {
  const u = material.uniforms;
  if (!u) return;
  (u.uTopColor?.value as Color | undefined)?.set(palette.skyTop);
  (u.uHorizonColor?.value as Color | undefined)?.set(palette.skyHorizon);
  (u.uBottomColor?.value as Color | undefined)?.set(palette.skyBottom);
  (u.uSunColor?.value as Color | undefined)?.set(palette.sunColor);
  (u.uCloudColor?.value as Color | undefined)?.set(palette.cloudColor);
  if (u.uSunDir) u.uSunDir.value = [...palette.sunDir];
  if (u.uSunGlow) u.uSunGlow.value = palette.sunGlow;
  if (u.uCloudAmount) u.uCloudAmount.value = palette.cloudAmount;
}

export class Atmosphere {
  readonly sky: Mesh;
  readonly hemiLight: HemisphereLight;
  readonly sunLight: DirectionalLight;
  readonly sunGlow: Sprite;
  readonly rain: RainSystem | null;

  private readonly scene: Scene;
  private readonly skyMaterial: ShaderMaterial;
  private readonly stars: Points;
  private envTarget: { dispose: () => void; texture: Texture } | null = null;
  private sunGlowMaterial: SpriteMaterial;
  private palette: AtmospherePalette;

  constructor(
    scene: Scene,
    renderer: WebGLRenderer,
    palette: AtmospherePalette,
    theme: TrackTheme,
    preset: GraphicsPreset,
    rainCount: number,
  ) {
    this.scene = scene;
    this.palette = palette;

    this.skyMaterial = makeSkyMaterial();
    applyPaletteToUniforms(this.skyMaterial, palette);
    this.sky = new Mesh(new SphereGeometry(820, 40, 22), this.skyMaterial);
    this.sky.name = 'sky-dome';
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    scene.add(this.sky);

    this.stars = createStars(palette, theme);
    this.sky.add(this.stars);

    this.hemiLight = new HemisphereLight(
      palette.hemiSky,
      palette.hemiGround,
      palette.hemiIntensity,
    );
    scene.add(this.hemiLight);

    const sunDir = palette.sunDir;
    this.sunLight = new DirectionalLight(palette.sunColor, palette.sunIntensity);
    this.sunLight.position.set(sunDir[0] * 140, sunDir[1] * 140, sunDir[2] * 140);
    this.sunLight.castShadow = preset.shadows;
    this.sunLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 380;
    this.sunLight.shadow.camera.left = -78;
    this.sunLight.shadow.camera.right = 78;
    this.sunLight.shadow.camera.top = 78;
    this.sunLight.shadow.camera.bottom = -78;
    this.sunLight.shadow.bias = -0.00035;
    this.sunLight.shadow.normalBias = 0.045;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    this.sunGlowMaterial = new SpriteMaterial({
      map: glowTexture(),
      color: new Color(palette.sunColor),
      transparent: true,
      opacity: Math.min(0.34, palette.sunGlow * 0.5),
      depthWrite: false,
      blending: AdditiveBlending,
      fog: false,
    });
    this.sunGlow = new Sprite(this.sunGlowMaterial);
    this.sunGlow.scale.setScalar(150);
    this.sunGlow.renderOrder = -9;
    scene.add(this.sunGlow);

    scene.fog = new FogExp2(palette.fogColor, palette.fogDensity);
    scene.background = new Color(palette.fogColor);
    renderer.toneMappingExposure = palette.exposure;
    renderer.shadowMap.type = PCFShadowMap;

    this.buildEnvironment(renderer, palette);
    this.rain = palette.rain ? new RainSystem(rainCount) : null;
    if (this.rain) scene.add(this.rain.group);
  }

  private buildEnvironment(renderer: WebGLRenderer, palette: AtmospherePalette): void {
    this.envTarget?.dispose();
    this.envTarget = null;
    const envScene = new Scene();
    const envMaterial = makeSkyMaterial();
    applyPaletteToUniforms(envMaterial, palette);
    const envSky = new Mesh(new SphereGeometry(60, 24, 14), envMaterial);
    envScene.add(envSky);
    try {
      const pmrem = new PMREMGenerator(renderer);
      const target = pmrem.fromScene(envScene, 0.06, 0.1, 160);
      this.envTarget = target;
      this.scene.environment = target.texture;
      this.scene.environmentIntensity = palette.environmentIntensity;
      pmrem.dispose();
    } catch (error) {
      console.warn('W1: environment map generation failed; falling back to lights only.', error);
    }
    envSky.geometry.dispose();
    envMaterial.dispose();
  }

  applyQuality(preset: GraphicsPreset): void {
    this.sunLight.castShadow = preset.shadows;
    this.sunLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
    this.sunLight.shadow.map?.dispose();
    // Three.js reallocates the shadow map on the next render when map is cleared.
    this.sunLight.shadow.map = null;
    this.sunLight.shadow.needsUpdate = true;
  }

  setViewportHeight(height: number): void {
    this.rain?.setViewportHeight(height);
  }

  update(
    camera: PerspectiveCamera,
    focus: { x: number; y: number; z: number },
    dt: number,
    time: number,
    hideRain = false,
  ): void {
    this.sky.position.copy(camera.position);
    const timeUniform = this.skyMaterial.uniforms.uTime;
    if (timeUniform) timeUniform.value = time;

    const dir = this.palette.sunDir;
    const length = Math.hypot(dir[0], dir[1], dir[2]) || 1;
    const nx = dir[0] / length;
    const ny = dir[1] / length;
    const nz = dir[2] / length;
    this.sunGlow.position.set(
      camera.position.x + nx * 760,
      camera.position.y + ny * 760,
      camera.position.z + nz * 760,
    );
    this.sunGlow.visible = this.palette.sunGlow > 0.04;

    this.sunLight.target.position.set(focus.x, focus.y, focus.z);
    this.sunLight.position.set(focus.x + nx * 150, focus.y + ny * 150, focus.z + nz * 150);
    this.sunLight.target.updateMatrixWorld();

    if (this.rain) {
      this.rain.group.visible = !hideRain;
      if (!hideRain) this.rain.update(dt, focus);
    }
  }

  dispose(): void {
    this.scene.remove(this.sky, this.hemiLight, this.sunLight, this.sunLight.target, this.sunGlow);
    if (this.rain) this.scene.remove(this.rain.group);
    this.sky.geometry.dispose();
    this.skyMaterial.dispose();
    this.stars.geometry.dispose();
    const starsMat = this.stars.material;
    if (starsMat instanceof PointsMaterial) starsMat.dispose();
    this.sunLight.shadow.map?.dispose();
    this.sunGlowMaterial.dispose();
    this.envTarget?.dispose();
    this.envTarget = null;
    this.rain?.dispose();
    this.scene.environment = null;
    this.scene.fog = null;
  }
}

function createStars(palette: AtmospherePalette, theme: TrackTheme): Points {
  const count = palette.rain ? 520 : 140;
  const positions = new Float32Array(count * 3);
  let state = 0x9e3779b9;
  const rand = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  for (let i = 0; i < count; i++) {
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(0.12 + rand() * 0.88);
    const radius = 760;
    positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = radius * Math.cos(phi);
    positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  const night = palette.rain && theme.kind === 'strip';
  const material = new PointsMaterial({
    color: 0xd7e5ff,
    size: night ? 1.7 : 1.15,
    sizeAttenuation: false,
    transparent: true,
    opacity: palette.rain ? (night ? 0.72 : 0.28) : 0.08,
    depthWrite: false,
    fog: false,
  });
  const stars = new Points(geometry, material);
  stars.frustumCulled = false;
  stars.renderOrder = -8;
  return stars;
}

interface RainDrop {
  x: number;
  y: number;
  z: number;
  speed: number;
  driftX: number;
  driftZ: number;
}

const RAIN_VERTEX = /* glsl */ `
  attribute float aLen;
  uniform float uViewportHeight;
  varying float vFade;

  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float focal = projectionMatrix[1][1];
    gl_PointSize = clamp(
      aLen * uViewportHeight * focal * 0.5 / max(-mv.z, 1.6),
      4.0,
      44.0
    );
    gl_Position = projectionMatrix * mv;
    vFade = clamp(1.0 - (-mv.z - 38.0) / 36.0, 0.12, 1.0);
  }
`;

const RAIN_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vFade;

  void main() {
    float dx = abs(gl_PointCoord.x - 0.5);
    float line = 1.0 - smoothstep(0.014, 0.05, dx);
    float ends =
      smoothstep(0.0, 0.16, gl_PointCoord.y) *
      (1.0 - smoothstep(0.82, 1.0, gl_PointCoord.y));
    float alpha = line * ends * uOpacity * vFade;
    if (alpha < 0.008) discard;
    gl_FragColor = vec4(uColor, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class RainSystem {
  readonly group: Group;
  readonly count: number;
  private readonly points: Points;
  private readonly positions: Float32Array;
  private readonly drops: RainDrop[];
  private readonly material: ShaderMaterial;
  private readonly halfExtent = 25;
  private readonly height = 30;
  private readonly windX = -3.4;
  private readonly windZ = 1.1;

  constructor(count: number) {
    this.count = Math.max(1, count);
    this.positions = new Float32Array(this.count * 3);
    const lengths = new Float32Array(this.count);
    const rand = seeded(0x51f15e);
    this.drops = [];
    for (let i = 0; i < this.count; i++) {
      this.drops.push({
        x: (rand() * 2 - 1) * this.halfExtent,
        y: rand() * this.height,
        z: (rand() * 2 - 1) * this.halfExtent,
        speed: 27 + rand() * 15,
        driftX: this.windX * (0.75 + rand() * 0.5),
        driftZ: this.windZ * (0.75 + rand() * 0.5),
      });
      lengths[i] = 1.05 + rand() * 0.75;
    }
    const geometry = new BufferGeometry();
    const posAttr = new Float32BufferAttribute(this.positions, 3);
    posAttr.setUsage(DynamicDrawUsage);
    geometry.setAttribute('position', posAttr);
    geometry.setAttribute('aLen', new Float32BufferAttribute(lengths, 1));
    this.material = new ShaderMaterial({
      vertexShader: RAIN_VERTEX,
      fragmentShader: RAIN_FRAGMENT,
      uniforms: {
        uViewportHeight: { value: 900 },
        uColor: { value: new Color(0xffffff) },
        uOpacity: { value: 0.84 },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: NormalBlending,
      fog: false,
    });
    this.points = new Points(geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
    this.group = new Group();
    this.group.name = 'rain';
    this.group.add(this.points);
    this.writePositions();
  }

  setViewportHeight(height: number): void {
    const uniform = this.material.uniforms.uViewportHeight;
    if (uniform) uniform.value = Math.max(1, height);
  }

  update(dt: number, focus: { x: number; y: number; z: number }): void {
    const step = Math.min(Math.max(dt, 0), 0.05);
    const limit = this.halfExtent * 2;
    for (const drop of this.drops) {
      drop.y -= drop.speed * step;
      drop.x += drop.driftX * step;
      drop.z += drop.driftZ * step;
      if (drop.y < 0) drop.y += this.height;
      if (drop.x < -this.halfExtent) drop.x += limit;
      else if (drop.x > this.halfExtent) drop.x -= limit;
      if (drop.z < -this.halfExtent) drop.z += limit;
      else if (drop.z > this.halfExtent) drop.z -= limit;
    }
    this.writePositions();
    this.group.position.set(focus.x, focus.y - 6, focus.z);
  }

  private writePositions(): void {
    for (let i = 0; i < this.count; i++) {
      const drop = this.drops[i];
      if (!drop) continue;
      const base = i * 3;
      this.positions[base] = drop.x;
      this.positions[base + 1] = drop.y;
      this.positions[base + 2] = drop.z;
    }
    const attr = this.points.geometry.getAttribute('position');
    if (attr) attr.needsUpdate = true;
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.material.dispose();
  }
}

function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
