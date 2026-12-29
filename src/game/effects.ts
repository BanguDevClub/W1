import {
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Float32BufferAttribute,
  NormalBlending,
  Points,
  ShaderMaterial,
} from 'three';
import { softParticleTexture } from './textures';

const PARTICLE_VERTEX = /* glsl */ `
  attribute float aSize;
  attribute vec3 aColor;
  attribute float aAlpha;
  uniform float uViewportHeight;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vColor = aColor;
    vAlpha = aAlpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float focal = projectionMatrix[1][1];
    gl_PointSize = aSize * uViewportHeight * focal * 0.5 / max(-mv.z, 0.45);
    gl_Position = projectionMatrix * mv;
  }
`;

const PARTICLE_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec4 tex = texture2D(uMap, gl_PointCoord);
    float alpha = tex.a * vAlpha;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(vColor, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export interface EmitOptions {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  sizeStart: number;
  sizeEnd: number;
  color: Color;
  alpha: number;
  gravity?: number;
  drag?: number;
  fadeIn?: number;
  fadeOut?: number;
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  sizeStart: number;
  sizeEnd: number;
  alpha: number;
  r: number;
  g: number;
  b: number;
  gravity: number;
  drag: number;
  fadeIn: number;
  fadeOut: number;
}

const SPARK_COLORS = [
  new Color().setRGB(3.2, 1.35, 0.28),
  new Color().setRGB(3.6, 2.4, 0.7),
  new Color().setRGB(2.2, 0.55, 0.12),
];

export class ParticleEffects {
  readonly points: Points;
  readonly maxParticles: number;

  private readonly particles: Particle[] = [];
  private readonly positions: Float32Array;
  private readonly sizes: Float32Array;
  private readonly colors: Float32Array;
  private readonly alphas: Float32Array;
  private readonly material: ShaderMaterial;
  private cursor = 0;

  constructor(maxParticles = 340) {
    this.maxParticles = maxParticles;
    this.positions = new Float32Array(maxParticles * 3);
    this.sizes = new Float32Array(maxParticles);
    this.colors = new Float32Array(maxParticles * 3);
    this.alphas = new Float32Array(maxParticles);

    for (let i = 0; i < maxParticles; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 0,
        sizeStart: 0,
        sizeEnd: 0,
        alpha: 0,
        r: 1,
        g: 1,
        b: 1,
        gravity: 0,
        drag: 0,
        fadeIn: 0.1,
        fadeOut: 0.5,
      });
    }

    const geometry = new BufferGeometry();
    const posAttr = new Float32BufferAttribute(this.positions, 3);
    posAttr.setUsage(DynamicDrawUsage);
    geometry.setAttribute('position', posAttr);
    const sizeAttr = new Float32BufferAttribute(this.sizes, 1);
    sizeAttr.setUsage(DynamicDrawUsage);
    geometry.setAttribute('aSize', sizeAttr);
    const colorAttr = new Float32BufferAttribute(this.colors, 3);
    colorAttr.setUsage(DynamicDrawUsage);
    geometry.setAttribute('aColor', colorAttr);
    const alphaAttr = new Float32BufferAttribute(this.alphas, 1);
    alphaAttr.setUsage(DynamicDrawUsage);
    geometry.setAttribute('aAlpha', alphaAttr);

    this.material = new ShaderMaterial({
      vertexShader: PARTICLE_VERTEX,
      fragmentShader: PARTICLE_FRAGMENT,
      uniforms: {
        uMap: { value: softParticleTexture() },
        uViewportHeight: { value: 800 },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: NormalBlending,
    });

    this.points = new Points(geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.points.name = 'particles';
  }

  resize(drawingBufferHeight: number): void {
    const uniform = this.material.uniforms.uViewportHeight;
    if (uniform) uniform.value = Math.max(1, drawingBufferHeight);
  }

  emit(options: EmitOptions): void {
    const index = this.cursor % this.maxParticles;
    this.cursor++;
    const p = this.particles[index];
    if (!p) return;
    p.active = true;
    p.x = options.x;
    p.y = options.y;
    p.z = options.z;
    p.vx = options.vx;
    p.vy = options.vy;
    p.vz = options.vz;
    p.age = 0;
    p.life = Math.max(0.05, options.life);
    p.sizeStart = options.sizeStart;
    p.sizeEnd = options.sizeEnd;
    p.alpha = options.alpha;
    p.r = options.color.r;
    p.g = options.color.g;
    p.b = options.color.b;
    p.gravity = options.gravity ?? 0;
    p.drag = options.drag ?? 1.2;
    p.fadeIn = options.fadeIn ?? 0.08;
    p.fadeOut = options.fadeOut ?? 0.55;
  }

  burstSparks(x: number, y: number, z: number, count: number, strength: number): void {
    const scale = Math.min(1.6, Math.max(0.45, strength));
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const up = Math.random() * 4.5 + 1.2;
      const speed = (2.5 + Math.random() * 7) * scale;
      const color =
        SPARK_COLORS[Math.floor(Math.random() * SPARK_COLORS.length)] ?? SPARK_COLORS[0];
      if (!color) continue;
      this.emit({
        x: x + (Math.random() - 0.5) * 0.4,
        y: y + Math.random() * 0.35,
        z: z + (Math.random() - 0.5) * 0.4,
        vx: Math.cos(angle) * speed,
        vy: up * scale,
        vz: Math.sin(angle) * speed,
        life: 0.28 + Math.random() * 0.35,
        sizeStart: 0.16 + Math.random() * 0.12,
        sizeEnd: 0.03,
        color,
        alpha: 1,
        gravity: -11,
        drag: 0.8,
        fadeIn: 0.01,
        fadeOut: 0.45,
      });
    }
  }

  clear(): void {
    for (let i = 0; i < this.maxParticles; i++) {
      const p = this.particles[i];
      if (p) p.active = false;
      this.alphas[i] = 0;
      this.sizes[i] = 0;
    }
    this.cursor = 0;
    const geometry = this.points.geometry;
    for (const name of ['position', 'aSize', 'aColor', 'aAlpha']) {
      const attr = geometry.getAttribute(name);
      if (attr) attr.needsUpdate = true;
    }
  }

  update(dt: number): void {
    const step = Math.min(Math.max(dt, 0), 0.06);
    let anyActive = false;

    for (let i = 0; i < this.maxParticles; i++) {
      const p = this.particles[i];
      if (!p) continue;
      if (!p.active) {
        this.alphas[i] = 0;
        this.sizes[i] = 0;
        continue;
      }
      anyActive = true;
      p.age += step;
      if (p.age >= p.life) {
        p.active = false;
        this.alphas[i] = 0;
        this.sizes[i] = 0;
        continue;
      }
      const damp = Math.exp(-p.drag * step);
      p.vx *= damp;
      p.vz *= damp;
      p.vy = p.vy * damp + p.gravity * step;
      p.x += p.vx * step;
      p.y += p.vy * step;
      p.z += p.vz * step;

      const t = p.age / p.life;
      const easeOut = 1 - (1 - t) * (1 - t);
      const size = p.sizeStart + (p.sizeEnd - p.sizeStart) * easeOut;
      const fadeIn = p.fadeIn > 0 ? Math.min(1, t / p.fadeIn) : 1;
      const fadeOutStart = 1 - p.fadeOut;
      const fadeOut = t > fadeOutStart ? Math.max(0, 1 - (t - fadeOutStart) / p.fadeOut) : 1;
      const alpha = p.alpha * fadeIn * fadeOut * fadeOut;

      const i3 = i * 3;
      this.positions[i3] = p.x;
      this.positions[i3 + 1] = p.y;
      this.positions[i3 + 2] = p.z;
      this.sizes[i] = size;
      this.colors[i3] = p.r;
      this.colors[i3 + 1] = p.g;
      this.colors[i3 + 2] = p.b;
      this.alphas[i] = alpha;
    }

    if (anyActive || this.cursor > 0) {
      const geometry = this.points.geometry;
      const pos = geometry.getAttribute('position');
      const size = geometry.getAttribute('aSize');
      const color = geometry.getAttribute('aColor');
      const alpha = geometry.getAttribute('aAlpha');
      if (pos) pos.needsUpdate = true;
      if (size) size.needsUpdate = true;
      if (color) color.needsUpdate = true;
      if (alpha) alpha.needsUpdate = true;
    }
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.material.dispose();
  }
}
