// Minimal PNG stats reader (8-bit RGB/RGBA, non-interlaced) used to sanity-check
// generated artwork without image dependencies.
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";

const file = process.argv[2];
const buf = readFileSync(file);

let offset = 8;
let width = 0;
let height = 0;
let bitDepth = 0;
let colorType = 0;
const idat = [];

while (offset < buf.length) {
  const length = buf.readUInt32BE(offset);
  const type = buf.toString("ascii", offset + 4, offset + 8);
  const data = buf.subarray(offset + 8, offset + 8 + length);
  if (type === "IHDR") {
    width = data.readUInt32BE(0);
    height = data.readUInt32BE(4);
    bitDepth = data[8];
    colorType = data[9];
    if (data[12] !== 0) throw new Error("interlaced PNG not supported");
  } else if (type === "IDAT") {
    idat.push(data);
  }
  offset += 12 + length;
}

if (bitDepth !== 8 || (colorType !== 6 && colorType !== 2)) {
  throw new Error(`unsupported PNG format depth=${bitDepth} color=${colorType}`);
}

const channels = colorType === 6 ? 4 : 3;
const stride = width * channels;
const raw = inflateSync(Buffer.concat(idat));
const pixels = Buffer.alloc(height * stride);

let prev = Buffer.alloc(stride);
let pos = 0;
for (let y = 0; y < height; y += 1) {
  const filter = raw[pos];
  pos += 1;
  const line = raw.subarray(pos, pos + stride);
  pos += stride;
  const current = Buffer.alloc(stride);
  for (let x = 0; x < stride; x += 1) {
    const a = x >= channels ? current[x - channels] : 0;
    const b = prev[x];
    const c = x >= channels ? prev[x - channels] : 0;
    let value = line[x];
    if (filter === 1) value = (value + a) & 255;
    else if (filter === 2) value = (value + b) & 255;
    else if (filter === 3) value = (value + ((a + b) >> 1)) & 255;
    else if (filter === 4) {
      const p = a + b - c;
      const pa = Math.abs(p - a);
      const pb = Math.abs(p - b);
      const pc = Math.abs(p - c);
      value = (value + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
    }
    current[x] = value;
  }
  current.copy(pixels, y * stride);
  prev = current;
}

const regions = process.argv[3]
  ? JSON.parse(readFileSync(process.argv[3], "utf8"))
  : {
      skyTop: [0, 0, 1920, 300],
      skyHorizon: [0, 420, 1920, 555],
      sea: [0, 560, 1100, 700],
      headland: [1250, 450, 1900, 700],
      lamp: [1470, 240, 1550, 310],
      lampWide: [1400, 180, 1620, 360],
      village: [350, 600, 1250, 780],
      path: [700, 850, 1050, 1100],
      foreground: [0, 950, 1920, 1080],
      tree: [0, 540, 240, 880],
      whole: [0, 0, 1920, 1080]
    };
const stats = (x0, y0, x1, y1) => {
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  let bright = 0;
  let dark = 0;
  for (let y = y0; y < y1; y += 2) {
    for (let x = x0; x < x1; x += 2) {
      const i = (y * width + x) * channels;
      const pr = pixels[i];
      const pg = pixels[i + 1];
      const pb = pixels[i + 2];
      r += pr;
      g += pg;
      b += pb;
      const lum = 0.2126 * pr + 0.7152 * pg + 0.0722 * pb;
      if (lum > 180) bright += 1;
      if (lum < 26) dark += 1;
      n += 1;
    }
  }
  return {
    mean: [r / n, g / n, b / n].map((v) => Math.round(v)),
    brightPct: +(100 * bright / n).toFixed(2),
    darkPct: +(100 * dark / n).toFixed(2)
  };
};

console.log(`size ${width}x${height}`);
for (const [name, box] of Object.entries(regions)) {
  console.log(name.padEnd(18), JSON.stringify(stats(...box)));
}
