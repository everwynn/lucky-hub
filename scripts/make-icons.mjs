/**
 * 生成 apple-touch-icon.png（180×180）。
 *
 * iOS 不认 SVG 图标，`添加到主屏幕` 需要一张 PNG；而项目没有任何图像库依赖，
 * 所以这里用 zlib 手写最小 PNG 编码器，图案与 public/favicon.svg 一致：
 * 红色圆角方块 + 白色号码球 + 左上角高光。
 *
 * 4×4 超采样抗锯齿，仅在图标设计变化时需要重跑：
 *   node scripts/make-icons.mjs
 */
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SIZE = 180;
const SUPERSAMPLE = 4;

const BG = [217, 43, 43]; // #d92b2b，与 tailwind 的 lucky-red 一致
const FG = [255, 255, 255];
/** 高光：白球上叠一层 16% 的红，模拟 SVG 里的 fill-opacity */
const HIGHLIGHT = BG.map((v, i) => Math.round(FG[i] * 0.84 + v * 0.16));

const CENTER = SIZE / 2;
const CORNER = SIZE * 0.22; // 与 SVG 的 rx 14/64 对齐
const BALL_R = SIZE * 0.25; // 与 SVG 的 r 16/64 对齐
const DOT_R = SIZE * 0.07;
const DOT_X = CENTER - BALL_R * 0.375;
const DOT_Y = CENTER - BALL_R * 0.375;

const inRoundRect = (x, y) => {
  if (x < 0 || y < 0 || x > SIZE || y > SIZE) return false;
  const dx = Math.max(CORNER - x, 0, x - (SIZE - CORNER));
  const dy = Math.max(CORNER - y, 0, y - (SIZE - CORNER));
  return dx * dx + dy * dy <= CORNER * CORNER;
};

const inCircle = (x, y, cx, cy, r) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;

/** 单点采样：返回 [r, g, b, a]，a 为 0 表示透明 */
function shade(x, y) {
  if (!inRoundRect(x, y)) return [0, 0, 0, 0];
  if (!inCircle(x, y, CENTER, CENTER, BALL_R)) return [...BG, 255];
  if (inCircle(x, y, DOT_X, DOT_Y, DOT_R)) return [...HIGHLIGHT, 255];
  return [...FG, 255];
}

const pixels = Buffer.alloc(SIZE * SIZE * 4);
for (let py = 0; py < SIZE; py++) {
  for (let px = 0; px < SIZE; px++) {
    let r = 0;
    let g = 0;
    let b = 0;
    let a = 0;
    for (let sy = 0; sy < SUPERSAMPLE; sy++) {
      for (let sx = 0; sx < SUPERSAMPLE; sx++) {
        const [cr, cg, cb, ca] = shade(px + (sx + 0.5) / SUPERSAMPLE, py + (sy + 0.5) / SUPERSAMPLE);
        // 按预乘 alpha 累加，边缘才不会出现一圈黑边
        const w = ca / 255;
        r += cr * w;
        g += cg * w;
        b += cb * w;
        a += ca;
      }
    }
    const n = SUPERSAMPLE * SUPERSAMPLE;
    const alpha = a / n;
    const scale = alpha > 0 ? 255 / a : 0;
    const off = (py * SIZE + px) * 4;
    pixels[off] = Math.round(r * scale);
    pixels[off + 1] = Math.round(g * scale);
    pixels[off + 2] = Math.round(b * scale);
    pixels[off + 3] = Math.round(alpha);
  }
}

// PNG 每行前多一个 filter 字节，这里统一用 0（None）
const raw = Buffer.alloc(SIZE * (SIZE * 4 + 1));
for (let y = 0; y < SIZE; y++) {
  raw[y * (SIZE * 4 + 1)] = 0;
  pixels.copy(raw, y * (SIZE * 4 + 1) + 1, y * SIZE * 4, (y + 1) * SIZE * 4);
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // color type: RGBA

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);

const out = join(process.cwd(), 'public', 'apple-touch-icon.png');
writeFileSync(out, png);
console.log(`wrote ${out} (${(png.length / 1024).toFixed(1)} KB)`);
