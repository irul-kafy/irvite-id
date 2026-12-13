/**
 * Tiny deterministic PNG generator for dev fixtures and Playwright tests.
 * Pure JS (no Buffer, no canvas, no zlib): works in the browser and in Node.
 * Pixel data is written as stored (uncompressed) deflate blocks, so keep sizes small.
 */

type Pixel = [number, number, number, number];

const CRC_TABLE = (() => {
  const table: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: number[]): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(bytes: number[]): number {
  let a = 1;
  let b = 0;
  for (const v of bytes) {
    a = (a + v) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

function u32(n: number): number[] {
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
}

function chunk(type: string, data: number[]): number[] {
  const body = [...type].map((ch) => ch.charCodeAt(0)).concat(data);
  return [...u32(data.length), ...body, ...u32(crc32(body))];
}

/** Encode an 8-bit RGBA (alpha=true) or RGB PNG as a data URL. */
export function makePngDataUrl(width: number, height: number, pixel: (x: number, y: number) => Pixel, alpha: boolean): string {
  const raw: number[] = [];
  for (let y = 0; y < height; y++) {
    raw.push(0);
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = pixel(x, y);
      raw.push(r, g, b);
      if (alpha) raw.push(a);
    }
  }
  const deflate: number[] = [0x78, 0x01];
  for (let i = 0; i < raw.length || i === 0; i += 65535) {
    const block = raw.slice(i, i + 65535);
    const last = i + 65535 >= raw.length ? 1 : 0;
    deflate.push(last, block.length & 255, block.length >>> 8, ~block.length & 255, (~block.length >>> 8) & 255, ...block);
  }
  deflate.push(...u32(adler32(raw)));
  const png = [
    137, 80, 78, 71, 13, 10, 26, 10,
    ...chunk('IHDR', [...u32(width), ...u32(height), 8, alpha ? 6 : 2, 0, 0, 0]),
    ...chunk('IDAT', deflate),
    ...chunk('IEND', []),
  ];
  let bin = '';
  for (const b of png) bin += String.fromCharCode(b);
  return `data:image/png;base64,${btoa(bin)}`;
}

/**
 * A "photo": diagonal gradient, 3 px white frame at the very edge (shows cropping),
 * a dark circle outline and both diagonals (show non-uniform stretching).
 */
export function photoDataUrl(width: number, height: number, hue: number): string {
  const cx = (width - 1) / 2;
  const cy = (height - 1) / 2;
  const radius = Math.min(width, height) * 0.4;
  return makePngDataUrl(
    width,
    height,
    (x, y) => {
      if (x < 3 || y < 3 || x >= width - 3 || y >= height - 3) return [255, 255, 255, 255];
      const d = Math.abs(Math.hypot(x - cx, y - cy) - radius);
      if (d < 1.5) return [30, 30, 40, 255];
      if (Math.abs((x / width) * height - y) < 1.2 || Math.abs(((width - 1 - x) / width) * height - y) < 1.2) {
        return [30, 30, 40, 255];
      }
      const t = (x / width + y / height) / 2;
      const h = (hue + t * 60) % 360;
      return hslToRgb(h, 0.65, 0.55 + 0.15 * (1 - t));
    },
    false,
  );
}

/** Transparent PNG: a coloured disc with a ring, fully transparent corners. */
export function transparentDataUrl(size: number): string {
  const c = (size - 1) / 2;
  return makePngDataUrl(
    size,
    size,
    (x, y) => {
      const r = Math.hypot(x - c, y - c) / (size / 2);
      if (r > 0.92) return [0, 0, 0, 0];
      if (r > 0.8) return [20, 20, 30, 255];
      return [220, 80 + Math.round(120 * (x / size)), 90, 255];
    },
    true,
  );
}

function hslToRgb(h: number, s: number, l: number): Pixel {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255), 255];
}
