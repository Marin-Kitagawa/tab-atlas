// Draws the Tab Atlas app icon at the sizes Chrome asks for, no dependencies.
// Three indented bars: the tab tree, drawn as the product's mark.
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

const INK = [19, 20, 22, 255];
const DIM = [190, 198, 202, 255];
const DIM2 = [140, 152, 158, 255];
const ACCENT = [111, 208, 224, 255];

function png(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crcTable = [];
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
    let c = 0xffffffff;
    for (const b of body) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE((c ^ 0xffffffff) >>> 0);
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// coverage of a rounded rectangle at a sample point
function cover(px, py, x, y, w, h, r) {
  const cx = Math.max(x + r, Math.min(px, x + w - r));
  const cy = Math.max(y + r, Math.min(py, y + h - r));
  const dx = px - cx;
  const dy = py - cy;
  if (px < x || py < y || px > x + w || py > y + h) return 0;
  return dx * dx + dy * dy <= r * r ? 1 : 0;
}

function draw(size) {
  const S = size * 4;
  const buf = Buffer.alloc(S * S * 4); // transparent
  const k = S / 128;
  const shapes = [
    // full ship: rounded square ground
    { c: INK, x: 4 * k, y: 4 * k, w: 120 * k, h: 120 * k, r: 28 * k },
    // three indented bars
    { c: DIM, x: 22 * k, y: 38 * k, w: 84 * k, h: 11 * k, r: 5.5 * k },
    { c: DIM2, x: 38 * k, y: 59 * k, w: 68 * k, h: 11 * k, r: 5.5 * k },
    { c: ACCENT, x: 54 * k, y: 80 * k, w: 52 * k, h: 11 * k, r: 5.5 * k },
    // a 2px guide tying the tree together
    { c: [64, 70, 74, 255], x: 24 * k, y: 38 * k, w: 2 * k, h: 53 * k, r: 1 * k },
  ];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let acc = [0, 0, 0, 0];
      for (let sy = 0; sy < 4; sy++) {
        for (let sx = 0; sx < 4; sx++) {
          const px = (x + (sx + 0.5) / 4) * 4;
          const py = (y + (sy + 0.5) / 4) * 4;
          for (const s of shapes) {
            if (cover(px, py, s.x, s.y, s.w, s.h, s.r)) {
              for (let i = 0; i < 4; i++) acc[i] += s.c[i] / 16;
            }
          }
        }
      }
      const o = (y * size + x) * 4;
      buf[o] = Math.round(acc[0]);
      buf[o + 1] = Math.round(acc[1]);
      buf[o + 2] = Math.round(acc[2]);
      buf[o + 3] = Math.round(acc[3]);
    }
  }
  return png(size, size, buf);
}

mkdirSync(new URL('../icons', import.meta.url), { recursive: true });
for (const size of [16, 32, 48, 128]) {
  writeFileSync(new URL(`../icons/icon${size}.png`, import.meta.url), draw(size));
}
console.log('icons written');
