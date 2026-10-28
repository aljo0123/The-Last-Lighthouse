// Generates the original pixel-art set for the Underground Tunnels.
//
// The set lives beside the other scene art in public/assets/art/{tiles,props}.
// Every pixel is drawn from scratch here so the set stays original,
// reproducible (all randomness comes from a fixed LCG seed) and inside the
// existing art pipeline.
//
// Usage: node scripts/generate-tunnels-art.mjs
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const OUT_ROOT = resolve(process.cwd(), "public/assets/art");

// ---------------------------------------------------------------------------
// PNG encoder (8-bit RGBA, non-interlaced)
// ---------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c;
  }
  return table;
})();

function crc32(buffer) {
  let crc = -1;
  for (let i = 0; i < buffer.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ -1) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typed = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typed), 0);
  return Buffer.concat([length, typed, crc]);
}

function encodePng(canvas) {
  const { width, height, data } = canvas;
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);

  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0;
    data.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw, { level: 9 })),
    pngChunk("IEND", Buffer.alloc(0))
  ]);
}

// ---------------------------------------------------------------------------
// Tiny pixel canvas
// ---------------------------------------------------------------------------

class Canvas {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.data = Buffer.alloc(width * height * 4);
  }

  set(x, y, color, alpha = 255) {
    const px = Math.round(x);
    const py = Math.round(y);
    if (px < 0 || py < 0 || px >= this.width || py >= this.height) {
      return;
    }
    const index = (py * this.width + px) * 4;
    const [r, g, b] = color;
    if (alpha >= 255) {
      this.data[index] = r;
      this.data[index + 1] = g;
      this.data[index + 2] = b;
      this.data[index + 3] = 255;
      return;
    }
    const source = alpha / 255;
    const destination = this.data[index + 3] / 255;
    const out = source + destination * (1 - source);
    if (out <= 0) {
      return;
    }
    this.data[index] = Math.round((r * source + this.data[index] * destination * (1 - source)) / out);
    this.data[index + 1] = Math.round((g * source + this.data[index] * destination * (1 - source)) / out);
    this.data[index + 2] = Math.round((b * source + this.data[index] * destination * (1 - source)) / out);
    this.data[index + 3] = Math.round(out * 255);
  }

  rect(x, y, width, height, color, alpha = 255) {
    for (let py = y; py < y + height; py += 1) {
      for (let px = x; px < x + width; px += 1) {
        this.set(px, py, color, alpha);
      }
    }
  }

  clear(x, y, width = 1, height = 1) {
    for (let py = y; py < y + height; py += 1) {
      for (let px = x; px < x + width; px += 1) {
        if (px < 0 || py < 0 || px >= this.width || py >= this.height) {
          continue;
        }
        const index = (py * this.width + px) * 4;
        this.data[index] = 0;
        this.data[index + 1] = 0;
        this.data[index + 2] = 0;
        this.data[index + 3] = 0;
      }
    }
  }

  outline(x, y, width, height, color, alpha = 255) {
    for (let px = x; px < x + width; px += 1) {
      this.set(px, y, color, alpha);
      this.set(px, y + height - 1, color, alpha);
    }
    for (let py = y; py < y + height; py += 1) {
      this.set(x, py, color, alpha);
      this.set(x + width - 1, py, color, alpha);
    }
  }

  line(x0, y0, x1, y1, color, alpha = 255) {
    let x = Math.round(x0);
    let y = Math.round(y0);
    const endX = Math.round(x1);
    const endY = Math.round(y1);
    const dx = Math.abs(endX - x);
    const dy = -Math.abs(endY - y);
    const stepX = x < endX ? 1 : -1;
    const stepY = y < endY ? 1 : -1;
    let error = dx + dy;
    while (true) {
      this.set(x, y, color, alpha);
      if (x === endX && y === endY) {
        break;
      }
      const doubled = 2 * error;
      if (doubled >= dy) {
        error += dy;
        x += stepX;
      }
      if (doubled <= dx) {
        error += dx;
        y += stepY;
      }
    }
  }

  disc(cx, cy, radius, color, alpha = 255) {
    const squared = radius * radius;
    for (let y = Math.floor(cy - radius); y <= Math.ceil(cy + radius); y += 1) {
      for (let x = Math.floor(cx - radius); x <= Math.ceil(cx + radius); x += 1) {
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy <= squared) {
          this.set(x, y, color, alpha);
        }
      }
    }
  }

  ellipse(cx, cy, rx, ry, color, alpha = 255) {
    const rxSquared = rx * rx;
    const rySquared = ry * ry;
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y += 1) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x += 1) {
        const dx = (x - cx) * (x - cx);
        const dy = (y - cy) * (y - cy);
        if (dx / rxSquared + dy / rySquared <= 1) {
          this.set(x, y, color, alpha);
        }
      }
    }
  }

  dither(x, y, width, height, colorA, colorB, ratio) {
    const pattern = [
      [0, 2, 0, 2],
      [3, 1, 3, 1],
      [0, 2, 0, 2],
      [3, 1, 3, 1]
    ];
    for (let py = y; py < y + height; py += 1) {
      for (let px = x; px < x + width; px += 1) {
        const threshold = pattern[((py % 4) + 4) % 4][((px % 4) + 4) % 4] / 4;
        this.set(px, py, ratio > threshold ? colorB : colorA);
      }
    }
  }
}

function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

// ---------------------------------------------------------------------------
// Shared palette — cold, wet, mineral. The tunnels read dark in NORMAL and
// warmed by lantern light in LIGHT, so the base tones stay desaturated.
// ---------------------------------------------------------------------------

const P = {
  shadow: [7, 11, 10],
  stoneDeep: [22, 30, 28],
  stoneDark: [36, 47, 44],
  stoneMid: [52, 66, 61],
  stoneLight: [74, 90, 83],
  stonePale: [98, 116, 106],
  stoneHighlight: [124, 142, 130],
  floorDeep: [24, 32, 30],
  floorDark: [34, 44, 41],
  floorMid: [46, 58, 53],
  floorLight: [62, 75, 68],
  floorPale: [80, 94, 85],
  woodDeep: [38, 28, 20],
  woodDark: [64, 48, 33],
  woodMid: [92, 70, 47],
  woodLight: [120, 94, 64],
  rust: [110, 64, 38],
  rustLight: [146, 92, 52],
  metalDeep: [30, 35, 34],
  metalDark: [52, 60, 58],
  metalMid: [76, 86, 82],
  metalLight: [104, 116, 110],
  metalPale: [136, 148, 140],
  cable: [24, 22, 20],
  cableLight: [48, 44, 38],
  waterDeep: [20, 48, 54],
  waterMid: [34, 74, 80],
  waterLight: [70, 118, 118],
  waterPale: [120, 165, 158],
  moss: [58, 82, 52],
  mossLight: [84, 112, 68],
  mineral: [96, 116, 88],
  mineralLight: [138, 160, 108],
  mineralPale: [186, 205, 150],
  bone: [168, 160, 132],
  paper: [184, 172, 138],
  paperDark: [140, 128, 100],
  ink: [50, 48, 38],
  lamp: [212, 172, 100]
};
// ---------------------------------------------------------------------------
// Tiles
// ---------------------------------------------------------------------------

function drawFloorTile() {
  const canvas = new Canvas(64, 64);
  const random = createRandom(0x0d3a11);
  const tones = [P.floorDark, P.floorMid, P.floorDeep, P.floorLight];

  canvas.rect(0, 0, 64, 64, P.floorDeep);

  // Irregular flagstones in a 2x2 arrangement with worn bevels.
  for (let row = 0; row < 2; row += 1) {
    for (let column = 0; column < 2; column += 1) {
      const x = column * 32;
      const y = row * 32;
      const tone = tones[row * 2 + column];
      canvas.rect(x + 1, y + 1, 30, 30, tone);
      canvas.rect(x + 1, y + 1, 30, 2, P.floorPale, 90);
      canvas.rect(x + 1, y + 29, 30, 2, P.shadow, 190);
      canvas.rect(x + 29, y + 1, 2, 30, P.shadow, 140);

      // Chipped corners so each slab reads hand-set.
      canvas.clear(x + 1, y + 1, 3, 1);
      canvas.clear(x + 1, y + 1, 1, 3);
      canvas.clear(x + 28, y + 30, 3, 1);

      // Silt and puddle stains.
      for (let mark = 0; mark < 6; mark += 1) {
        const mx = x + 4 + Math.floor(random() * 22);
        const my = y + 4 + Math.floor(random() * 22);
        canvas.rect(mx, my, 2 + Math.floor(random() * 5), 1, P.floorDeep, 120);
      }
      if (random() > 0.55) {
        canvas.rect(x + 6 + Math.floor(random() * 14), y + 8 + Math.floor(random() * 14), 8, 3, P.waterDeep, 60);
      }
    }
  }

  // A settling-grit trench runs across one edge, like the other floors.
  canvas.rect(0, 46, 64, 3, P.floorDeep, 220);
  canvas.rect(0, 45, 64, 1, P.floorLight, 70);
  for (let x = 5; x < 64; x += 18) {
    canvas.rect(x, 44, 10, 2, P.shadow, 130);
  }

  return canvas;
}

function drawWallTile() {
  const canvas = new Canvas(64, 64);
  const random = createRandom(0x097c05);

  canvas.rect(0, 0, 64, 64, P.stoneDeep);

  // Two rough ashlar blocks per tile, with chiselled facets and bevels.
  for (let column = 0; column < 2; column += 1) {
    const x = column * 32;
    const y = column === 0 ? 0 : 6;
    canvas.rect(x + 1, y + 1, 30, 26, P.stoneDark);
    canvas.rect(x + 1, y + 1, 30, 2, P.stoneLight, 170);
    canvas.rect(x + 1, y + 25, 30, 2, P.shadow, 210);
    canvas.rect(x + 29, y + 1, 2, 26, P.shadow, 150);
    canvas.line(x + 4, y + 8, x + 20, y + 6, P.stoneMid, 120);
    canvas.line(x + 6, y + 18, x + 24, y + 20, P.stoneDeep, 140);
    canvas.clear(x + 1, y + 1, 3, 1);
    canvas.clear(x + 28, y + 26, 3, 1);

    canvas.rect(x + 1, y + 29, 30, 34, column === 0 ? P.stoneMid : P.stoneDark);
    canvas.rect(x + 1, y + 29, 30, 2, P.stoneHighlight, 120);
    canvas.rect(x + 1, y + 61, 30, 2, P.shadow, 210);
    for (let crack = 0; crack < 3; crack += 1) {
      const cx = x + 4 + Math.floor(random() * 22);
      const cy = y + 32 + Math.floor(random() * 24);
      canvas.line(cx, cy, cx + 4 + Math.floor(random() * 4), cy + 2, P.stoneDeep, 150);
    }
  }

  // Mortar seams and damp moss in the lower joints.
  canvas.rect(0, 30, 64, 1, P.shadow, 200);
  for (let tuft = 0; tuft < 10; tuft += 1) {
    const x = 2 + Math.floor(random() * 58);
    canvas.set(x, 52 + Math.floor(random() * 10), random() > 0.5 ? P.moss : P.mossLight, 170);
  }

  return canvas;
}

// ---------------------------------------------------------------------------
// Structural props
// ---------------------------------------------------------------------------

function drawSupport() {
  // Heavy timber pit prop: post, foot, crossbeam braces.
  const canvas = new Canvas(72, 176);
  const random = createRandom(0x0c4d09);

  canvas.ellipse(36, 170, 28, 5, P.shadow, 110);

  // Main post.
  canvas.rect(28, 10, 16, 156, P.woodDark);
  canvas.rect(28, 10, 4, 156, P.woodLight, 190);
  canvas.rect(40, 10, 4, 156, P.woodDeep);
  for (let knot = 0; knot < 6; knot += 1) {
    canvas.rect(30, 20 + knot * 24, 12, 2, P.woodDeep, 170);
  }

  // Crossbeam across the top.
  canvas.rect(4, 2, 64, 12, P.woodMid);
  canvas.rect(4, 2, 64, 2, P.woodLight);
  canvas.rect(4, 12, 64, 2, P.woodDeep);
  canvas.rect(8, 14, 10, 6, P.metalDark);
  canvas.rect(54, 14, 10, 6, P.metalDark);
  canvas.set(11, 16, P.metalPale);
  canvas.set(57, 16, P.metalPale);

  // Diagonal braces down to the foot.
  canvas.line(30, 40, 12, 120, P.woodDark, 230);
  canvas.line(34, 40, 16, 120, P.woodDeep, 200);
  canvas.line(42, 40, 60, 120, P.woodDark, 230);
  canvas.line(38, 40, 56, 120, P.woodDeep, 200);

  // Iron foot plate and bolts.
  canvas.rect(16, 158, 40, 8, P.metalDark);
  canvas.rect(16, 158, 40, 2, P.metalLight, 160);
  canvas.rect(16, 164, 40, 2, P.shadow);
  canvas.rect(20, 160, 3, 3, P.metalDeep);
  canvas.rect(49, 160, 3, 3, P.metalDeep);

  // Damp and moss near the base.
  for (let mark = 0; mark < 12; mark += 1) {
    canvas.set(20 + Math.floor(random() * 32), 140 + Math.floor(random() * 24), random() > 0.5 ? P.moss : P.woodDeep, 160);
  }

  return canvas;
}

function drawPipeRun() {
  // A horizontal run of corroded iron pipe with joints and a drip.
  const canvas = new Canvas(192, 48);
  const random = createRandom(0x0b5a14);

  canvas.rect(6, 16, 180, 14, P.metalDark);
  canvas.rect(6, 16, 180, 3, P.metalLight, 180);
  canvas.rect(6, 27, 180, 3, P.shadow, 220);
  canvas.rect(6, 16, 2, 14, P.shadow);

  // Flanged joints.
  [34, 96, 158].forEach((x) => {
    canvas.rect(x, 12, 10, 22, P.metalMid);
    canvas.rect(x, 12, 10, 2, P.metalLight, 170);
    canvas.rect(x, 32, 10, 2, P.shadow);
    canvas.rect(x + 2, 15, 2, 16, P.metalDeep, 160);
  });

  // A valve wheel on the middle joint.
  canvas.disc(101, 10, 8, P.rust);
  canvas.disc(101, 10, 5, P.rustLight);
  canvas.disc(101, 10, 2, P.metalDeep);
  canvas.line(101, 4, 101, 16, P.metalDeep, 180);

  // Rust streaks and mineral drips down from the pipe.
  for (let streak = 0; streak < 10; streak += 1) {
    const x = 10 + Math.floor(random() * 172);
    canvas.rect(x, 30 + Math.floor(random() * 4), 2, 6 + Math.floor(random() * 14), P.rust, 120 + Math.floor(random() * 60));
  }
  canvas.rect(140, 30, 2, 16, P.waterMid, 150);
  canvas.set(140, 47, P.waterLight, 190);

  return canvas;
}

function drawPipeVertical() {
  // A vertical standpipe with a bracket, for wall mounting.
  const canvas = new Canvas(40, 160);
  const random = createRandom(0x0a6612);

  canvas.rect(14, 4, 12, 150, P.metalDark);
  canvas.rect(14, 4, 3, 150, P.metalLight, 170);
  canvas.rect(23, 4, 3, 150, P.shadow, 210);

  // Wall brackets.
  [30, 96].forEach((y) => {
    canvas.rect(4, y, 32, 8, P.metalMid);
    canvas.rect(4, y, 32, 2, P.metalLight, 150);
    canvas.rect(4, y + 8, 4, 6, P.metalDeep);
  });

  // Elbow at the bottom and a rusted drip stain.
  canvas.rect(10, 148, 20, 10, P.metalMid);
  canvas.rect(10, 148, 20, 2, P.metalLight, 140);
  for (let streak = 0; streak < 6; streak += 1) {
    canvas.set(16 + Math.floor(random() * 8), 40 + Math.floor(random() * 100), P.rust, 150);
  }

  return canvas;
}

// ---------------------------------------------------------------------------
// Environmental props
// ---------------------------------------------------------------------------

function drawCrate() {
  // Water-stained supply crate, stencilled for the old works.
  const canvas = new Canvas(64, 64);
  const random = createRandom(0x0e7407);

  canvas.ellipse(32, 60, 26, 4, P.shadow, 110);
  canvas.rect(6, 10, 52, 46, P.woodDark);
  canvas.rect(6, 10, 52, 3, P.woodLight);
  canvas.rect(6, 53, 52, 3, P.shadow);
  canvas.outline(6, 10, 52, 46, P.woodDeep);
  canvas.rect(6, 24, 52, 3, P.woodDeep, 200);
  canvas.rect(6, 40, 52, 3, P.woodDeep, 200);
  canvas.rect(10, 10, 4, 46, P.woodMid, 170);
  canvas.rect(50, 10, 4, 46, P.woodMid, 170);

  // Stencil band and water tide-mark.
  canvas.rect(14, 28, 22, 8, P.paperDark, 170);
  canvas.rect(16, 30, 14, 1, P.ink, 160);
  canvas.rect(16, 33, 9, 1, P.ink, 130);
  canvas.rect(8, 48, 48, 3, P.moss, 90);

  for (let mark = 0; mark < 10; mark += 1) {
    canvas.set(9 + Math.floor(random() * 44), 13 + Math.floor(random() * 40), P.woodDeep, 90);
  }

  return canvas;
}

function drawBarrel() {
  const canvas = new Canvas(56, 72);
  const random = createRandom(0x0f8204);

  canvas.ellipse(28, 68, 22, 4, P.shadow, 110);
  canvas.rect(8, 8, 40, 58, P.woodDark);
  canvas.rect(8, 8, 40, 3, P.woodLight, 200);
  canvas.rect(8, 63, 40, 3, P.shadow);
  canvas.ellipse(28, 10, 20, 6, P.woodMid);
  canvas.ellipse(28, 10, 20, 6, P.woodDeep, 60);
  canvas.ellipse(28, 10, 14, 4, P.woodDeep);

  // Iron hoops.
  [18, 40, 58].forEach((y) => {
    canvas.rect(6, y, 44, 4, P.metalDark);
    canvas.rect(6, y, 44, 1, P.metalLight, 160);
  });

  // Stave lines and damp.
  for (let stave = 0; stave < 4; stave += 1) {
    canvas.rect(12 + stave * 9, 12, 1, 52, P.woodDeep, 150);
  }
  for (let mark = 0; mark < 9; mark += 1) {
    canvas.set(10 + Math.floor(random() * 36), 14 + Math.floor(random() * 50), P.moss, 130);
  }

  return canvas;
}

function drawLantern() {
  // A hooded works lantern on a small hook bracket.
  const canvas = new Canvas(36, 56);

  canvas.line(4, 6, 16, 6, P.metalDark);
  canvas.line(16, 6, 16, 14, P.metalDark);
  canvas.rect(12, 14, 12, 4, P.metalDeep);
  canvas.rect(9, 18, 18, 24, P.metalDark);
  canvas.rect(11, 20, 14, 20, P.metalDeep);
  canvas.rect(13, 22, 10, 14, P.lamp, 220);
  canvas.rect(15, 24, 6, 10, [244, 214, 150], 230);
  canvas.rect(9, 42, 18, 4, P.metalMid);
  canvas.rect(13, 46, 10, 6, P.metalDeep);
  canvas.set(17, 50, P.shadow);

  // Light spill beneath the hood.
  canvas.line(11, 44, 7, 54, P.lamp, 70);
  canvas.line(25, 44, 29, 54, P.lamp, 70);

  return canvas;
}

function drawDebris() {
  // Rubble scatter: broken stone, grit, a shard of timber.
  const canvas = new Canvas(72, 40);
  const random = createRandom(0x0a9002);

  canvas.ellipse(36, 36, 30, 4, P.shadow, 90);

  canvas.rect(10, 20, 18, 12, P.stoneMid);
  canvas.rect(10, 20, 18, 2, P.stoneLight, 170);
  canvas.rect(10, 30, 18, 2, P.shadow);
  canvas.line(14, 24, 22, 28, P.stoneDeep, 160);

  canvas.rect(34, 26, 12, 8, P.stoneDark);
  canvas.rect(34, 26, 12, 2, P.stoneMid, 160);

  canvas.rect(50, 22, 14, 10, P.woodDark);
  canvas.rect(50, 22, 14, 2, P.woodLight, 150);
  canvas.line(52, 28, 62, 30, P.woodDeep, 170);

  for (let grit = 0; grit < 26; grit += 1) {
    const x = 6 + Math.floor(random() * 60);
    const y = 30 + Math.floor(random() * 8);
    canvas.set(x, y, random() > 0.5 ? P.stoneDeep : P.stoneMid, 180);
  }

  return canvas;
}

function drawMossPatch() {
  const canvas = new Canvas(64, 32);
  const random = createRandom(0x079e0d);

  for (let tuft = 0; tuft < 60; tuft += 1) {
    const x = 4 + Math.floor(random() * 56);
    const y = 8 + Math.floor(random() * 20);
    const tone = random() > 0.6 ? P.mossLight : P.moss;
    canvas.rect(x, y, 2 + Math.floor(random() * 4), 1 + Math.floor(random() * 2), tone, 140 + Math.floor(random() * 80));
  }

  return canvas;
}

function drawWaterPool() {
  // A shallow sump of standing water with a stone lip.
  const canvas = new Canvas(160, 72);
  const random = createRandom(0x06ac06);

  canvas.ellipse(80, 40, 74, 26, P.shadow, 130);
  canvas.ellipse(80, 40, 68, 22, P.waterDeep);
  canvas.ellipse(80, 40, 60, 18, P.waterMid);
  canvas.dither(30, 26, 100, 28, P.waterMid, P.waterDeep, 0.4);

  // Pale ripples and a drip ring.
  for (let ripple = 0; ripple < 6; ripple += 1) {
    const x = 22 + Math.floor(random() * 116);
    const y = 28 + Math.floor(random() * 24);
    canvas.rect(x, y, 10 + Math.floor(random() * 16), 1, P.waterLight, 150);
  }
  canvas.disc(80, 40, 8, P.shadow, 30);
  canvas.disc(80, 40, 8, P.shadow, 0);

  // Stone lip around the edge.
  for (let angle = 0; angle < 24; angle += 1) {
    const px = 80 + Math.cos(angle / 24 * Math.PI * 2) * 72;
    const py = 40 + Math.sin(angle / 24 * Math.PI * 2) * 25;
    if (random() > 0.4) {
      canvas.rect(px - 2, py - 2, 4 + Math.floor(random() * 3), 3, P.stoneDark, 200);
    }
  }

  return canvas;
}

// ---------------------------------------------------------------------------
// Story-adjacent props (interactive objects keep their hitboxes in main.js;
// these only supply the visual body)
// ---------------------------------------------------------------------------

function drawWallSymbols() {
  // The carved crescent / eye / tower panel the puzzle reads.
  const canvas = new Canvas(96, 96);
  const random = createRandom(0x05ba0b);

  canvas.rect(6, 6, 84, 84, P.stoneDark);
  canvas.rect(6, 6, 84, 3, P.stoneLight, 160);
  canvas.rect(6, 87, 84, 3, P.shadow, 210);
  canvas.rect(87, 6, 3, 84, P.shadow, 150);
  canvas.dither(10, 12, 76, 72, P.stoneDark, P.stoneMid, 0.3);

  // Crescent.
  canvas.disc(30, 30, 12, P.stoneDeep);
  canvas.disc(34, 30, 11, P.stoneDark);
  canvas.line(26, 24, 30, 20, P.bone, 220);
  canvas.line(30, 20, 35, 24, P.bone, 200);

  // Open eye.
  canvas.ellipse(62, 34, 11, 6, P.stoneDeep);
  canvas.disc(62, 34, 4, P.bone, 200);
  canvas.set(62, 34, P.shadow);

  // Tower.
  canvas.rect(44, 56, 10, 22, P.stoneDeep);
  canvas.rect(42, 54, 14, 4, P.stoneDeep);
  canvas.rect(46, 48, 6, 6, P.stoneDeep);

  // Connecting grooves.
  canvas.line(40, 30, 52, 32, P.bone, 150);
  canvas.line(60, 42, 52, 56, P.bone, 130);
  canvas.line(48, 62, 36, 44, P.bone, 110);

  for (let mark = 0; mark < 14; mark += 1) {
    canvas.set(8 + Math.floor(random() * 80), 8 + Math.floor(random() * 80), P.stoneDeep, 120);
  }

  return canvas;
}

function drawMaintenanceLog() {
  // A battered logbook on a small reading ledge.
  const canvas = new Canvas(72, 88);

  canvas.ellipse(36, 84, 28, 4, P.shadow, 100);
  canvas.rect(14, 60, 44, 12, P.woodDark);
  canvas.rect(14, 60, 44, 2, P.woodLight, 170);
  canvas.rect(18, 64, 6, 8, P.metalDeep);

  canvas.rect(18, 12, 36, 48, P.woodDark);
  canvas.rect(20, 14, 32, 44, P.woodMid);
  canvas.rect(22, 16, 28, 40, P.paperDark);
  canvas.rect(24, 18, 24, 36, P.paper);
  canvas.rect(27, 22, 16, 2, P.ink, 160);
  canvas.rect(27, 27, 18, 1, P.ink, 130);
  canvas.rect(27, 31, 13, 1, P.ink, 110);
  canvas.rect(27, 35, 17, 1, P.ink, 100);
  canvas.rect(24, 12, 24, 3, P.rust, 120);

  return canvas;
}

function drawBrokenEquipment() {
  // A dead machine: torn panel, exposed cables, a dead lamp.
  const canvas = new Canvas(112, 80);
  const random = createRandom(0x04c60a);

  canvas.ellipse(56, 76, 48, 5, P.shadow, 110);

  canvas.rect(14, 20, 76, 48, P.metalDeep);
  canvas.rect(16, 22, 72, 44, P.metalDark);
  canvas.rect(16, 22, 72, 3, P.metalLight, 130);
  canvas.rect(16, 63, 72, 3, P.shadow);
  canvas.rect(40, 8, 34, 14, P.metalDeep);
  canvas.rect(42, 10, 30, 10, P.metalDark);
  canvas.rect(48, 12, 14, 6, P.metalDeep, 220);

  // Torn side panel.
  canvas.rect(58, 30, 26, 30, P.metalDeep);
  for (let tear = 0; tear < 5; tear += 1) {
    canvas.set(57 + tear * 5, 30 + (tear % 2) * 3, P.shadow);
  }
  canvas.line(60, 34, 74, 46, P.cable, 220);
  canvas.line(62, 40, 78, 50, P.cableLight, 200);
  canvas.line(60, 48, 70, 56, P.cable, 200);

  // Dead indicator lamp and a cracked dial.
  canvas.disc(28, 32, 5, P.metalDeep);
  canvas.disc(28, 32, 3, P.shadow);
  canvas.rect(22, 44, 14, 12, P.metalDeep);
  canvas.rect(24, 46, 10, 8, P.metalDark);
  canvas.line(26, 52, 32, 48, P.metalMid, 170);

  for (let mark = 0; mark < 12; mark += 1) {
    canvas.set(18 + Math.floor(random() * 68), 24 + Math.floor(random() * 40), P.rust, 140);
  }

  return canvas;
}

function drawSealedDoor() {
  // The sealed stone doorway with its three-marker lintel.
  const canvas = new Canvas(96, 160);
  const random = createRandom(0x03d208);

  canvas.rect(10, 8, 76, 148, P.stoneMid);
  canvas.rect(10, 8, 76, 4, P.stoneHighlight, 160);
  canvas.rect(10, 152, 76, 4, P.shadow);
  canvas.rect(10, 8, 4, 148, P.stoneLight, 120);
  canvas.rect(82, 8, 4, 148, P.shadow, 160);

  // Central slab seam and binding band.
  canvas.rect(10, 66, 76, 5, P.stoneDeep, 220);
  canvas.rect(10, 100, 76, 4, P.stoneDeep, 180);
  canvas.rect(38, 8, 20, 148, P.stoneDark, 110);

  // Three marker bosses.
  [36, 76, 116].forEach((y) => {
    canvas.disc(48, y, 9, P.stoneDeep);
    canvas.disc(48, y, 6, P.stoneDark);
    canvas.disc(48, y, 2, P.stoneHighlight, 180);
  });

  for (let crack = 0; crack < 5; crack += 1) {
    const cx = 16 + Math.floor(random() * 60);
    const cy = 14 + Math.floor(random() * 130);
    canvas.line(cx, cy, cx + 3, cy + 8, P.stoneDeep, 170);
  }

  return canvas;
}

// ---------------------------------------------------------------------------
// Deep-chamber props
// ---------------------------------------------------------------------------

function drawResonanceCore() {
  // The mineral core the deep chamber is built around.
  const canvas = new Canvas(64, 80);
  const random = createRandom(0x02de06);

  canvas.ellipse(32, 76, 24, 4, P.shadow, 110);
  canvas.rect(14, 60, 36, 12, P.stoneDark);
  canvas.rect(14, 60, 36, 2, P.stoneLight, 150);
  canvas.rect(22, 48, 20, 14, P.stoneMid);
  canvas.rect(22, 48, 20, 2, P.stoneLight, 130);

  canvas.disc(32, 32, 16, P.mineral);
  canvas.disc(32, 32, 12, P.mineralLight);
  canvas.disc(32, 32, 6, P.mineralPale);
  canvas.line(24, 26, 40, 38, P.shadow, 110);
  canvas.line(26, 40, 38, 24, P.mineralPale, 130);

  for (let fleck = 0; fleck < 10; fleck += 1) {
    canvas.set(20 + Math.floor(random() * 24), 20 + Math.floor(random() * 24), P.mineralPale, 160);
  }

  return canvas;
}

function drawSurveyRecord() {
  // The survey field record case with its brass clasp.
  const canvas = new Canvas(72, 48);

  canvas.ellipse(36, 44, 28, 4, P.shadow, 100);
  canvas.rect(10, 8, 52, 32, P.woodDark);
  canvas.rect(10, 8, 52, 2, P.woodLight, 170);
  canvas.rect(10, 36, 52, 4, P.shadow);
  canvas.rect(14, 12, 44, 24, P.woodMid);
  canvas.rect(18, 16, 36, 16, P.paper);
  canvas.rect(20, 18, 22, 2, P.ink, 160);
  canvas.rect(20, 23, 28, 1, P.ink, 130);
  canvas.rect(20, 27, 18, 1, P.ink, 110);
  canvas.rect(58, 20, 6, 8, P.metalMid);
  canvas.set(60, 23, P.lamp);

  return canvas;
}

function drawReturnChain() {
  // A wall-mounted chain and hook for the quick-return interaction.
  const canvas = new Canvas(40, 128);

  canvas.rect(8, 4, 24, 10, P.metalDark);
  canvas.rect(8, 4, 24, 2, P.metalLight, 150);
  canvas.rect(16, 12, 8, 8, P.metalDeep);

  for (let link = 0; link < 9; link += 1) {
    const y = 22 + link * 11;
    const sway = link % 2 ? 3 : -3;
    canvas.rect(18 + sway, y, 6, 8, P.metalMid);
    canvas.rect(19 + sway, y + 2, 4, 4, P.metalDeep);
  }

  canvas.rect(12, 120, 18, 6, P.metalDark);
  canvas.rect(12, 120, 18, 1, P.metalLight, 140);

  return canvas;
}

function drawStationPortal() {
  // The marked North Shelf passage frame.
  const canvas = new Canvas(80, 168);

  canvas.rect(6, 6, 68, 158, P.stoneDark);
  canvas.rect(6, 6, 68, 3, P.stoneLight, 140);
  canvas.rect(6, 160, 68, 4, P.shadow);
  canvas.rect(22, 6, 36, 158, P.shadow, 140);
  canvas.rect(26, 6, 28, 158, P.shadow, 90);
  canvas.rect(6, 30, 68, 4, P.stoneDeep, 180);
  canvas.rect(6, 132, 68, 4, P.stoneDeep, 160);
  canvas.disc(40, 20, 5, P.mineralLight, 180);

  return canvas;
}

// ---------------------------------------------------------------------------
// Write the set
// ---------------------------------------------------------------------------

const assets = [
  ["tiles/tile-tunnels-floor.png", drawFloorTile()],
  ["tiles/tile-tunnels-wall.png", drawWallTile()],
  ["props/tu-support.png", drawSupport()],
  ["props/tu-pipe-run.png", drawPipeRun()],
  ["props/tu-pipe-vertical.png", drawPipeVertical()],
  ["props/tu-crate.png", drawCrate()],
  ["props/tu-barrel.png", drawBarrel()],
  ["props/tu-lantern.png", drawLantern()],
  ["props/tu-debris.png", drawDebris()],
  ["props/tu-moss-patch.png", drawMossPatch()],
  ["props/tu-water-pool.png", drawWaterPool()],
  ["props/tu-wall-symbols.png", drawWallSymbols()],
  ["props/tu-maintenance-log.png", drawMaintenanceLog()],
  ["props/tu-broken-equipment.png", drawBrokenEquipment()],
  ["props/tu-sealed-door.png", drawSealedDoor()],
  ["props/tu-resonance-core.png", drawResonanceCore()],
  ["props/tu-survey-record.png", drawSurveyRecord()],
  ["props/tu-return-chain.png", drawReturnChain()],
  ["props/tu-station-portal.png", drawStationPortal()]
];

for (const [relative, canvas] of assets) {
  const target = resolve(OUT_ROOT, relative);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, encodePng(canvas));
  console.log(`wrote ${relative} (${canvas.width}x${canvas.height})`);
}

console.log(`\n${assets.length} assets written to ${OUT_ROOT}`);
