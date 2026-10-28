// Generates the original pixel-art set for the Observatory.
//
// The set lives beside the other scene art in public/assets/art/{tiles,props}.
// Every pixel is drawn from scratch here so the set stays original,
// reproducible (all randomness comes from a fixed LCG seed) and inside the
// existing art pipeline.
//
// Usage: node scripts/generate-observatory-art.mjs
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

  rect(x, y, width, height, color, alpha = 255) {
    for (let py = y; py < y + height; py += 1) {
      for (let px = x; px < x + width; px += 1) {
        this.set(px, py, color, alpha);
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
        if (rxSquared === 0 || rySquared === 0) {
          continue;
        }
        if (dx / rxSquared + dy / rySquared <= 1) {
          this.set(x, y, color, alpha);
        }
      }
    }
  }

  ring(cx, cy, radius, thickness, color, alpha = 255) {
    const outer = radius * radius;
    const inner = (radius - thickness) * (radius - thickness);
    for (let y = Math.floor(cy - radius); y <= Math.ceil(cy + radius); y += 1) {
      for (let x = Math.floor(cx - radius); x <= Math.ceil(cx + radius); x += 1) {
        const dx = x - cx;
        const dy = y - cy;
        const squared = dx * dx + dy * dy;
        if (squared <= outer && squared >= inner) {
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
// Shared palette — night-chamber brass and indigo. Warm brass instruments
// against cold stone so the Observatory reads scholarly and mysterious.
// ---------------------------------------------------------------------------

const P = {
  shadow: [8, 10, 14],
  stoneDeep: [26, 30, 36],
  stoneDark: [40, 46, 54],
  stoneMid: [56, 64, 72],
  stoneLight: [78, 88, 96],
  stonePale: [104, 116, 124],
  floorDeep: [28, 34, 38],
  floorDark: [38, 46, 50],
  floorMid: [50, 60, 64],
  floorLight: [66, 78, 82],
  floorPale: [86, 100, 104],
  woodDeep: [40, 28, 20],
  woodDark: [66, 46, 32],
  woodMid: [94, 68, 46],
  woodLight: [124, 92, 62],
  brassDeep: [86, 62, 26],
  brassDark: [122, 90, 38],
  brassMid: [158, 120, 52],
  brassLight: [196, 156, 76],
  brassPale: [230, 196, 118],
  copper: [142, 84, 48],
  copperLight: [178, 116, 70],
  verdigris: [58, 106, 92],
  verdigrisLight: [92, 140, 120],
  metalDeep: [34, 38, 40],
  metalDark: [58, 64, 66],
  metalMid: [84, 92, 94],
  metalLight: [116, 126, 128],
  metalPale: [150, 160, 160],
  ink: [30, 28, 26],
  paper: [206, 192, 156],
  paperPale: [232, 220, 186],
  paperDark: [162, 148, 116],
  chartNight: [24, 32, 52],
  chartNightDeep: [14, 20, 36],
  starPale: [214, 222, 236],
  starGold: [222, 196, 120],
  starCyan: [151, 217, 192],
  violet: [110, 92, 150],
  violetLight: [152, 132, 190],
  glass: [64, 84, 110],
  glassLight: [122, 156, 182],
  lampGlow: [212, 186, 116]
};

// ---------------------------------------------------------------------------
// Tiles
// ---------------------------------------------------------------------------

function drawFloorTile() {
  // Dark chequered marble with a brass inlay line — the chamber floor.
  const canvas = new Canvas(64, 64);
  const random = createRandom(0x110f1c);
  const tones = [P.floorDark, P.floorMid, P.floorDeep, P.floorLight];

  canvas.rect(0, 0, 64, 64, P.floorDeep);

  for (let row = 0; row < 2; row += 1) {
    for (let column = 0; column < 2; column += 1) {
      const x = column * 32;
      const y = row * 32;
      const tone = tones[row * 2 + column];
      canvas.rect(x + 1, y + 1, 30, 30, tone);
      canvas.rect(x + 1, y + 1, 30, 2, P.floorPale, 80);
      canvas.rect(x + 1, y + 29, 30, 2, P.shadow, 190);
      canvas.rect(x + 29, y + 1, 2, 30, P.shadow, 140);

      // Marble veins.
      canvas.line(x + 4, y + 10, x + 18, y + 7, P.floorLight, 120);
      canvas.line(x + 18, y + 7, x + 26, y + 12, P.floorPale, 70);
      canvas.line(x + 8, y + 24, x + 22, y + 22, P.floorDeep, 160);

      for (let mark = 0; mark < 4; mark += 1) {
        const mx = x + 4 + Math.floor(random() * 22);
        const my = y + 4 + Math.floor(random() * 22);
        canvas.rect(mx, my, 2 + Math.floor(random() * 4), 1, P.floorDeep, 110);
      }
    }
  }

  // Brass inlay seam across one edge.
  canvas.rect(0, 46, 64, 2, P.brassDark, 150);
  canvas.rect(0, 45, 64, 1, P.brassLight, 110);
  for (let x = 6; x < 64; x += 18) {
    canvas.rect(x, 48, 8, 2, P.brassDeep, 160);
  }

  return canvas;
}

function drawWallTile() {
  // Cut stone blocks with a carved astronomical frieze band.
  const canvas = new Canvas(64, 64);
  const random = createRandom(0x121a26);

  canvas.rect(0, 0, 64, 64, P.stoneDeep);

  for (let column = 0; column < 2; column += 1) {
    const x = column * 32;
    const y = column === 0 ? 0 : 6;
    canvas.rect(x + 1, y + 1, 30, 26, P.stoneDark);
    canvas.rect(x + 1, y + 1, 30, 2, P.stoneLight, 160);
    canvas.rect(x + 1, y + 25, 30, 2, P.shadow, 210);
    canvas.line(x + 4, y + 8, x + 20, y + 6, P.stoneMid, 120);
    canvas.clear(x + 1, y + 1, 3, 1);

    canvas.rect(x + 1, y + 29, 30, 34, column === 0 ? P.stoneMid : P.stoneDark);
    canvas.rect(x + 1, y + 29, 30, 2, P.stonePale, 110);
    canvas.rect(x + 1, y + 61, 30, 2, P.shadow, 210);
    for (let crack = 0; crack < 3; crack += 1) {
      const cx = x + 4 + Math.floor(random() * 22);
      const cy = y + 32 + Math.floor(random() * 24);
      canvas.line(cx, cy, cx + 4, cy + 2, P.stoneDeep, 150);
    }
  }

  // Carved star-and-orbit frieze along the mortar line.
  canvas.rect(0, 30, 64, 1, P.shadow, 200);
  for (let i = 0; i < 3; i += 1) {
    const x = 8 + i * 20;
    canvas.disc(x, 34, 2, P.stonePale, 130);
    canvas.ring(x, 34, 5, 1, P.stoneMid, 140);
  }

  return canvas;
}

// ---------------------------------------------------------------------------
// The great telescope (scene centrepiece)
// ---------------------------------------------------------------------------

function drawTelescope() {
  // Brass refractor on a tapered stone-and-iron pier, tilted toward the sky.
  const canvas = new Canvas(200, 150);
  const random = createRandom(0x13101d);

  canvas.ellipse(100, 144, 78, 5, P.shadow, 110);

  // Stone pier base.
  canvas.rect(58, 116, 84, 26, P.stoneDark);
  canvas.rect(58, 116, 84, 3, P.stoneLight, 160);
  canvas.rect(58, 138, 84, 4, P.shadow);
  canvas.rect(50, 140, 100, 6, P.stoneMid);
  canvas.rect(50, 140, 100, 2, P.stonePale, 120);
  for (let block = 0; block < 5; block += 1) {
    canvas.rect(62 + block * 16, 122, 1, 12, P.stoneDeep, 150);
  }

  // Tapered iron pier column.
  canvas.rect(88, 70, 24, 48, P.metalDark);
  canvas.rect(88, 70, 5, 48, P.metalLight, 160);
  canvas.rect(107, 70, 5, 48, P.shadow, 190);
  canvas.rect(82, 66, 36, 8, P.metalMid);
  canvas.rect(82, 66, 36, 2, P.metalPale, 140);
  canvas.rect(84, 112, 32, 6, P.metalDeep);
  for (let bolt = 0; bolt < 4; bolt += 1) {
    canvas.set(86 + bolt * 9, 114, P.brassLight, 180);
  }

  // Altitude cradle.
  canvas.rect(72, 54, 56, 16, P.brassDark);
  canvas.rect(72, 54, 56, 3, P.brassLight);
  canvas.rect(72, 68, 56, 3, P.brassDeep);
  canvas.disc(100, 62, 9, P.brassMid);
  canvas.disc(100, 62, 5, P.brassDeep);
  canvas.set(100, 62, P.brassPale);

  // The tilted tube, drawn as a rotated composite of segments.
  const tubeSegments = [
    // [x0, y0, x1, y1, thickness] along the tilt axis.
    [42, 60, 158, 34, 20]
  ];
  for (const [x0, y0, x1, y1, thickness] of tubeSegments) {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    const half = thickness / 2;
    for (let step = 0; step <= steps; step += 1) {
      const t = step / steps;
      const cx = x0 + (x1 - x0) * t;
      const cy = y0 + (y1 - y0) * t;
      const taper = 1 - t * 0.16;
      canvas.line(cx, cy - half * taper, cx, cy + half * taper, P.brassMid);
    }
    // Highlight and shade rails along the tube.
    for (let step = 0; step <= steps; step += 1) {
      const t = step / steps;
      const cx = x0 + (x1 - x0) * t;
      const cy = y0 + (y1 - y0) * t;
      const taper = 1 - t * 0.16;
      canvas.set(cx, cy - half * taper, P.brassLight, 220);
      canvas.set(cx, cy + half * taper - 1, P.brassDeep, 200);
    }
  }

  // Objective end (left, big) and eyepiece end (right, small).
  canvas.ring(42, 61, 12, 3, P.brassDark);
  canvas.disc(42, 61, 8, P.glass);
  canvas.disc(42, 61, 4, P.glassLight, 180);
  canvas.rect(150, 30, 16, 12, P.brassDark);
  canvas.rect(152, 32, 12, 8, P.metalDeep);
  canvas.disc(166, 34, 6, P.brassMid);
  canvas.disc(166, 34, 3, P.glassLight, 160);

  // Finder scope strapped beneath the tube.
  canvas.line(58, 70, 108, 56, P.copper, 255);
  canvas.line(58, 70, 108, 56, P.copperLight, 140);
  canvas.disc(58, 70, 4, P.metalDeep);
  canvas.disc(108, 56, 3, P.brassMid);
  canvas.rect(78, 62, 3, 6, P.metalDark);
  canvas.rect(94, 58, 3, 6, P.metalDark);

  // Counterweight arm and weight.
  canvas.line(100, 62, 132, 82, P.brassDark);
  canvas.disc(134, 84, 9, P.metalDark);
  canvas.disc(134, 84, 6, P.metalMid);
  canvas.disc(134, 84, 2, P.shadow);

  // Adjustment knobs and nameplate.
  canvas.disc(84, 74, 5, P.brassDeep);
  canvas.disc(84, 74, 3, P.brassMid);
  canvas.rect(90, 100, 22, 6, P.brassDark);
  canvas.rect(92, 102, 18, 2, P.brassPale, 190);

  for (let mark = 0; mark < 10; mark += 1) {
    canvas.set(64 + Math.floor(random() * 76), 118 + Math.floor(random() * 22), P.stoneDeep, 120);
  }

  return canvas;
}

// ---------------------------------------------------------------------------
// Meridian control rings and the chart table
// ---------------------------------------------------------------------------

function drawMeridianRing() {
  // One of the three brass meridian rings (the in-game ring object keeps its
  // own hitbox; this supplies the engraved dial body).
  const canvas = new Canvas(64, 64);
  const random = createRandom(0x141021);

  canvas.ellipse(32, 34, 28, 4, P.shadow, 90);

  // Outer dial ring with tick marks.
  canvas.ring(32, 30, 26, 5, P.brassDark);
  canvas.ring(32, 30, 26, 1, P.brassLight, 200);
  for (let tick = 0; tick < 12; tick += 1) {
    const angle = tick / 12 * Math.PI * 2;
    const x = 32 + Math.cos(angle) * 21;
    const y = 30 + Math.sin(angle) * 21;
    canvas.rect(x - 1, y - 1, 2, 2, P.brassPale, 190);
  }

  // Inner recess and centre spindle.
  canvas.disc(32, 30, 15, P.metalDeep);
  canvas.disc(32, 30, 12, P.metalDark);
  canvas.disc(32, 30, 3, P.brassMid);
  canvas.set(32, 30, P.brassPale);

  // Pointer arm to the notch.
  canvas.line(32, 30, 46, 18, P.brassLight, 230);
  canvas.line(33, 31, 45, 20, P.brassDeep, 180);
  canvas.disc(47, 17, 2, P.brassPale);

  for (let mark = 0; mark < 6; mark += 1) {
    canvas.set(10 + Math.floor(random() * 44), 8 + Math.floor(random() * 44), P.brassDeep, 110);
  }

  return canvas;
}

function drawChartTable() {
  // The star chart table: dark oak with a chart sheet under a brass frame.
  const canvas = new Canvas(140, 96);
  const random = createRandom(0x151222);

  canvas.ellipse(70, 90, 58, 5, P.shadow, 110);

  // Table body and legs.
  canvas.rect(12, 34, 116, 40, P.woodDark);
  canvas.rect(12, 34, 116, 3, P.woodLight);
  canvas.rect(12, 70, 116, 4, P.shadow);
  canvas.rect(20, 74, 10, 12, P.woodDeep);
  canvas.rect(110, 74, 10, 12, P.woodDeep);
  canvas.rect(14, 26, 112, 10, P.woodMid);
  canvas.rect(14, 26, 112, 2, P.woodLight, 180);

  // Chart sheet.
  canvas.rect(24, 10, 92, 62, P.chartNight);
  canvas.rect(24, 10, 92, 2, P.chartNightDeep, 220);
  canvas.outline(24, 10, 92, 62, P.brassDark);
  canvas.rect(27, 13, 86, 56, P.chartNightDeep);

  // Star field on the chart.
  for (let star = 0; star < 46; star += 1) {
    const x = 30 + Math.floor(random() * 80);
    const y = 16 + Math.floor(random() * 48);
    const tone = random() > 0.75 ? P.starGold : P.starPale;
    canvas.set(x, y, tone, 150 + Math.floor(random() * 90));
  }

  // Constellation figure: crescent, eye, tower hint in fine lines.
  canvas.line(44, 52, 70, 30, P.starCyan, 150);
  canvas.line(70, 30, 100, 52, P.starCyan, 130);
  canvas.disc(70, 30, 3, P.starGold, 220);
  canvas.disc(44, 52, 2, P.starPale, 200);
  canvas.disc(100, 52, 2, P.starPale, 200);

  // A brass loupe and calliper resting on the table.
  canvas.ring(118, 44, 6, 2, P.brassMid);
  canvas.disc(118, 44, 3, P.glass, 160);
  canvas.line(104, 70, 120, 62, P.brassDark, 220);
  canvas.rect(102, 58, 8, 3, P.brassMid);

  return canvas;
}

function drawLogBook() {
  // The astronomical log: a leather-bound ledger with a clasp.
  const canvas = new Canvas(88, 64);
  const random = createRandom(0x161024);

  canvas.ellipse(44, 60, 34, 4, P.shadow, 100);

  // Reading lectern.
  canvas.rect(20, 40, 48, 10, P.woodDark);
  canvas.rect(20, 40, 48, 2, P.woodLight, 170);
  canvas.rect(24, 50, 6, 8, P.woodDeep);
  canvas.rect(58, 50, 6, 8, P.woodDeep);

  // Leather cover.
  canvas.rect(18, 10, 52, 34, [78, 52, 38]);
  canvas.rect(18, 10, 52, 2, [104, 72, 50]);
  canvas.rect(18, 42, 52, 2, P.shadow);
  canvas.rect(22, 14, 44, 26, [96, 66, 48]);
  canvas.rect(24, 16, 40, 22, P.paperDark);

  // Page with handwritten columns.
  canvas.rect(26, 18, 36, 18, P.paper);
  canvas.rect(26, 18, 36, 1, P.paperPale);
  for (let row = 0; row < 5; row += 1) {
    canvas.rect(29, 21 + row * 3, 14 + (row % 2) * 8, 1, P.ink, 150);
  }
  canvas.rect(48, 21, 10, 12, P.chartNight, 120);
  canvas.set(52, 26, P.starGold, 200);

  // Clasp and ribbon.
  canvas.rect(64, 24, 6, 10, P.brassDark);
  canvas.set(66, 28, P.brassLight);
  canvas.line(40, 44, 40, 54, [128, 40, 44], 220);

  for (let mark = 0; mark < 7; mark += 1) {
    canvas.set(20 + Math.floor(random() * 48), 12 + Math.floor(random() * 30), [58, 40, 30], 130);
  }

  return canvas;
}

// ---------------------------------------------------------------------------
// Atmospheric dressing
// ---------------------------------------------------------------------------

function drawGlobe() {
  // A celestial globe on a brass stand.
  const canvas = new Canvas(64, 88);
  const random = createRandom(0x171023);

  canvas.ellipse(32, 84, 22, 4, P.shadow, 100);

  // Tripod stand.
  canvas.rect(26, 62, 12, 16, P.brassDark);
  canvas.rect(26, 62, 3, 16, P.brassLight, 160);
  canvas.line(28, 76, 18, 84, P.brassDeep);
  canvas.line(36, 76, 46, 84, P.brassDeep);
  canvas.line(32, 76, 32, 84, P.brassDeep);

  // Globe sphere with meridian ring and axis.
  canvas.disc(32, 38, 24, P.chartNightDeep);
  canvas.ring(32, 38, 24, 2, P.brassDark);
  canvas.ring(32, 38, 24, 1, P.brassLight, 170);
  canvas.line(32, 14, 32, 62, P.brassDark, 160);

  // Continents and constellation dots.
  for (let blot = 0; blot < 8; blot += 1) {
    const x = 16 + Math.floor(random() * 32);
    const y = 24 + Math.floor(random() * 28);
    canvas.disc(x, y, 3 + Math.floor(random() * 4), [46, 62, 58], 200);
  }
  for (let dot = 0; dot < 18; dot += 1) {
    const x = 14 + Math.floor(random() * 36);
    const y = 20 + Math.floor(random() * 34);
    canvas.set(x, y, P.starPale, 190);
  }
  canvas.disc(38, 30, 3, P.starGold, 210);

  return canvas;
}

function drawOrrery() {
  // A brass orrery: sun and planet arms on a turned base.
  const canvas = new Canvas(88, 76);

  canvas.ellipse(44, 72, 34, 4, P.shadow, 100);

  // Turned wooden base.
  canvas.ellipse(44, 62, 26, 8, P.woodDark);
  canvas.ellipse(44, 60, 26, 7, P.woodMid);
  canvas.ellipse(44, 58, 18, 5, P.woodLight);
  canvas.rect(42, 40, 4, 20, P.brassDark);
  canvas.rect(42, 40, 1, 20, P.brassLight, 170);

  // Central sun.
  canvas.disc(44, 34, 8, P.brassMid);
  canvas.disc(44, 34, 5, P.lampGlow);
  canvas.disc(44, 34, 2, P.paperPale);

  // Orbit rings and planet arms.
  canvas.ring(44, 34, 16, 1, P.brassDeep, 200);
  canvas.ring(44, 34, 24, 1, P.brassDeep, 170);
  canvas.line(44, 34, 58, 24, P.brassDark, 220);
  canvas.disc(58, 24, 4, P.violet);
  canvas.disc(57, 23, 1, P.violetLight, 200);
  canvas.line(44, 34, 26, 46, P.brassDark, 220);
  canvas.disc(26, 46, 3, P.copper);
  canvas.set(25, 45, P.copperLight, 200);

  return canvas;
}

function drawAstrolabe() {
  // A hanging astrolabe / armillary instrument on a wall hook.
  const canvas = new Canvas(56, 72);

  canvas.line(28, 2, 28, 8, P.metalDark);
  canvas.ring(28, 26, 18, 3, P.brassDark);
  canvas.ring(28, 26, 18, 1, P.brassLight, 190);
  canvas.ellipse(28, 26, 16, 6, P.brassDeep, 200);
  canvas.ring(28, 26, 8, 1, P.brassMid, 220);
  canvas.disc(28, 26, 2, P.brassPale);

  // Degree ruler at the bottom.
  canvas.rect(12, 46, 32, 4, P.brassMid);
  canvas.rect(12, 46, 32, 1, P.brassLight, 180);
  for (let tick = 0; tick < 8; tick += 1) {
    canvas.rect(14 + tick * 4, 44, 1, 2, P.brassDeep, 200);
  }
  canvas.line(28, 44, 28, 36, P.brassLight, 200);

  return canvas;
}

function drawStarSpecks() {
  // A faint speckle strip used sparingly on the upper walls.
  const canvas = new Canvas(128, 32);
  const random = createRandom(0x181022);

  for (let speck = 0; speck < 30; speck += 1) {
    const x = Math.floor(random() * 128);
    const y = Math.floor(random() * 32);
    canvas.set(x, y, P.starPale, 30 + Math.floor(random() * 50));
  }

  return canvas;
}

function drawCandleStand() {
  // A standing brass candle with a warm halo — the chamber's warm points.
  const canvas = new Canvas(48, 96);

  canvas.ellipse(24, 92, 16, 3, P.shadow, 100);

  // Tripod base and stem.
  canvas.line(24, 88, 12, 80, P.brassDark);
  canvas.line(24, 88, 36, 80, P.brassDark);
  canvas.rect(21, 40, 6, 46, P.brassDark);
  canvas.rect(21, 40, 2, 46, P.brassLight, 170);
  canvas.disc(24, 40, 7, P.brassMid);
  canvas.disc(24, 40, 4, P.brassDeep);

  // Candle and flame.
  canvas.rect(20, 24, 8, 14, P.paper);
  canvas.rect(20, 24, 8, 2, P.paperPale);
  canvas.rect(23, 20, 2, 5, P.ink, 160);
  canvas.disc(24, 14, 5, P.lampGlow, 200);
  canvas.disc(24, 14, 3, P.paperPale, 230);
  canvas.set(24, 12, [255, 244, 214]);

  return canvas;
}

function drawRug() {
  // A worn astronomer's rug with a compass rose motif.
  const canvas = new Canvas(160, 96);
  const random = createRandom(0x191021);

  canvas.rect(4, 4, 152, 88, [64, 40, 40]);
  canvas.rect(4, 4, 152, 3, [92, 58, 56]);
  canvas.rect(4, 89, 152, 3, [40, 24, 26]);
  canvas.outline(10, 10, 140, 76, [104, 70, 66], 200);
  canvas.outline(14, 14, 132, 68, [84, 54, 52], 180);

  // Compass rose.
  canvas.line(80, 20, 80, 76, [128, 96, 74], 190);
  canvas.line(48, 48, 112, 48, [128, 96, 74], 190);
  canvas.ring(80, 48, 18, 2, [140, 104, 80], 220);
  canvas.disc(80, 48, 5, [150, 116, 88], 230);
  canvas.disc(80, 48, 2, P.starGold, 210);

  for (let mark = 0; mark < 22; mark += 1) {
    canvas.set(8 + Math.floor(random() * 144), 8 + Math.floor(random() * 80), [40, 24, 26], 120);
  }

  return canvas;
}

// ---------------------------------------------------------------------------
// Dome aperture and shutter
// ---------------------------------------------------------------------------

function drawDomeAperture() {
  // The open dome slit above the telescope with night sky beyond.
  const canvas = new Canvas(240, 120);
  const random = createRandom(0x1a101f);

  // Night sky panel.
  canvas.rect(10, 8, 220, 104, P.chartNightDeep);
  for (let star = 0; star < 60; star += 1) {
    const x = 14 + Math.floor(random() * 212);
    const y = 12 + Math.floor(random() * 96);
    canvas.set(x, y, P.starPale, 110 + Math.floor(random() * 120));
  }
  // A brighter reference star near the sightline.
  canvas.disc(150, 40, 3, P.starGold, 230);
  canvas.disc(150, 40, 1, P.paperPale, 240);

  // Slit frame: two curved dome ribs.
  canvas.rect(0, 0, 12, 120, P.stoneMid);
  canvas.rect(0, 0, 4, 120, P.stoneLight, 150);
  canvas.rect(228, 0, 12, 120, P.stoneMid);
  canvas.rect(236, 0, 4, 120, P.stoneLight, 120);
  canvas.rect(0, 0, 240, 10, P.stoneDark);
  canvas.rect(0, 110, 240, 10, P.stoneDark);
  canvas.rect(0, 8, 240, 2, P.stonePale, 130);

  // Riveted rib plates.
  for (let rivet = 0; rivet < 6; rivet += 1) {
    canvas.set(6, 18 + rivet * 18, P.brassLight, 150);
    canvas.set(233, 18 + rivet * 18, P.brassLight, 130);
  }

  return canvas;
}

function drawShutterCrank() {
  // The dome shutter crank and chain drive on the wall.
  const canvas = new Canvas(56, 96);

  canvas.rect(10, 8, 36, 20, P.metalDark);
  canvas.rect(10, 8, 36, 2, P.metalLight, 150);
  canvas.rect(14, 12, 28, 12, P.metalDeep);
  canvas.disc(20, 18, 4, P.brassMid);
  canvas.disc(20, 18, 2, P.brassDeep);
  canvas.disc(38, 18, 4, P.brassMid);
  canvas.disc(38, 18, 2, P.brassDeep);

  // Crank handle.
  canvas.line(28, 28, 28, 44, P.metalDark);
  canvas.disc(28, 46, 6, P.woodDark);
  canvas.disc(28, 46, 3, P.woodMid);

  // Chain loop.
  for (let link = 0; link < 5; link += 1) {
    canvas.rect(24, 54 + link * 8, 8, 5, P.metalMid, 230);
    canvas.rect(25, 56 + link * 8, 6, 2, P.metalDeep, 200);
  }

  return canvas;
}

// ---------------------------------------------------------------------------
// Write the set
// ---------------------------------------------------------------------------

const assets = [
  ["tiles/tile-observatory-floor.png", drawFloorTile()],
  ["tiles/tile-observatory-wall.png", drawWallTile()],
  ["props/ob-telescope.png", drawTelescope()],
  ["props/ob-meridian-ring.png", drawMeridianRing()],
  ["props/ob-chart-table.png", drawChartTable()],
  ["props/ob-log-book.png", drawLogBook()],
  ["props/ob-globe.png", drawGlobe()],
  ["props/ob-orrery.png", drawOrrery()],
  ["props/ob-astrolabe.png", drawAstrolabe()],
  ["props/ob-star-specks.png", drawStarSpecks()],
  ["props/ob-candle-stand.png", drawCandleStand()],
  ["props/ob-rug.png", drawRug()],
  ["props/ob-dome-aperture.png", drawDomeAperture()],
  ["props/ob-shutter-crank.png", drawShutterCrank()]
];

for (const [relative, canvas] of assets) {
  const target = resolve(OUT_ROOT, relative);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, encodePng(canvas));
  console.log(`wrote ${relative} (${canvas.width}x${canvas.height})`);
}

console.log(`\n${assets.length} assets written to ${OUT_ROOT}`);
