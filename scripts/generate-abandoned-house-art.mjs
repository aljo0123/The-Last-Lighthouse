// Generates the original pixel-art set for the abandoned house interior.
//
// Every asset is drawn here from scratch on a 1-pixel grid, so the whole set
// stays original, reproducible and inside the existing art pipeline
// (public/assets/art/{tiles,props}, transparent PNGs, nearest-neighbour).
//
// Usage: node scripts/generate-abandoned-house-art.mjs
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
    raw[y * (stride + 1)] = 0; // no filter
    data.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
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
    this.data[index + 1] = Math.round((g * source + this.data[index + 1] * destination * (1 - source)) / out);
    this.data[index + 2] = Math.round((b * source + this.data[index + 2] * destination * (1 - source)) / out);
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

  // Ordered 2x2 dither, the classic pixel-art way to fake a gradient.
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

// Deterministic noise so re-running the generator never changes the artwork.
function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

// ---------------------------------------------------------------------------
// Shared palette
// ---------------------------------------------------------------------------

const P = {
  void: [0, 0, 0],
  shadow: [14, 11, 9],
  woodDeep: [42, 29, 21],
  woodDark: [61, 44, 31],
  woodMid: [84, 64, 45],
  woodLight: [109, 85, 57],
  woodPale: [134, 107, 73],
  plasterDeep: [52, 46, 39],
  plasterDark: [76, 68, 58],
  plasterMid: [99, 90, 78],
  plasterLight: [122, 111, 96],
  plasterPale: [143, 131, 113],
  dust: [150, 141, 124],
  dustDim: [116, 108, 94],
  ironDeep: [38, 35, 32],
  iron: [64, 59, 53],
  ironLight: [92, 85, 76],
  rust: [122, 69, 39],
  rustLight: [156, 92, 49],
  brass: [176, 136, 67],
  brassLight: [214, 172, 92],
  brassDim: [120, 92, 45],
  candle: [243, 196, 119],
  candleHot: [255, 232, 176],
  moon: [188, 214, 238],
  moonDim: [109, 139, 171],
  nightDeep: [11, 14, 26],
  night: [22, 27, 48],
  nightSoft: [32, 40, 66],
  seaDeep: [17, 31, 40],
  sea: [36, 65, 79],
  seaLight: [58, 100, 116],
  canvasTone: [58, 56, 48],
  canvasLight: [78, 74, 62],
  parchment: [195, 178, 140],
  parchmentDark: [160, 142, 106],
  ink: [74, 62, 44],
  seal: [140, 47, 36],
  sealLight: [176, 68, 52],
  bone: [214, 206, 186],
  iris: [58, 84, 72],
  pupil: [14, 16, 22],
  moss: [79, 107, 58],
  ochre: [154, 123, 70],
  ochreDim: [110, 88, 50]
};

// ---------------------------------------------------------------------------
// Tiles
// ---------------------------------------------------------------------------

// Worn floorboards. The boards run north-south, with staggered butt joints
// and per-board grain so a repeated tile still reads as a real floor rather
// than a set of stripes.
function drawFloorTile() {
  const canvas = new Canvas(64, 64);
  const random = createRandom(0x5eed01);

  canvas.rect(0, 0, 64, 64, P.woodDeep);

  const tones = [P.woodMid, P.woodDark, [70, 53, 38], [52, 37, 26]];

  for (let board = 0; board < 4; board += 1) {
    const x = board * 16;
    const tone = tones[board];

    canvas.rect(x, 0, 15, 64, tone);
    // Lit left edge and the shadowed seam on the right.
    canvas.rect(x, 0, 1, 64, P.woodLight, 210);
    canvas.rect(x + 14, 0, 1, 64, P.woodDeep);
    canvas.rect(x + 15, 0, 1, 64, P.shadow, 170);

    // Grain: long strokes that wrap over the top and bottom edge.
    for (let grain = 0; grain < 7; grain += 1) {
      const gx = x + 2 + Math.floor(random() * 12);
      const gy = Math.floor(random() * 64);
      const length = 7 + Math.floor(random() * 18);
      for (let step = 0; step < length; step += 1) {
        canvas.set(gx, gy + step, P.woodDeep, 105 + Math.floor(random() * 55));
        canvas.set(gx, gy + step - 64, P.woodDeep, 105);
      }
    }

    // Staggered butt joints between short lengths of board.
    const joints = board % 2 === 0 ? [14, 45] : [29, 58];
    joints.forEach((jointY) => {
      canvas.rect(x + 1, jointY, 14, 1, P.woodDeep);
      canvas.rect(x + 1, jointY + 1, 14, 1, P.woodMid, 120);
      canvas.set(x + 1, jointY, P.woodPale, 90);
    });

    // A knot on two of the four boards.
    if (board === 1 || board === 3) {
      const knotX = x + 6 + Math.floor(random() * 5);
      const knotY = board === 1 ? 35 : 21;
      canvas.disc(knotX, knotY, 2, P.woodDeep);
      canvas.set(knotX, knotY - 1, P.woodPale, 110);
      canvas.set(knotX + 1, knotY + 1, P.woodDeep);
    }
  }

  // Settled dust and grit in the seams.
  for (let speck = 0; speck < 52; speck += 1) {
    const x = Math.floor(random() * 64);
    const y = Math.floor(random() * 64);
    canvas.set(x, y, random() > 0.55 ? P.dustDim : P.dust, 70 + Math.floor(random() * 80));
  }

  // Faint scuff marks where furniture has been dragged.
  for (let scuff = 0; scuff < 4; scuff += 1) {
    const x = 4 + Math.floor(random() * 46);
    const y = 4 + Math.floor(random() * 56);
    canvas.rect(x, y, 6 + Math.floor(random() * 8), 1, P.woodPale, 46);
  }

  return canvas;
}

// A single damaged board: a plank has split and the boards have rotted
// through. The hole is punched out so the room behind shows through.
function drawBrokenFloorTile() {
  const canvas = drawFloorTile();

  // Splintered gap running from the top edge into the tile.
  for (let step = 0; step < 26; step += 1) {
    const x = 28 + Math.floor(step * 0.42);
    const y = 2 + step;
    canvas.clear(x, y);
    canvas.clear(x + 1, y);
    canvas.set(x - 1, y, P.woodDeep);
    canvas.set(x + 2, y, P.woodDeep);
  }
  // Splinter highlights along the break.
  for (let step = 0; step < 15; step += 1) {
    canvas.set(28 + Math.floor(step * 0.42), 2 + step, P.woodLight, 170);
  }

  // A dark hole where the boards have rotted away.
  canvas.clear(40, 40, 14, 11);
  canvas.rect(41, 41, 12, 9, P.shadow);
  canvas.rect(43, 43, 8, 5, [8, 6, 5]);
  canvas.set(40, 40, P.woodPale, 160);
  canvas.set(53, 50, P.woodDeep);

  // Dust banked against the break.
  for (let step = 0; step < 14; step += 1) {
    canvas.set(39 + step, 39 - (step > 9 ? 1 : 0), P.dustDim, 120);
  }

  return canvas;
}

// Vertical wall boarding. Used on the side walls of the room.
function drawPlankTile() {
  const canvas = new Canvas(32, 32);
  const random = createRandom(0x5eed02);

  canvas.rect(0, 0, 32, 32, P.woodDeep);
  for (let board = 0; board < 4; board += 1) {
    const x = board * 8;
    canvas.rect(x, 0, 7, 32, P.woodDark);
    canvas.rect(x, 0, 1, 32, P.woodMid);
    canvas.rect(x + 6, 0, 1, 32, P.shadow);
    for (let grain = 0; grain < 3; grain += 1) {
      const gx = x + 2 + Math.floor(random() * 4);
      const gy = Math.floor(random() * 32);
      for (let step = 0; step < 8; step += 1) {
        canvas.set(gx, gy + step, P.woodDeep, 130);
        canvas.set(gx, gy + step - 32, P.woodDeep, 130);
      }
    }
  }

  // A horizontal board joint that wraps around the tile.
  canvas.rect(0, 15, 32, 1, P.shadow);
  canvas.rect(0, 16, 32, 1, P.woodMid, 120);
  canvas.rect(0, 15 - 32, 32, 1, P.shadow);
  canvas.rect(0, 16 - 32, 32, 1, P.woodMid, 120);

  // Grime in the corners of the boarding.
  for (let spot = 0; spot < 14; spot += 1) {
    canvas.set(Math.floor(random() * 32), Math.floor(random() * 32), P.shadow, 90);
  }

  return canvas;
}

// Cracked plaster for the back wall. Cracks wrap so the tile repeats cleanly.
function drawPlasterTile() {
  const canvas = new Canvas(32, 32);
  const random = createRandom(0x5eed03);

  // A quiet speckled plaster: a low contrast dither so the wall reads as a
  // surface rather than as noise.
  canvas.dither(0, 0, 32, 32, P.plasterDark, P.plasterMid, 0.22);

  // Uneven staining and old smoke marks.
  for (let step = 0; step < 16; step += 1) {
    const x = Math.floor(random() * 32);
    const y = Math.floor(random() * 32);
    const size = 3 + Math.floor(random() * 7);
    canvas.rect(x, y, size, size, P.plasterDeep, 46);
  }
  canvas.rect(0, 0, 32, 9, P.plasterDeep, 70);

  // Hairline crack that runs off both edges.
  const crack = [[4, 0], [5, 6], [4, 11], [6, 17], [5, 23], [7, 32]];
  for (let step = 0; step < crack.length - 1; step += 1) {
    canvas.line(crack[step][0], crack[step][1], crack[step + 1][0], crack[step + 1][1], P.plasterDeep);
    canvas.line(crack[step][0] + 1, crack[step][1], crack[step + 1][0] + 1, crack[step + 1][1], P.plasterLight, 90);
  }

  // A chipped patch showing the lath behind.
  canvas.rect(18, 6, 7, 6, P.plasterDeep);
  canvas.rect(19, 7, 5, 4, [44, 36, 29]);
  for (let line = 0; line < 3; line += 1) {
    canvas.rect(19, 8 + line * 2, 5, 1, P.woodDeep);
  }

  // Dust settled along the lower edge of the tile.
  for (let x = 0; x < 32; x += 1) {
    if (random() > 0.35) {
      canvas.set(x, 30 + Math.floor(random() * 2), P.dustDim, 100);
    }
  }

  return canvas;
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

// The painting is the centrepiece of the room: a harbour master's portrait
// whose face has been scratched away, leaving a night sky with a crescent, an
// open eye and a tower, and a painted strip that repeats the three marks in
// the order the town hall teaches.
function drawPainting() {
  const canvas = new Canvas(96, 80);

  // Frame.
  canvas.rect(0, 0, 96, 80, P.woodDark);
  canvas.rect(0, 0, 96, 2, P.woodLight);
  canvas.rect(0, 0, 2, 80, P.woodMid);
  canvas.rect(94, 0, 2, 80, P.shadow);
  canvas.rect(0, 78, 96, 2, P.shadow);
  canvas.outline(0, 0, 96, 80, P.woodDeep);
  canvas.rect(2, 2, 92, 2, P.woodDark);
  canvas.rect(2, 2, 2, 76, P.woodDark);

  // Brass corner details and a little tarnish.
  [[5, 5], [90, 5], [5, 74], [90, 74]].forEach(([x, y]) => {
    canvas.rect(x, y, 2, 2, P.brass);
    canvas.set(x, y, P.brassLight);
  });
  canvas.rect(60, 1, 10, 1, P.brassDim, 140);

  // Canvas. The night inside the frame is kept a shade lighter than the
  // room around it so the three marks read once the panel blows the
  // painting up.
  const left = 6;
  const top = 6;
  const width = 84;
  const height = 68;
  const skyDeep = [17, 21, 40];
  const skyMid = [30, 37, 66];
  const skySoft = [44, 54, 88];
  const seaNear = [24, 42, 54];
  const seaFar = [44, 78, 94];
  canvas.rect(left, top, width, height, skyDeep);

  // Night sky gradient.
  for (let row = 0; row < 40; row += 1) {
    const y = top + row;
    const t = row / 39;
    const color = t < 0.5
      ? skyDeep
      : skyMid;
    canvas.rect(left, y, width, 1, color);
    if (row > 18 && row % 2 === 0) {
      canvas.dither(left, y, width, 1, color, skySoft, 0.35);
    }
  }

  // Stars.
  [[14, 10], [22, 26], [52, 12], [62, 22], [78, 14], [34, 16], [46, 30], [16, 34]]
    .forEach(([x, y]) => canvas.set(left + x, top + y, P.moonDim));
  canvas.set(left + 30, top + 8, P.moon);
  canvas.set(left + 70, top + 34, P.moonDim);

  // Sea and horizon.
  const horizon = top + 40;
  canvas.rect(left, horizon, width, 1, P.seaLight, 160);
  for (let row = 0; row < 17; row += 1) {
    const y = horizon + 1 + row;
    const t = row / 16;
    const color = t < 0.5 ? seaNear : seaFar;
    canvas.rect(left, y, width, 1, color);
    if (row % 3 === 0) {
      canvas.rect(left + 4 + ((row * 7) % 40), y, 10, 1, P.seaLight, 120);
    }
  }

  // The crescent moon, upper left.
  canvas.disc(left + 18, top + 12, 6, P.moon);
  canvas.disc(left + 21, top + 10, 5, skyMid);
  canvas.set(left + 15, top + 12, P.moonDim);
  canvas.set(left + 14, top + 15, P.moonDim);

  // The open eye, centre.
  const eyeX = left + 40;
  const eyeY = top + 24;
  for (let dx = -10; dx <= 10; dx += 1) {
    const half = Math.round(5 * Math.sqrt(Math.max(0, 1 - (dx * dx) / 100)));
    for (let dy = -half; dy <= half; dy += 1) {
      const edge = Math.abs(dy) === half;
      canvas.set(eyeX + dx, eyeY + dy, edge ? P.canvasTone : P.bone);
    }
  }
  canvas.disc(eyeX, eyeY, 3, P.iris);
  canvas.disc(eyeX, eyeY, 1, P.pupil);
  canvas.set(eyeX - 1, eyeY - 1, P.bone);

  // The tower, right of centre.
  const towerBase = horizon + 4;
  const towerTop = top + 24;
  const towerHeight = towerBase - towerTop;
  for (let row = 0; row < towerHeight; row += 1) {
    const t = row / (towerHeight - 1);
    const halfWidth = Math.round(6 - t * 2.5);
    const y = towerTop + row;
    canvas.rect(left + 66 - halfWidth, y, halfWidth * 2, 1, [52, 45, 38]);
    canvas.set(left + 66 - halfWidth, y, [116, 103, 84]);
  }
  // Lamp room and the beam.
  canvas.rect(left + 60, towerTop - 5, 13, 5, [66, 57, 47]);
  canvas.rect(left + 63, towerTop - 3, 7, 3, P.candle);
  canvas.set(left + 66, towerTop - 2, P.candleHot);
  canvas.rect(left + 57, towerTop - 1, 3, 1, [58, 66, 96], 170);
  canvas.rect(left + 54, towerTop, 3, 1, [46, 54, 82], 130);
  canvas.rect(left + 60, towerTop - 6, 13, 1, [74, 64, 52]);

  // Painted inscription strip along the bottom of the canvas.
  const strip = top + 56;
  canvas.rect(left, strip, width, height - 56, [48, 44, 36]);
  canvas.rect(left, strip, width, 1, [86, 78, 60]);

  // Moon mark.
  canvas.disc(left + 12, strip + 5, 3, P.ochre);
  canvas.disc(left + 14, strip + 4, 2, [48, 44, 36]);
  // Eye mark.
  for (let dx = -6; dx <= 6; dx += 1) {
    const half = Math.round(2.5 * Math.sqrt(Math.max(0, 1 - (dx * dx) / 36)));
    for (let dy = -half; dy <= half; dy += 1) {
      canvas.set(left + 38 + dx, strip + 5 + dy, P.ochre);
    }
  }
  canvas.set(left + 38, strip + 5, P.ochreDim);
  // Tower mark.
  for (let row = 0; row < 8; row += 1) {
    const t = row / 7;
    const halfWidth = Math.round(4 - t * 1.5);
    canvas.rect(left + 64 - halfWidth, strip + 2 + row, halfWidth * 2, 1, P.ochre);
  }
  canvas.rect(left + 62, strip + 1, 5, 1, P.ochreDim);

  // Separating dots between the marks.
  canvas.set(left + 24, strip + 5, P.ochreDim);
  canvas.set(left + 51, strip + 5, P.ochreDim);

  // Age: a few scuffs and a tear in the canvas.
  canvas.line(left + 8, top + 44, left + 14, top + 56, [20, 18, 14], 120);
  canvas.set(left + 80, top + 52, P.dustDim, 140);
  canvas.set(left + 30, top + 60, P.dustDim, 120);

  return canvas;
}

// A long table with a splintered leg.
function drawTable() {
  const canvas = new Canvas(128, 64);

  // Top surface.
  canvas.rect(2, 2, 124, 26, P.woodMid);
  canvas.rect(2, 2, 124, 2, P.woodLight);
  canvas.rect(2, 26, 124, 6, P.woodDark);
  for (let plank = 1; plank < 4; plank += 1) {
    canvas.rect(2 + plank * 31, 4, 1, 22, P.woodDeep);
  }
  // Grain and stains on the surface.
  for (let step = 0; step < 22; step += 1) {
    const x = 6 + ((step * 37) % 116);
    const y = 6 + ((step * 13) % 18);
    canvas.rect(x, y, 6 + (step % 5), 1, P.woodDeep, 110);
  }
  canvas.rect(84, 12, 18, 8, P.woodDeep, 90);
  canvas.rect(86, 14, 12, 4, [30, 22, 16], 90);

  // Front edge, chipped on the right.
  canvas.rect(2, 28, 124, 4, P.woodDark);
  for (let step = 0; step < 10; step += 1) {
    canvas.clear(120 - step, 28 + (step % 3));
    canvas.set(121 - step, 28 + (step % 3), P.woodDeep);
  }

  // Legs; the far right one has snapped off.
  const legs = [[4, 64], [40, 64], [82, 64]];
  legs.forEach(([x, height]) => {
    canvas.rect(x, 32, 11, height - 32, P.woodDark);
    canvas.rect(x, 32, 2, height - 32, P.woodMid);
    canvas.rect(x + 9, 32, 2, height - 32, P.shadow);
  });
  // Broken leg.
  canvas.rect(112, 32, 11, 18, P.woodDark);
  canvas.rect(112, 32, 2, 18, P.woodMid);
  canvas.set(114, 49, P.woodLight);
  canvas.set(118, 48, P.woodLight);
  canvas.set(121, 50, P.woodPale);

  // Cross brace.
  canvas.rect(6, 44, 100, 3, P.woodDeep, 190);

  return canvas;
}

// A shelf unit with a broken middle shelf and a few forgotten jars.
function drawShelf() {
  const canvas = new Canvas(96, 128);

  // Side posts.
  canvas.rect(2, 2, 9, 124, P.woodDark);
  canvas.rect(2, 2, 2, 124, P.woodMid);
  canvas.rect(85, 2, 9, 124, P.woodDark);
  canvas.rect(85, 2, 2, 124, P.woodDeep);

  const boards = [10, 44, 80];
  boards.forEach((y, index) => {
    if (index === 1) {
      // Broken board: a gap in the middle with a splintered end.
      canvas.rect(11, y, 26, 6, P.woodMid);
      canvas.rect(11, y, 26, 1, P.woodLight);
      canvas.rect(58, y + 1, 27, 5, P.woodMid);
      canvas.rect(58, y + 1, 27, 1, P.woodLight);
      canvas.set(37, y, P.woodLight);
      canvas.set(36, y + 1, P.woodLight);
      canvas.set(57, y, P.woodPale);
    } else {
      canvas.rect(11, y, 74, 6, P.woodMid);
      canvas.rect(11, y, 74, 1, P.woodLight);
      canvas.rect(11, y + 5, 74, 1, P.shadow);
    }
  });

  // Jars on the top shelf.
  [[16, 0], [26, 1], [36, 0]].forEach(([x, variant]) => {
    const height = 8 + variant;
    canvas.rect(x, 10 - height, 7, height, variant === 1 ? P.moss : P.iron);
    canvas.rect(x, 10 - height, 7, 1, P.dustDim);
    canvas.set(x + 2, 10 - height + 2, P.dust, 110);
  });
  // A leaning book on the second shelf.
  canvas.rect(62, 34, 6, 10, P.seal);
  canvas.rect(62, 34, 6, 2, P.sealLight);
  canvas.rect(69, 36, 5, 8, P.plasterDark);
  // Dust on the bottom shelf.
  for (let x = 12; x < 84; x += 3) {
    canvas.set(x, 79, P.dustDim, 120);
  }
  // A cobweb strand clinging to the top corner.
  canvas.line(3, 3, 26, 16, P.dustDim, 90);
  canvas.line(3, 3, 16, 26, P.dustDim, 90);
  canvas.set(3, 3, P.dust, 150);

  return canvas;
}

// A crate with iron corners and a split side.
function drawCrate() {
  const canvas = new Canvas(48, 48);

  canvas.rect(3, 6, 42, 38, P.woodMid);
  canvas.rect(3, 6, 42, 2, P.woodLight);
  canvas.rect(3, 42, 42, 2, P.shadow);
  canvas.outline(3, 6, 42, 38, P.woodDeep);

  // Slats.
  for (let slat = 1; slat < 4; slat += 1) {
    canvas.rect(4, 6 + slat * 9, 40, 1, P.woodDeep);
  }
  // Corner posts.
  canvas.rect(3, 6, 4, 38, P.woodDark);
  canvas.rect(41, 6, 4, 38, P.woodDark);
  // Iron corner brackets.
  [[3, 6], [41, 6], [3, 40], [41, 40]].forEach(([x, y]) => {
    canvas.rect(x, y, 4, 4, P.iron);
    canvas.set(x, y, P.rust);
  });
  canvas.rect(3, 22, 4, 4, P.rust, 180);

  // Split along the top right.
  for (let step = 0; step < 12; step += 1) {
    canvas.clear(34 + step, 6 + step);
    canvas.set(33 + step, 6 + step, P.woodDeep);
  }
  // Splinter.
  canvas.set(33, 6, P.woodPale);
  canvas.set(31, 7, P.woodLight);

  // Grit and a mouse hole.
  canvas.rect(14, 30, 4, 3, P.shadow);
  canvas.set(13, 31, P.woodDeep);
  for (let step = 0; step < 10; step += 1) {
    canvas.set(8 + ((step * 11) % 32), 40 - (step % 3), P.dustDim, 110);
  }

  return canvas;
}

// A cobweb that hangs into the corner of a room.
function drawCobweb() {
  const canvas = new Canvas(64, 64);
  const strands = 7;

  for (let strand = 0; strand < strands; strand += 1) {
    const angle = (strand / (strands - 1)) * (Math.PI / 2);
    const endX = Math.cos(angle) * 46;
    const endY = Math.sin(angle) * 46;
    canvas.line(0, 0, endX, endY, P.dust, 110);
  }

  for (let ring = 1; ring <= 4; ring += 1) {
    const radius = ring * 11;
    for (let strand = 0; strand < strands - 1; strand += 1) {
      const a0 = (strand / (strands - 1)) * (Math.PI / 2);
      const a1 = ((strand + 1) / (strands - 1)) * (Math.PI / 2);
      const steps = 26;
      for (let step = 0; step <= steps; step += 1) {
        if (step % 2 === 1) {
          continue;
        }
        const t = step / steps;
        const angle = a0 + (a1 - a0) * t;
        canvas.set(
          Math.cos(angle) * radius,
          Math.sin(angle) * radius,
          P.dust,
          80
        );
      }
    }
  }

  // Anchor points on the walls.
  canvas.set(0, 0, P.bone, 170);
  canvas.set(46, 0, P.bone, 130);
  canvas.set(0, 46, P.bone, 130);

  return canvas;
}

// A chair that has fallen forward onto the floor.
function drawChair() {
  const canvas = new Canvas(48, 40);

  // Seat, tipped towards the viewer.
  canvas.rect(4, 20, 30, 12, P.woodMid);
  canvas.rect(4, 20, 30, 2, P.woodLight);
  canvas.rect(4, 30, 30, 2, P.shadow);
  for (let slat = 1; slat < 4; slat += 1) {
    canvas.rect(4, 20 + slat * 3, 30, 1, P.woodDeep, 160);
  }

  // Back rail leaning away.
  canvas.line(30, 21, 45, 6, P.woodDark, 255);
  canvas.line(31, 21, 46, 6, P.woodMid, 255);
  canvas.rect(38, 4, 10, 4, P.woodDark);

  // Legs pointing up because the chair lies on its front.
  canvas.line(10, 20, 2, 8, P.woodDark, 255);
  canvas.line(24, 20, 20, 4, P.woodDark, 255);
  canvas.line(6, 19, 0, 12, P.woodLight, 255);

  // One snapped leg lying beside it.
  canvas.rect(36, 30, 11, 3, P.woodDark);
  canvas.rect(36, 30, 11, 1, P.woodLight);
  canvas.set(47, 31, P.woodPale);

  // Shadowed underside.
  canvas.rect(6, 31, 26, 2, P.shadow, 180);

  return canvas;
}

// The keeper's lantern. The flame itself is added by the scene as light.
function drawLantern() {
  const canvas = new Canvas(24, 32);

  // Handle.
  canvas.line(6, 6, 12, 1, P.iron, 255);
  canvas.line(12, 1, 18, 6, P.iron, 255);
  canvas.set(12, 0, P.ironLight);

  // Cap and base.
  canvas.rect(3, 5, 18, 4, P.iron);
  canvas.rect(3, 5, 18, 1, P.ironLight);
  canvas.rect(4, 26, 16, 5, P.iron);
  canvas.rect(4, 30, 16, 1, P.ironDeep);
  canvas.rect(6, 9, 12, 3, P.ironDeep);

  // Glass chamber.
  canvas.rect(5, 12, 14, 14, [72, 60, 40], 190);
  canvas.rect(5, 12, 14, 1, [96, 82, 56], 170);
  canvas.rect(11, 15, 2, 8, [120, 96, 56], 210);
  canvas.rect(10, 18, 4, 4, [138, 108, 62], 220);

  // Frame posts.
  canvas.rect(4, 9, 2, 18, P.iron);
  canvas.rect(18, 9, 2, 18, P.iron);
  canvas.rect(4, 9, 16, 1, P.ironLight);

  // Rust and tarnish.
  canvas.set(6, 28, P.rust);
  canvas.set(17, 11, P.rust);
  canvas.set(8, 22, P.rust, 150);

  return canvas;
}

// The keeper's note, folded and left on the table.
function drawLetter() {
  const canvas = new Canvas(32, 24);

  canvas.rect(3, 4, 26, 17, P.parchment);
  canvas.rect(3, 4, 26, 1, P.bone);
  canvas.rect(3, 20, 26, 1, P.parchmentDark);
  canvas.rect(28, 4, 1, 17, P.parchmentDark);
  // Fold line.
  canvas.rect(3, 11, 26, 1, P.parchmentDark, 170);

  // Handwriting.
  for (let row = 0; row < 3; row += 1) {
    const y = 7 + row * 3;
    const length = 15 - row * 3;
    canvas.rect(6, y, length, 1, P.ink, 200);
  }
  canvas.rect(6, 16, 9, 1, P.ink, 170);

  // Wax seal.
  canvas.disc(24, 17, 3, P.seal);
  canvas.set(23, 16, P.sealLight);

  // Foxing on the paper.
  canvas.set(9, 6, P.parchmentDark, 160);
  canvas.set(18, 18, P.parchmentDark, 140);

  return canvas;
}

// A boarded window. The broken board lets the moon in.
function drawWindow() {
  const canvas = new Canvas(64, 64);

  // Night beyond the glass.
  const skyDeep = [17, 21, 40];
  const skyMid = [30, 37, 66];
  const skySoft = [48, 58, 92];
  canvas.rect(4, 4, 56, 56, skyMid);
  for (let row = 0; row < 36; row += 1) {
    const t = row / 35;
    const color = t < 0.5 ? skyDeep : skyMid;
    canvas.rect(4, 4 + row, 56, 1, color);
  }
  canvas.rect(4, 40, 56, 20, skySoft, 130);

  // The moon low over the rooftops, and its halo.
  canvas.disc(20, 18, 5, P.moon);
  canvas.set(15, 18, P.moonDim);
  canvas.set(25, 18, P.moonDim);
  canvas.set(20, 13, P.moonDim);
  canvas.set(20, 23, P.moonDim);
  canvas.set(16, 15, P.moonDim, 120);
  canvas.set(24, 21, P.moonDim, 120);
  canvas.set(44, 12, P.moonDim);
  canvas.set(36, 26, P.moonDim);

  // Frame.
  canvas.outline(0, 0, 64, 64, P.woodDeep);
  canvas.rect(0, 0, 64, 4, P.woodDark);
  canvas.rect(0, 0, 4, 64, P.woodDark);
  canvas.rect(60, 0, 4, 64, P.woodDeep);
  canvas.rect(0, 60, 64, 4, P.woodDeep);
  canvas.rect(2, 2, 60, 2, P.woodMid);
  canvas.rect(2, 2, 2, 60, P.woodMid);
  // Mullion.
  canvas.rect(30, 4, 3, 56, P.woodDark);

  // Boards nailed across the glass.
  canvas.line(4, 30, 60, 20, P.woodDeep, 255);
  canvas.line(4, 29, 60, 19, P.woodLight, 255);
  canvas.line(4, 31, 60, 21, P.woodDark, 255);
  canvas.line(4, 48, 60, 44, P.woodDeep, 255);
  canvas.line(4, 47, 60, 43, P.woodLight, 255);
  canvas.line(4, 49, 60, 45, P.woodDark, 255);
  // Nails.
  canvas.set(10, 29, P.ironLight);
  canvas.set(52, 45, P.ironLight);

  // A gap where a board has fallen away, showing the night beyond.
  for (let x = 40; x < 60; x += 1) {
    canvas.set(x, 24 + Math.round((x - 40) * 0.2), skyMid);
    canvas.set(x, 25 + Math.round((x - 40) * 0.2), skyMid);
  }

  return canvas;
}

// An empty iron hook where the keeper's key used to hang.
function drawHook() {
  const canvas = new Canvas(16, 24);

  canvas.rect(4, 3, 8, 6, P.iron);
  canvas.outline(4, 3, 8, 6, P.ironDeep);
  canvas.set(5, 4, P.ironLight);
  canvas.set(9, 7, P.rust);

  canvas.rect(7, 8, 2, 9, P.iron);
  canvas.line(8, 17, 11, 19, P.iron, 255);
  canvas.line(11, 19, 13, 17, P.iron, 255);
  canvas.line(13, 17, 12, 15, P.iron, 255);
  canvas.set(8, 12, P.ironLight);

  return canvas;
}

// A corner post that caps the wall tiles so the room corners stay clean.
function drawCornerPost() {
  const canvas = new Canvas(32, 32);

  canvas.rect(9, 0, 14, 32, P.woodDark);
  canvas.rect(9, 0, 2, 32, P.woodMid);
  canvas.rect(21, 0, 2, 32, P.shadow);
  canvas.rect(4, 0, 24, 5, P.woodDark);
  canvas.rect(4, 0, 24, 1, P.woodLight);
  canvas.rect(4, 5, 24, 1, P.shadow);

  // Nails and a little rust.
  canvas.set(13, 9, P.rust, 200);
  canvas.set(18, 22, P.rust, 170);
  canvas.set(12, 28, P.ironLight, 120);

  return canvas;
}

// A threadbare runner rug. It is drawn top-down so it lies flat under the
// player, and the torn patches are punched out to show the floorboards.
function drawRug() {
  const canvas = new Canvas(224, 112);
  const random = createRandom(0x5eed11);

  const border = [112, 63, 46];
  const borderLight = [150, 92, 58];
  const field = [72, 48, 42];
  const fieldDark = [54, 38, 36];
  const thread = [168, 132, 76];
  const threadDim = [116, 91, 57];

  // Woven body with slightly ragged corners.
  canvas.rect(8, 12, 208, 88, fieldDark);
  canvas.rect(10, 10, 204, 92, border);
  canvas.rect(14, 14, 196, 84, borderLight, 180);
  canvas.rect(18, 18, 188, 76, field);
  canvas.rect(22, 22, 180, 68, fieldDark, 150);
  canvas.outline(10, 10, 204, 92, [42, 30, 27]);

  // Faded geometric border.
  for (let x = 20; x < 204; x += 12) {
    canvas.rect(x, 15, 4, 4, thread, 150);
    canvas.rect(x + 5, 15, 2, 2, threadDim, 160);
    canvas.rect(x, 93, 4, 4, thread, 130);
  }
  for (let y = 26; y < 88; y += 12) {
    canvas.rect(15, y, 4, 4, thread, 130);
    canvas.rect(205, y, 4, 4, thread, 130);
  }

  // Central lozenge and two small side medallions.
  const medallion = (cx, cy, size) => {
    for (let step = 0; step <= size; step += 1) {
      const half = size - step;
      canvas.line(cx - half, cy - step, cx, cy - step, threadDim, 190);
      canvas.line(cx, cy - step, cx + half, cy - step, threadDim, 190);
      canvas.line(cx - half, cy + step, cx, cy + step, threadDim, 190);
      canvas.line(cx, cy + step, cx + half, cy + step, threadDim, 190);
    }
    canvas.line(cx - 2, cy - 3, cx + 2, cy - 3, thread, 180);
    canvas.line(cx, cy - 6, cx, cy + 4, thread, 150);
  };
  medallion(112, 56, 24);
  medallion(54, 56, 13);
  medallion(170, 56, 13);

  for (let x = 34; x < 196; x += 22) {
    canvas.set(x, 45, thread, 150);
    canvas.set(x + 3, 68, thread, 130);
  }

  // Frayed fringe at both ends.
  for (let y = 14; y < 98; y += 4) {
    const length = 3 + Math.floor(random() * 5);
    for (let x = 1; x < 1 + length; x += 1) {
      canvas.set(x, y, threadDim, 90 + Math.floor(random() * 100));
    }
    const rightLength = 3 + Math.floor(random() * 5);
    for (let x = 223; x > 223 - rightLength; x -= 1) {
      canvas.set(x, y, threadDim, 90 + Math.floor(random() * 100));
    }
  }

  // Wear, tears and holes. The holes are transparent so the boards show.
  const holes = [
    [70, 31, 11, 6],
    [134, 74, 14, 7],
    [181, 39, 8, 8],
    [42, 78, 8, 5]
  ];
  holes.forEach(([x, y, w, h]) => {
    canvas.clear(x, y, w, h);
    canvas.rect(x - 1, y + h, w + 2, 1, threadDim, 160);
    canvas.rect(x + 2, y - 1, w - 4, 1, thread, 120);
  });
  // A long split along the weave.
  for (let step = 0; step < 26; step += 1) {
    canvas.set(96 + Math.floor(step * 0.7), 68 + step, fieldDark, 190);
  }

  // Dust settled over the pile.
  for (let speck = 0; speck < 70; speck += 1) {
    canvas.set(
      12 + Math.floor(random() * 200),
      14 + Math.floor(random() * 84),
      P.dustDim,
      50 + Math.floor(random() * 60)
    );
  }

  return canvas;
}

// Scattered debris: split boards, a broken cup, nails and plaster crumbs.
function drawDebris() {
  const canvas = new Canvas(80, 48);

  // Two lengths of broken floorboard.
  canvas.line(4, 34, 34, 26, P.woodDeep);
  canvas.line(4, 35, 34, 27, P.woodDark);
  canvas.line(5, 36, 35, 28, P.woodMid, 160);
  canvas.set(35, 26, P.woodPale);

  canvas.line(28, 42, 62, 36, P.woodDeep);
  canvas.line(28, 43, 62, 37, P.woodDark);
  canvas.line(29, 44, 63, 38, P.woodMid, 150);
  canvas.set(63, 37, P.woodPale, 170);

  // A short splinter standing up from the pile.
  canvas.line(45, 36, 51, 18, P.woodDark);
  canvas.line(46, 36, 52, 18, P.woodMid, 210);
  canvas.set(51, 19, P.woodPale);

  // Cracked cup and its chips.
  canvas.rect(14, 20, 9, 6, P.plasterDark);
  canvas.rect(15, 21, 7, 3, P.plasterMid);
  canvas.outline(14, 20, 9, 6, P.plasterDeep);
  canvas.set(19, 20, P.plasterDeep);
  canvas.set(20, 21, P.shadow);
  canvas.clear(22, 20, 2, 2);
  [[9, 27], [24, 25], [27, 28]].forEach(([x, y]) => {
    canvas.set(x, y, P.plasterLight, 190);
    canvas.set(x + 1, y, P.plasterDark, 160);
  });

  // Nails and grit.
  [[37, 32], [56, 40], [67, 30], [20, 38]].forEach(([x, y]) => {
    canvas.set(x, y, P.ironLight);
    canvas.set(x + 1, y, P.rust, 180);
  });
  for (let speck = 0; speck < 22; speck += 1) {
    const x = 4 + Math.floor(createRandom(0x5eed12 + speck)() * 70);
    const y = 22 + Math.floor(createRandom(0x5eed42 + speck)() * 22);
    canvas.set(x, y, P.dustDim, 90);
  }

  return canvas;
}

// A damp patch and crack on the plaster wall. Kept low-contrast so it adds
// age without fighting the portrait.
function drawWallStain() {
  const canvas = new Canvas(80, 48);
  const random = createRandom(0x5eed13);

  // Water bloom.
  canvas.disc(38, 20, 22, P.plasterDeep, 52);
  canvas.disc(30, 17, 15, P.plasterDeep, 44);
  canvas.disc(51, 24, 17, P.plasterDeep, 40);
  canvas.disc(38, 21, 13, [44, 38, 32], 46);

  // Drips running down the wall.
  for (let drip = 0; drip < 6; drip += 1) {
    const x = 20 + Math.floor(random() * 44);
    const length = 8 + Math.floor(random() * 22);
    for (let step = 0; step < length; step += 1) {
      canvas.set(x, 24 + step, P.plasterDeep, 36 + Math.floor(random() * 26));
    }
    canvas.set(x, 24 + length, [40, 35, 30], 70);
  }

  // Hairline crack and one chipped patch showing the lath.
  const crack = [[12, 6], [18, 16], [16, 24], [23, 34], [21, 44]];
  for (let step = 0; step < crack.length - 1; step += 1) {
    canvas.line(crack[step][0], crack[step][1], crack[step + 1][0], crack[step + 1][1], [43, 37, 31]);
    canvas.set(crack[step][0] + 1, crack[step][1], P.plasterLight, 70);
  }
  canvas.rect(55, 10, 9, 7, [42, 36, 30]);
  for (let line = 0; line < 3; line += 1) {
    canvas.rect(56, 11 + line * 2, 7, 1, P.woodDeep);
  }
  canvas.set(64, 17, P.plasterLight, 90);

  return canvas;
}

// A mouse hole cut through the skirting board.
function drawMouseHole() {
  const canvas = new Canvas(28, 20);

  canvas.rect(3, 16, 22, 4, P.woodDark);
  canvas.rect(3, 16, 22, 1, P.woodMid);
  canvas.disc(14, 14, 8, P.shadow);
  canvas.rect(6, 10, 16, 8, P.shadow);
  canvas.rect(8, 13, 12, 5, [7, 6, 6]);
  canvas.disc(14, 13, 4, [4, 4, 5]);
  canvas.set(8, 10, P.woodPale, 140);
  canvas.set(20, 10, P.woodLight, 120);
  canvas.set(9, 18, P.dustDim, 120);
  canvas.set(18, 19, P.dustDim, 100);

  return canvas;
}

// A small stack of swollen, abandoned books.
function drawBooks() {
  const canvas = new Canvas(56, 40);

  // Bottom book.
  canvas.rect(5, 30, 42, 7, P.seal);
  canvas.rect(5, 30, 42, 2, P.sealLight);
  canvas.rect(5, 35, 42, 2, P.shadow);
  canvas.rect(10, 31, 32, 1, P.parchmentDark, 150);
  // Middle book.
  canvas.rect(9, 22, 38, 8, [54, 72, 63]);
  canvas.rect(9, 22, 38, 2, [82, 103, 89]);
  canvas.rect(9, 28, 38, 2, P.shadow);
  canvas.rect(15, 23, 26, 1, P.parchmentDark, 140);
  // Top book, slipped sideways.
  canvas.rect(16, 15, 32, 7, P.ochreDim);
  canvas.rect(16, 15, 32, 2, P.ochre);
  canvas.rect(16, 20, 32, 2, P.shadow);
  canvas.set(24, 17, P.parchment, 120);
  canvas.set(36, 18, P.parchmentDark, 150);

  // A book fallen open against the stack.
  canvas.rect(38, 32, 14, 3, P.parchmentDark);
  canvas.rect(39, 30, 12, 2, P.parchment);
  canvas.line(45, 30, 45, 34, P.ink, 130);
  for (let line = 0; line < 2; line += 1) {
    canvas.rect(40, 31 + line, 4, 1, P.ink, 120);
    canvas.rect(46, 31 + line, 4, 1, P.ink, 120);
  }

  // Dust and a cobweb thread over the pile.
  for (let speck = 0; speck < 14; speck += 1) {
    canvas.set(6 + ((speck * 13) % 42), 14 + ((speck * 7) % 24), P.dustDim, 90);
  }
  canvas.line(2, 3, 18, 15, P.dustDim, 70);
  canvas.line(2, 3, 8, 16, P.dustDim, 60);

  return canvas;
}

// ---------------------------------------------------------------------------
// Write the set
// ---------------------------------------------------------------------------

const assets = [
  ["tiles/tile-abandoned-floor.png", drawFloorTile()],
  ["tiles/tile-abandoned-floor-broken.png", drawBrokenFloorTile()],
  ["tiles/tile-abandoned-plank.png", drawPlankTile()],
  ["tiles/tile-abandoned-plaster.png", drawPlasterTile()],
  ["props/ah-painting.png", drawPainting()],
  ["props/ah-table.png", drawTable()],
  ["props/ah-shelf.png", drawShelf()],
  ["props/ah-crate.png", drawCrate()],
  ["props/ah-cobweb.png", drawCobweb()],
  ["props/ah-chair.png", drawChair()],
  ["props/ah-lantern.png", drawLantern()],
  ["props/ah-letter.png", drawLetter()],
  ["props/ah-window.png", drawWindow()],
  ["props/ah-hook.png", drawHook()],
  ["props/ah-corner.png", drawCornerPost()],
  ["props/ah-rug.png", drawRug()],
  ["props/ah-debris.png", drawDebris()],
  ["props/ah-wall-stain.png", drawWallStain()],
  ["props/ah-mouse-hole.png", drawMouseHole()],
  ["props/ah-books.png", drawBooks()]
];

for (const [relative, canvas] of assets) {
  const target = resolve(OUT_ROOT, relative);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, encodePng(canvas));
  console.log(`wrote ${relative} (${canvas.width}x${canvas.height})`);
}

console.log(`\n${assets.length} assets written to ${OUT_ROOT}`);
