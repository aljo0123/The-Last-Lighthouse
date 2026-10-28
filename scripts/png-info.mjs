// Prints the size, colour type and a colour histogram for PNG assets so the
// generated artwork can be sanity-checked without an image dependency.
// Usage: node scripts/png-info.mjs <file.png> [more.png ...]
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

const hex = (value) => value.toString(16).padStart(2, "0");

for (const file of process.argv.slice(2)) {
  const { width, height, channels, pixels } = readPng(file);
  const counts = new Map();
  let transparent = 0;
  for (let i = 0; i < width * height; i += 1) {
    const o = i * channels;
    if (channels === 4 && pixels[o + 3] < 255) {
      transparent += 1;
      continue;
    }
    const key = `${hex(pixels[o])}${hex(pixels[o + 1])}${hex(pixels[o + 2])}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const total = width * height;
  const top = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([color, count]) => `#${color} ${(100 * count / total).toFixed(1)}%`)
    .join("  ");
  console.log(
    `${file}\n  ${width}x${height} ch=${channels} transparent=${(100 * transparent / total).toFixed(1)}%`
  );
  console.log(`  ${top}`);
}
