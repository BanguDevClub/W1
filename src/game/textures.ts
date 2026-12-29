import {
  CanvasTexture,
  ClampToEdgeWrapping,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
} from 'three';

const textureCache = new Map<string, CanvasTexture>();

function hex(value: number): string {
  return `#${value.toString(16).padStart(6, '0')}`;
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function canvasOf(
  width: number,
  height: number,
): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable');
  return { canvas, ctx };
}

function finishTexture(
  key: string,
  canvas: HTMLCanvasElement,
  options: {
    repeatX?: boolean;
    repeatY?: boolean;
    colorSpace?: boolean;
  } = {},
): CanvasTexture {
  const cached = textureCache.get(key);
  if (cached) return cached;
  const texture = new CanvasTexture(canvas);
  texture.name = key;
  if (options.colorSpace !== false) texture.colorSpace = SRGBColorSpace;
  texture.wrapS = options.repeatX ? RepeatWrapping : ClampToEdgeWrapping;
  texture.wrapT = options.repeatY ? RepeatWrapping : ClampToEdgeWrapping;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  textureCache.set(key, texture);
  return texture;
}

export function asphaltTexture(): Texture {
  return finishTexture(
    'asphalt-v2',
    (() => {
      const { canvas, ctx } = canvasOf(512, 512);
      const rand = seededRandom(9001);
      ctx.fillStyle = '#6f7278';
      ctx.fillRect(0, 0, 512, 512);

      // Subtle longitudinal wear strips where tyres clean the surface.
      const wear = ctx.createLinearGradient(0, 0, 512, 0);
      wear.addColorStop(0, 'rgba(20,22,26,0.10)');
      wear.addColorStop(0.18, 'rgba(20,22,26,0.04)');
      wear.addColorStop(0.3, 'rgba(10,10,12,0.16)');
      wear.addColorStop(0.5, 'rgba(220,220,220,0.03)');
      wear.addColorStop(0.7, 'rgba(10,10,12,0.16)');
      wear.addColorStop(0.82, 'rgba(20,22,26,0.04)');
      wear.addColorStop(1, 'rgba(20,22,26,0.10)');
      ctx.fillStyle = wear;
      ctx.fillRect(0, 0, 512, 512);

      // Aggregate speckles.
      for (let i = 0; i < 9000; i++) {
        const x = rand() * 512;
        const y = rand() * 512;
        const size = 0.6 + rand() * 1.8;
        const shade = rand();
        ctx.fillStyle =
          shade > 0.55
            ? `rgba(205,208,214,${0.08 + rand() * 0.2})`
            : `rgba(18,19,23,${0.1 + rand() * 0.25})`;
        ctx.fillRect(x, y, size, size);
      }

      // Faint tar seams.
      ctx.strokeStyle = 'rgba(18,19,22,0.22)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        const y = 70 + i * 150 + rand() * 30;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(140, y + 12 * (rand() - 0.5), 360, y - 16 * (rand() - 0.5), 512, y + 8);
        ctx.stroke();
      }

      // Soft patches.
      for (let i = 0; i < 5; i++) {
        const x = rand() * 512;
        const y = rand() * 512;
        const r = 40 + rand() * 80;
        const patch = ctx.createRadialGradient(x, y, 0, x, y, r);
        patch.addColorStop(0, 'rgba(20,22,25,0.1)');
        patch.addColorStop(1, 'rgba(20,22,25,0)');
        ctx.fillStyle = patch;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
      return canvas;
    })(),
    { repeatY: true, colorSpace: true },
  );
}

export function kerbTexture(colorA: number, colorB: number): Texture {
  const key = `kerb-${colorA}-${colorB}`;
  return finishTexture(
    key,
    (() => {
      const { canvas, ctx } = canvasOf(64, 64);
      ctx.fillStyle = hex(colorA);
      ctx.fillRect(0, 0, 64, 32);
      ctx.fillStyle = hex(colorB);
      ctx.fillRect(0, 32, 64, 32);
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.fillRect(0, 0, 5, 64);
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(59, 0, 5, 64);
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.fillRect(0, 30, 64, 4);
      return canvas;
    })(),
    { repeatY: true },
  );
}

export function checkerTexture(): Texture {
  return finishTexture(
    'checker-start-v1',
    (() => {
      const { canvas, ctx } = canvasOf(512, 128);
      const cols = 16;
      const rows = 4;
      const cw = 512 / cols;
      const ch = 128 / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          ctx.fillStyle = (r + c) % 2 === 0 ? '#f4f2ec' : '#101114';
          ctx.fillRect(c * cw, r * ch, cw + 1, ch + 1);
        }
      }
      return canvas;
    })(),
  );
}

export function gridSlotTexture(): Texture {
  return finishTexture(
    'grid-slot-v1',
    (() => {
      const { canvas, ctx } = canvasOf(128, 64);
      ctx.clearRect(0, 0, 128, 64);
      ctx.fillStyle = 'rgba(244,242,236,0.85)';
      // Bracket marking the front of the grid box.
      ctx.fillRect(8, 8, 112, 6);
      ctx.fillRect(8, 8, 6, 26);
      ctx.fillRect(114, 8, 6, 26);
      return canvas;
    })(),
  );
}

export function barrierTexture(
  style: 'banners' | 'neon' | 'guardrail',
  accent: number,
  accentAlt: number,
): Texture {
  const key = `barrier-v2-${style}-${accent}-${accentAlt}`;
  return finishTexture(
    key,
    (() => {
      const { canvas, ctx } = canvasOf(1024, 128);
      const a = hex(accent);
      const b = hex(accentAlt);
      const fontFamily = '"Barlow Condensed", "Arial Narrow", sans-serif';
      const fitText = (
        text: string,
        maxWidth: number,
        maxSize: number,
        centerX: number,
        centerY: number,
      ) => {
        let size = maxSize;
        ctx.font = `800 ${size}px ${fontFamily}`;
        while (ctx.measureText(text).width > maxWidth && size > 14) {
          size -= 2;
          ctx.font = `800 ${size}px ${fontFamily}`;
        }
        ctx.fillText(text, centerX, centerY);
      };
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      if (style === 'neon') {
        ctx.fillStyle = '#080b18';
        ctx.fillRect(0, 0, 1024, 128);
        const panels = [
          { text: 'W1', color: '#ffffff', bg: '#ff2f87', edge: '#ff74b0' },
          { text: 'NOVA', color: '#a6f7ff', bg: '#11162e', edge: '#16e0ff' },
          { text: 'ECLIPSE', color: '#ffe66d', bg: '#1b133d', edge: '#ff2f87' },
          { text: 'VOLT', color: '#ff9df4', bg: '#12122c', edge: '#b06bff' },
          { text: 'PRISM', color: '#85ffc5', bg: '#111c38', edge: '#39ff9c' },
        ];
        const pw = 1024 / panels.length;
        panels.forEach((panel, index) => {
          const x = index * pw;
          ctx.fillStyle = panel.bg;
          ctx.fillRect(x + 5, 12, pw - 10, 98);
          ctx.strokeStyle = panel.edge;
          ctx.lineWidth = 3;
          ctx.strokeRect(x + 10, 17, pw - 20, 88);
          ctx.shadowColor = panel.edge;
          ctx.shadowBlur = 12;
          ctx.fillStyle = panel.color;
          fitText(panel.text, pw - 42, 64, x + pw / 2, 63);
          ctx.shadowBlur = 0;
          ctx.fillStyle = index % 2 === 0 ? a : b;
          ctx.fillRect(x + 12, 112, pw - 24, 5);
        });
      } else if (style === 'guardrail') {
        const grad = ctx.createLinearGradient(0, 0, 0, 128);
        grad.addColorStop(0, '#eef0f2');
        grad.addColorStop(0.45, '#b9c0c8');
        grad.addColorStop(0.55, '#8a929c');
        grad.addColorStop(1, '#d4d9df');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 1024, 128);
        const panels = ['W1', 'MONACO', 'W1', 'GRAND PRIX'];
        const pw = 1024 / panels.length;
        panels.forEach((label, index) => {
          const x = index * pw;
          ctx.fillStyle = index % 2 === 0 ? '#cf2028' : '#f2f0e9';
          ctx.fillRect(x + 10, 22, pw - 20, 82);
          ctx.fillStyle = index % 2 === 0 ? '#fff8f0' : '#17191e';
          fitText(label, pw - 44, 48, x + pw / 2, 64);
        });
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        ctx.fillRect(0, 6, 1024, 5);
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.fillRect(0, 112, 1024, 16);
        for (let x = 24; x < 1024; x += 64) {
          ctx.fillStyle = 'rgba(20,24,30,0.55)';
          ctx.beginPath();
          ctx.arc(x, 92, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        ctx.fillStyle = '#f2efe6';
        ctx.fillRect(0, 0, 1024, 128);
        const panels = [
          { label: 'W1', width: 112, bg: '#13161b', fg: '#f6f2e8', accent: a },
          { label: 'BANGU DEV CLUB', width: 264, bg: '#f2efe6', fg: '#124e36', accent: b },
          { label: 'INTERLAGOS', width: 188, bg: '#13161b', fg: '#f6f2e8', accent: a },
          { label: 'VELOCE', width: 144, bg: '#f2efe6', fg: '#13161b', accent: b },
          { label: 'AURORA', width: 148, bg: '#145c3d', fg: '#f6f2e8', accent: a },
          { label: 'SÃO PAULO', width: 168, bg: '#f2efe6', fg: '#13161b', accent: b },
        ];
        let x = 0;
        panels.forEach((panel) => {
          ctx.fillStyle = panel.bg;
          ctx.fillRect(x, 0, panel.width, 92);
          ctx.fillStyle = panel.fg;
          fitText(panel.label, panel.width - 26, 44, x + panel.width / 2, 48);
          ctx.fillStyle = panel.accent;
          ctx.fillRect(x, 92, panel.width, 36);
          ctx.fillStyle = 'rgba(255,255,255,0.18)';
          ctx.fillRect(x, 92, panel.width, 5);
          ctx.fillStyle = 'rgba(0,0,0,0.16)';
          ctx.fillRect(x + panel.width - 2, 0, 2, 128);
          x += panel.width;
        });
        ctx.fillStyle = 'rgba(16,18,22,0.3)';
        ctx.fillRect(0, 0, 1024, 7);
      }
      return canvas;
    })(),
    { repeatX: true },
  );
}

export function crowdTexture(
  seed: number,
  colors: readonly [number, number, number, number],
): Texture {
  const key = `crowd-${seed}-${colors.join('-')}`;
  return finishTexture(
    key,
    (() => {
      const { canvas, ctx } = canvasOf(512, 256);
      const rand = seededRandom(seed);
      ctx.fillStyle = '#171a20';
      ctx.fillRect(0, 0, 512, 256);
      const rows = 10;
      const rowH = 256 / rows;
      const palette = colors.map((color) => hex(color));
      for (let r = 0; r < rows; r++) {
        const y = r * rowH;
        // Concrete step edge.
        ctx.fillStyle = 'rgba(200,205,212,0.22)';
        ctx.fillRect(0, y + rowH - 5, 512, 3);
        for (let x = 2; x < 512; x += 9) {
          if (rand() < 0.12) continue;
          const tint = palette[Math.floor(rand() * palette.length)] ?? '#e9e1d2';
          ctx.fillStyle = tint;
          const h = 8 + rand() * 9;
          ctx.globalAlpha = 0.55 + rand() * 0.45;
          ctx.fillRect(x + rand() * 2, y + 6 + rand() * 5, 6, h);
          // Head
          ctx.fillStyle = rand() > 0.5 ? '#e8bf96' : '#9c6d4b';
          ctx.beginPath();
          ctx.arc(x + 3, y + 5 + rand() * 3, 2.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
        }
      }
      return canvas;
    })(),
    { repeatX: true, repeatY: true },
  );
}

export function facadeTextures(variant: number): { map: Texture; emissiveMap: Texture } {
  const mapKey = `facade-map-${variant}`;
  const emissiveKey = `facade-emissive-${variant}`;
  const rand = seededRandom(4000 + variant * 977);

  const map = finishTexture(
    mapKey,
    (() => {
      const { canvas, ctx } = canvasOf(256, 512);
      ctx.fillStyle = '#e2ddd6';
      ctx.fillRect(0, 0, 256, 512);
      // Concrete panel lines.
      ctx.strokeStyle = 'rgba(40,45,55,0.13)';
      ctx.lineWidth = 2;
      for (let y = 0; y < 512; y += 64) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(256, y);
        ctx.stroke();
      }
      const cols = 6;
      const rows = 14;
      const cw = 256 / cols;
      const ch = 512 / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = c * cw + cw * 0.22;
          const y = r * ch + ch * 0.24;
          const w = cw * 0.56;
          const h = ch * 0.56;
          // Glass
          const glass = ctx.createLinearGradient(x, y, x + w, y + h);
          glass.addColorStop(0, variant % 2 === 0 ? '#2e4159' : '#3a4652');
          glass.addColorStop(1, variant % 2 === 0 ? '#141d2b' : '#1c232c');
          ctx.fillStyle = glass;
          ctx.fillRect(x, y, w, h);
          ctx.strokeStyle = 'rgba(245,240,230,0.35)';
          ctx.lineWidth = 1;
          ctx.strokeRect(x, y, w, h);
        }
      }
      return canvas;
    })(),
    { repeatX: true, repeatY: true },
  );

  const emissiveMap = finishTexture(
    emissiveKey,
    (() => {
      const { canvas, ctx } = canvasOf(256, 512);
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, 256, 512);
      const cols = 6;
      const rows = 14;
      const cw = 256 / cols;
      const ch = 512 / rows;
      const warm = ['#ffd27a', '#ffb15c', '#ffe7b0', '#ff8ecb', '#7ee8ff', '#b39bff'];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (rand() > 0.44) continue;
          const x = c * cw + cw * 0.22;
          const y = r * ch + ch * 0.24;
          const w = cw * 0.56;
          const h = ch * 0.56;
          ctx.fillStyle = warm[Math.floor(rand() * warm.length)] ?? '#ffd27a';
          ctx.globalAlpha = 0.42 + rand() * 0.58;
          ctx.fillRect(x + 1, y + 1, w - 1, h - 1);
        }
      }
      ctx.globalAlpha = 1;
      return canvas;
    })(),
    { repeatX: true, repeatY: true },
  );

  return { map, emissiveMap };
}

export function signTexture(
  text: string,
  background: string,
  foreground: string,
  glow: string,
  options: { width?: number; height?: number; sub?: string } = {},
): Texture {
  const width = options.width ?? 512;
  const height = options.height ?? 160;
  const key = `sign-${text}-${background}-${foreground}-${glow}-${width}-${height}-${options.sub ?? ''}`;
  return finishTexture(
    key,
    (() => {
      const { canvas, ctx } = canvasOf(width, height);
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = background;
      roundRect(ctx, 6, 8, width - 12, height - 16, 18);
      ctx.fill();
      ctx.strokeStyle = glow;
      ctx.lineWidth = 5;
      roundRect(ctx, 10, 12, width - 20, height - 24, 15);
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = glow;
      ctx.shadowBlur = 26;
      ctx.fillStyle = foreground;
      const fontMain = Math.round(height * (options.sub ? 0.46 : 0.58));
      ctx.font = `900 ${fontMain}px "Barlow Condensed", "Arial Narrow", sans-serif`;
      ctx.fillText(text, width / 2, height * (options.sub ? 0.42 : 0.52));
      if (options.sub) {
        ctx.shadowBlur = 10;
        ctx.font = `700 ${Math.round(height * 0.17)}px "Barlow Condensed", "Arial Narrow", sans-serif`;
        ctx.fillStyle = foreground;
        ctx.globalAlpha = 0.85;
        ctx.fillText(options.sub, width / 2, height * 0.75);
        ctx.globalAlpha = 1;
      }
      ctx.shadowBlur = 0;
      return canvas;
    })(),
  );
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function softParticleTexture(): Texture {
  return finishTexture(
    'particle-soft-v1',
    (() => {
      const { canvas, ctx } = canvasOf(96, 96);
      const g = ctx.createRadialGradient(48, 48, 2, 48, 48, 46);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.35, 'rgba(255,255,255,0.65)');
      g.addColorStop(0.7, 'rgba(255,255,255,0.2)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 96, 96);
      return canvas;
    })(),
    { colorSpace: false },
  );
}

export function glowTexture(): Texture {
  return finishTexture(
    'glow-v1',
    (() => {
      const { canvas, ctx } = canvasOf(128, 128);
      const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
      g.addColorStop(0, 'rgba(255,255,255,0.95)');
      g.addColorStop(0.25, 'rgba(255,255,255,0.42)');
      g.addColorStop(0.6, 'rgba(255,255,255,0.12)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
      return canvas;
    })(),
    { colorSpace: false },
  );
}

export function gantryBoardTexture(): Texture {
  return finishTexture(
    'gantry-board-v1',
    (() => {
      const { canvas, ctx } = canvasOf(1024, 160);
      ctx.fillStyle = '#0b0d11';
      ctx.fillRect(0, 0, 1024, 160);
      // Checkered ends
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 6; c++) {
          ctx.fillStyle = (r + c) % 2 === 0 ? '#f4f2ec' : '#16181d';
          ctx.fillRect(c * 26, r * 40, 26, 40);
          ctx.fillRect(1024 - 156 + c * 26, r * 40, 26, 40);
        }
      }
      ctx.fillStyle = '#f4f2ec';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 96px "Barlow Condensed", "Arial Narrow", sans-serif';
      ctx.fillText('W1', 232, 84);
      ctx.fillStyle = '#e3261e';
      ctx.fillRect(300, 40, 8, 80);
      ctx.fillStyle = '#f4f2ec';
      ctx.font = '700 44px "Barlow Condensed", "Arial Narrow", sans-serif';
      ctx.fillText('BANGU DEV CLUB', 612, 68);
      ctx.fillStyle = '#9ba3af';
      ctx.font = '600 27px "Barlow Condensed", "Arial Narrow", sans-serif';
      ctx.fillText('APEX SERIES  ·  ROUND 01', 612, 112);
      return canvas;
    })(),
  );
}

export function flagTexture(kind: 'brazil' | 'monaco' | 'vegas'): Texture {
  return finishTexture(
    `flag-${kind}`,
    (() => {
      const { canvas, ctx } = canvasOf(192, 120);
      if (kind === 'brazil') {
        ctx.fillStyle = '#159447';
        ctx.fillRect(0, 0, 192, 120);
        ctx.fillStyle = '#ffd529';
        ctx.beginPath();
        ctx.moveTo(96, 14);
        ctx.lineTo(170, 60);
        ctx.lineTo(96, 106);
        ctx.lineTo(22, 60);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#1c3f94';
        ctx.beginPath();
        ctx.arc(96, 60, 28, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === 'monaco') {
        ctx.fillStyle = '#d52b2f';
        ctx.fillRect(0, 0, 192, 60);
        ctx.fillStyle = '#f5f1e8';
        ctx.fillRect(0, 60, 192, 60);
      } else {
        ctx.fillStyle = '#0c1124';
        ctx.fillRect(0, 0, 192, 120);
        ctx.strokeStyle = '#ff3c8e';
        ctx.lineWidth = 10;
        ctx.strokeRect(8, 8, 176, 104);
        ctx.fillStyle = '#ffd23f';
        ctx.font = '900 62px "Barlow Condensed", "Arial Narrow", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('LV', 96, 64);
      }
      return canvas;
    })(),
  );
}

export function headlightBeamTexture(): Texture {
  return finishTexture(
    'rain-streak-v1',
    (() => {
      const { canvas, ctx } = canvasOf(16, 64);
      const g = ctx.createLinearGradient(0, 0, 0, 64);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.45, 'rgba(255,255,255,0.85)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(6, 0, 4, 64);
      return canvas;
    })(),
    { colorSpace: false },
  );
}

export function clearTextureCache(): void {
  for (const texture of textureCache.values()) texture.dispose();
  textureCache.clear();
}
