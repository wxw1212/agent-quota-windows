import zlib from 'node:zlib';
import { nativeImage, type NativeImage } from 'electron';
import type { AlertLevel, MenuBarIconMode, MenuBarStyle, MeterMode } from '../../shared/types';
import { shownPercent } from '../../shared/usageRamp';

// Minimal zero-dependency RGBA canvas + PNG encoder for crisp Windows System Tray icons (32x32 @ 2x)

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePNG(width: number, height: number, rgba: Uint8Array): Buffer {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

type RGBA = [number, number, number, number];

class PixelCanvas {
  readonly data: Uint8Array;
  constructor(public readonly w: number, public readonly h: number) {
    this.data = new Uint8Array(w * h * 4);
  }

  blendPixel(x: number, y: number, color: RGBA, alphaScale = 1): void {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= this.w || iy < 0 || iy >= this.h) return;
    const sa = (color[3] / 255) * Math.min(1, Math.max(0, alphaScale));
    if (sa <= 0) return;
    const idx = (iy * this.w + ix) * 4;
    const da = this.data[idx + 3] / 255;
    const outA = sa + da * (1 - sa);
    if (outA <= 0) return;
    this.data[idx] = Math.round((color[0] * sa + this.data[idx] * da * (1 - sa)) / outA);
    this.data[idx + 1] = Math.round((color[1] * sa + this.data[idx + 1] * da * (1 - sa)) / outA);
    this.data[idx + 2] = Math.round((color[2] * sa + this.data[idx + 2] * da * (1 - sa)) / outA);
    this.data[idx + 3] = Math.round(outA * 255);
  }

  fillRoundRect(x: number, y: number, w: number, h: number, r: number, color: RGBA): void {
    const rad = Math.min(r, w / 2, h / 2);
    const x0 = Math.max(0, Math.floor(x - 1));
    const y0 = Math.max(0, Math.floor(y - 1));
    const x1 = Math.min(this.w - 1, Math.ceil(x + w + 1));
    const y1 = Math.min(this.h - 1, Math.ceil(y + h + 1));
    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) {
        const cx = Math.max(x + rad, Math.min(px + 0.5, x + w - rad));
        const cy = Math.max(y + rad, Math.min(py + 0.5, y + h - rad));
        const d = Math.hypot(px + 0.5 - cx, py + 0.5 - cy) - rad;
        if (d < 0.7) {
          const cov = Math.min(1, Math.max(0, 0.7 - d));
          this.blendPixel(px, py, color, cov);
        }
      }
    }
  }

  strokeRoundRect(x: number, y: number, w: number, h: number, r: number, strokeW: number, color: RGBA): void {
    const rad = Math.min(r, w / 2, h / 2);
    const half = strokeW / 2;
    const x0 = Math.max(0, Math.floor(x - strokeW));
    const y0 = Math.max(0, Math.floor(y - strokeW));
    const x1 = Math.min(this.w - 1, Math.ceil(x + w + strokeW));
    const y1 = Math.min(this.h - 1, Math.ceil(y + h + strokeW));
    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) {
        const cx = Math.max(x + rad, Math.min(px + 0.5, x + w - rad));
        const cy = Math.max(y + rad, Math.min(py + 0.5, y + h - rad));
        const d = Math.abs(Math.hypot(px + 0.5 - cx, py + 0.5 - cy) - rad) - half;
        if (d < 0.7) {
          const cov = Math.min(1, Math.max(0, 0.7 - d));
          this.blendPixel(px, py, color, cov);
        }
      }
    }
  }

  drawArc(cx: number, cy: number, radius: number, strokeW: number, startDeg: number, endDeg: number, color: RGBA): void {
    const half = strokeW / 2;
    for (let py = 0; py < this.h; py++) {
      for (let px = 0; px < this.w; px++) {
        const dx = px + 0.5 - cx;
        const dy = py + 0.5 - cy;
        const dist = Math.hypot(dx, dy);
        const radial = Math.abs(dist - radius) - half;
        if (radial >= 0.8) continue;
        // angle: 0 at 12 o'clock, clockwise 0..360
        let deg = (Math.atan2(dx, -dy) * 180) / Math.PI;
        if (deg < 0) deg += 360;
        const span = endDeg - startDeg;
        if (span >= 359.5) {
          this.blendPixel(px, py, color, Math.min(1, 0.8 - radial));
        } else {
          let rel = deg - startDeg;
          while (rel < 0) rel += 360;
          if (rel <= span) {
            this.blendPixel(px, py, color, Math.min(1, 0.8 - radial));
          }
        }
      }
    }
  }
}

function steps(percent: number | undefined, count: number): number {
  if (percent === undefined) return 0;
  const clamped = Math.min(Math.max(percent, 0), 100);
  if (clamped <= 0) return 0;
  return Math.max(1, Math.min(count, Math.floor((clamped / 100) * count + 0.001) || (clamped > 0 ? 1 : 0)));
}

// 3x5 bitmap font for 'percent' tray icon
const DIGITS: Record<string, string[]> = {
  '0': ['111', '101', '101', '101', '111'],
  '1': ['010', '110', '010', '010', '111'],
  '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '111', '001', '111'],
  '4': ['101', '101', '111', '001', '001'],
  '5': ['111', '100', '111', '001', '111'],
  '6': ['111', '100', '111', '101', '111'],
  '7': ['111', '001', '001', '010', '010'],
  '8': ['111', '101', '111', '101', '111'],
  '9': ['111', '101', '111', '001', '111'],
  '-': ['000', '000', '111', '000', '000'],
};

export function renderTrayIcon(params: {
  mode: MenuBarIconMode;
  style: MenuBarStyle;
  meterMode: MeterMode;
  level: AlertLevel;
  shortUsed?: number;
  longUsed?: number;
  headlineUsed?: number;
  darkTaskbar: boolean;
}): NativeImage {
  const S = 32;
  const c = new PixelCanvas(S, S);

  const ink: RGBA =
    params.level === 'critical'
      ? [229, 72, 77, 255]
      : params.level === 'warning'
        ? [245, 165, 36, 255]
        : params.darkTaskbar
          ? [244, 244, 246, 255]
          : [28, 28, 30, 255];
  const track: RGBA = [ink[0], ink[1], ink[2], 90];
  const outline: RGBA = [ink[0], ink[1], ink[2], 175];

  if (params.mode === 'logo') {
    // QuotaBar signature 3 ascending bars
    c.fillRoundRect(5, 16, 5.5, 11, 2, ink);
    c.fillRoundRect(13.2, 10, 5.5, 17, 2, ink);
    c.fillRoundRect(21.4, 5, 5.5, 22, 2, ink);
    return nativeImage.createFromBuffer(encodePNG(S, S, c.data), { scaleFactor: 2 });
  }

  const shown = params.headlineUsed !== undefined ? shownPercent(params.headlineUsed, params.meterMode) : undefined;
  const frac = shown !== undefined ? Math.min(1, Math.max(0, shown / 100)) : 0;

  switch (params.style) {
    case 'bar': {
      c.fillRoundRect(3, 12, 26, 8, 4, track);
      if (shown !== undefined && frac > 0) c.fillRoundRect(3, 12, Math.max(5, 26 * frac), 8, 4, ink);
      break;
    }
    case 'ring': {
      c.drawArc(16, 16, 11, 4.5, 0, 360, track);
      if (shown !== undefined && frac > 0.01) c.drawArc(16, 16, 11, 4.5, 0, Math.max(8, 360 * frac), ink);
      break;
    }
    case 'columns': {
      const heights = [10, 14, 19, 24];
      const lit = steps(shown, 4);
      for (let i = 0; i < 4; i++) {
        const x = 4 + i * 6.5;
        const h = heights[i];
        const y = 28 - h;
        if (i < lit) c.fillRoundRect(x, y, 4.5, h, 2, ink);
        else c.strokeRoundRect(x + 0.5, y + 0.5, 3.5, h - 1, 1.5, 1.8, outline);
      }
      break;
    }
    case 'dual': {
      const hasBoth = params.shortUsed !== undefined && params.longUsed !== undefined;
      const rows = hasBoth ? [params.shortUsed, params.longUsed] : [params.headlineUsed];
      const rowH = rows.length > 1 ? 8.5 : 12;
      const rowGap = 4;
      const totalH = rows.length * rowH + (rows.length - 1) * rowGap;
      let y = (S - totalH) / 2;
      for (const val of rows) {
        const s = val !== undefined ? shownPercent(val, params.meterMode) : undefined;
        const lit = steps(s, 5);
        for (let i = 0; i < 5; i++) {
          const x = 2 + i * 5.8;
          if (i < lit) c.fillRoundRect(x, y, 4.4, rowH, 1.4, ink);
          else c.strokeRoundRect(x + 0.6, y + 0.6, 3.2, rowH - 1.2, 1, 1.5, outline);
        }
        y += rowH + rowGap;
      }
      break;
    }
    case 'dualBar': {
      const hasBoth = params.shortUsed !== undefined && params.longUsed !== undefined;
      const rows = hasBoth ? [params.shortUsed, params.longUsed] : [params.headlineUsed];
      const rowH = rows.length > 1 ? 8 : 10;
      const rowGap = 4.5;
      const totalH = rows.length * rowH + (rows.length - 1) * rowGap;
      let y = (S - totalH) / 2;
      for (const val of rows) {
        c.fillRoundRect(3, y, 26, rowH, rowH / 2, track);
        if (val !== undefined) {
          const f = shownPercent(val, params.meterMode) / 100;
          if (f > 0.01) c.fillRoundRect(3, y, Math.max(rowH, 26 * f), rowH, rowH / 2, ink);
        }
        y += rowH + rowGap;
      }
      break;
    }
    case 'segments': {
      const lit = steps(shown, 5);
      for (let i = 0; i < 5; i++) {
        const x = 2 + i * 5.8;
        if (i < lit) c.fillRoundRect(x, 10, 4.4, 12, 1.6, ink);
        else c.strokeRoundRect(x + 0.6, 10.6, 3.2, 10.8, 1.2, 1.6, outline);
      }
      break;
    }
    case 'grid': {
      const lit = steps(shown, 9);
      const cell = 7;
      const gap = 2.5;
      const total = cell * 3 + gap * 2;
      const ox = (S - total) / 2;
      const oy = (S - total) / 2;
      for (let idx = 0; idx < 9; idx++) {
        const row = 2 - Math.floor(idx / 3); // fill bottom-up
        const col = idx % 3;
        const x = ox + col * (cell + gap);
        const y = oy + row * (cell + gap);
        if (idx < lit) c.fillRoundRect(x, y, cell, cell, 1.8, ink);
        else c.strokeRoundRect(x + 0.6, y + 0.6, cell - 1.2, cell - 1.2, 1.4, 1.5, outline);
      }
      break;
    }
    case 'battery': {
      c.strokeRoundRect(2, 9, 24, 14, 3.5, 2.2, outline);
      c.fillRoundRect(27.2, 12.5, 2.8, 7, 1.2, outline);
      if (shown !== undefined && frac > 0.01) {
        c.fillRoundRect(5, 12, Math.max(2, 18 * frac), 8, 1.6, ink);
      }
      break;
    }
    case 'gauge': {
      c.drawArc(16, 20, 11.5, 4, 270, 360, track);
      c.drawArc(16, 20, 11.5, 4, 0, 90, track);
      if (shown !== undefined && frac > 0.01) {
        const sweep = 180 * frac;
        if (sweep <= 90) {
          c.drawArc(16, 20, 11.5, 4, 270, 270 + sweep, ink);
        } else {
          c.drawArc(16, 20, 11.5, 4, 270, 360, ink);
          c.drawArc(16, 20, 11.5, 4, 0, sweep - 90, ink);
        }
      }
      break;
    }
    case 'ticks': {
      for (let i = 0; i <= 4; i++) {
        const x = 3 + i * 6.2;
        c.fillRoundRect(x, 8, 1.8, 5, 0.8, track);
      }
      c.fillRoundRect(3, 16, 26, 7, 3.5, track);
      if (shown !== undefined && frac > 0) c.fillRoundRect(3, 16, Math.max(5, 26 * frac), 7, 3.5, ink);
      break;
    }
    case 'percent': {
      const text = shown !== undefined ? String(Math.min(99, Math.round(shown))) : '--';
      const scale = 3;
      const charW = 3 * scale;
      const gap = 3;
      const totalW = text.length * charW + (text.length - 1) * gap;
      const ox = Math.floor((S - totalW) / 2);
      const oy = Math.floor((S - 5 * scale) / 2);
      for (let ci = 0; ci < text.length; ci++) {
        const glyph = DIGITS[text[ci]] ?? DIGITS['-'];
        for (let r = 0; r < 5; r++) {
          for (let col = 0; col < 3; col++) {
            if (glyph[r][col] === '1') {
              c.fillRoundRect(ox + ci * (charW + gap) + col * scale, oy + r * scale, scale - 0.3, scale - 0.3, 0.6, ink);
            }
          }
        }
      }
      break;
    }
  }

  return nativeImage.createFromBuffer(encodePNG(S, S, c.data), { scaleFactor: 2 });
}
