// Prints the dominant palette of an image as a small colour grid so the
// reference artwork can be compared with generated assets.
// Usage: node scripts/png-palette.mjs <file.png> [cols] [rows]
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";

function readPng(file) {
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

  return { width, height, channels, pixels };
}

const file = process.argv[2];
const cols = Number(process.argv[3] ?? 32);
const rows = Number(process.argv[4] ?? 24);
const { width, height, channels, pixels } = readPng(file);

const hex = (value) => value.toString(16).padStart(2, "0");

// Build a quantised palette from the image.
const buckets = new Map();
for (let y = 0; y < height; y += 1) {
  for (let x = 0; x < width; x += 1) {
    const o = (y * width + x) * channels;
    if (channels === 4 && pixels[o + 3] < 255) continue;
    const key = `${hex(pixels[o])}${hex(pixels[o + 1])}${hex(pixels[o + 2])}`;
    buckets.set(key, (buckets.get(key) ?? 0) + 1);
  }
}

const sorted = [...buckets.entries()].sort((a, b) => b[1] - a[1]);
console.log(`${file} ${width}x${height} unique=${sorted.length}`);
console.log("top colours:");
for (const [color, count] of sorted.slice(0, 24)) {
  console.log(`  #${color} ${(100 * count / (width * height)).toFixed(2)}%`);
}

// ASCII luminance map so the composition can be read without the image.
const chars = " .:-=+*#%@";
console.log("\nluminance map:");
for (let ry = 0; ry < rows; ry += 1) {
  let line = "";
  for (let rx = 0; rx < cols; rx += 1) {
    const x = Math.floor(((rx + 0.5) / cols) * width);
    const y = Math.floor(((ry + 0.5) / rows) * height);
    const o = (y * width + x) * channels;
    const lum = 0.2126 * pixels[o] + 0.7152 * pixels[o + 1] + 0.0722 * pixels[o + 2];
    line += chars[Math.min(chars.length - 1, Math.floor((lum / 255) * chars.length))];
  }
  console.log(`  |${line}|`);
}
