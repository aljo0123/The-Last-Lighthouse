// Prints a PNG as a coarse ASCII map so the artwork can be checked without
// opening an image viewer. Usage: node scripts/png-ascii.mjs <file.png> [cols]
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
    } else if (type === "IDAT") {
      idat.push(data);
    }
    offset += 12 + length;
  }

  if (bitDepth !== 8 || (colorType !== 6 && colorType !== 2)) {
    throw new Error(`unsupported PNG depth=${bitDepth} color=${colorType}`);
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
const cols = Number(process.argv[3] ?? 96);
const { width, height, channels, pixels } = readPng(file);
const rows = Math.max(1, Math.round((cols * height) / width / 2));

const ramp = " .:-=+*#%@";
console.log(`${file} ${width}x${height} -> ${cols}x${rows}`);

for (let ry = 0; ry < rows; ry += 1) {
  let line = "";
  for (let rx = 0; rx < cols; rx += 1) {
    const x = Math.min(width - 1, Math.floor(((rx + 0.5) / cols) * width));
    const y = Math.min(height - 1, Math.floor(((ry + 0.5) / rows) * height));
    const o = (y * width + x) * channels;
    if (channels === 4 && pixels[o + 3] < 40) {
      line += " ";
      continue;
    }
    const lum = 0.2126 * pixels[o] + 0.7152 * pixels[o + 1] + 0.0722 * pixels[o + 2];
    line += ramp[Math.min(ramp.length - 1, Math.floor((lum / 255) * ramp.length))];
  }
  console.log(`|${line}|`);
}
