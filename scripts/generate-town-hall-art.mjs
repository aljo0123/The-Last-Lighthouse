// Generates the original pixel-art set for the Town Hall interior.
//
// Every asset is drawn from scratch on a 1-pixel grid, matching the art pipeline
// used by the abandoned house (public/assets/art/{tiles,props}, transparent PNGs, nearest-neighbour).
//
// Usage: node scripts/generate-town-hall-art.mjs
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
// Town Hall Palette
// ---------------------------------------------------------------------------

const P = {
  void: [0, 0, 0],
  shadow: [18, 14, 10],
  shadowDark: [28, 20, 14],
  woodDeep: [44, 28, 18],
  woodDark: [64, 42, 26],
  woodMid: [88, 60, 38],
  woodLight: [116, 82, 52],
  woodPale: [148, 108, 70],
  woodWarm: [176, 132, 88],
  woodHighlight: [204, 160, 110],
  parquetDark: [70, 48, 30],
  parquetMid: [96, 68, 44],
  parquetLight: [126, 92, 58],
  parquetPale: [154, 116, 76],
  plasterDeep: [62, 54, 44],
  plasterDark: [88, 78, 64],
  plasterMid: [118, 106, 90],
  plasterLight: [146, 134, 116],
  plasterPale: [174, 162, 142],
  plasterWarm: [198, 186, 166],
  ironDeep: [34, 32, 30],
  iron: [56, 52, 48],
  ironLight: [82, 78, 72],
  ironRust: [112, 64, 40],
  brassDeep: [108, 80, 36],
  brass: [168, 130, 60],
  brassLight: [216, 176, 88],
  brassPale: [248, 218, 140],
  gold: [238, 196, 82],
  goldLight: [255, 230, 140],
  candle: [255, 206, 110],
  candleHot: [255, 242, 186],
  flameCore: [255, 255, 230],
  windowSky: [180, 208, 232],
  windowSkyWarm: [224, 210, 178],
  windowGlass: [134, 164, 186],
  windowFrame: [52, 38, 26],
  parchmentDeep: [142, 126, 96],
  parchmentDark: [178, 160, 124],
  parchmentMid: [208, 192, 154],
  parchmentLight: [230, 218, 184],
  parchmentPale: [244, 236, 210],
  inkSepia: [62, 46, 32],
  inkFaded: [84, 68, 52],
  inkBlue: [48, 64, 84],
  waxSeal: [164, 40, 32],
  waxSealDark: [112, 24, 20],
  waxSealLight: [204, 72, 60],
  rugDark: [76, 20, 24],
  rugMid: [120, 32, 36],
  rugLight: [156, 48, 52],
  rugGold: [196, 154, 72],
  rugGoldLight: [228, 188, 108],
  rugCream: [224, 212, 182],
  baizeDark: [24, 52, 34],
  baizeMid: [38, 76, 48],
  baizeLight: [54, 98, 66],
  bookRed: [118, 36, 32],
  bookBlue: [36, 56, 88],
  bookGreen: [38, 68, 46],
  bookBrown: [86, 54, 34],
  bookGold: [208, 168, 76]
};

// ---------------------------------------------------------------------------
// Tiles
// ---------------------------------------------------------------------------

// Seamless 64x32 polished warm oak floor tile.
// Two courses of long boards: the upper course runs the full width of the
// tile, the lower is jointed at the halfway mark, so the stagger survives the
// repeat and the field reads as a laid parquet floor rather than as brickwork.
function drawFloorTile() {
  const canvas = new Canvas(64, 32);
  const random = createRandom(0x711a01);
  const boardHeight = 16;

  for (let row = 0; row < 2; row += 1) {
    const y0 = row * boardHeight;

    // Both courses share a base tone; the lower course is washed a shade
    // lighter so the boards differ without banding into courses.
    canvas.rect(0, y0, 64, boardHeight, P.parquetMid);
    if (row === 1) {
      canvas.rect(0, y0, 64, boardHeight, P.parquetLight, 110);
    }

    // Long grain strokes running with the board, wrapping the tile edge.
    for (let grain = 0; grain < 11; grain += 1) {
      const gy = y0 + 2 + Math.floor(random() * (boardHeight - 4));
      const start = Math.floor(random() * 64);
      const length = 22 + Math.floor(random() * 40);
      const dark = random() > 0.35;
      for (let step = 0; step < length; step += 1) {
        const x = (start + step) % 64;
        canvas.set(
          x,
          gy,
          dark ? P.parquetDark : P.parquetPale,
          70 + Math.floor(random() * 70)
        );
      }
    }

    // Butt joint in the lower course only, so the two courses stagger.
    if (row === 1) {
      canvas.rect(32, y0 + 1, 1, boardHeight - 2, P.parquetDark, 190);
      canvas.set(33, y0 + 1, P.parquetPale, 110);
      canvas.set(33, y0 + 2, P.parquetPale, 80);
      canvas.set(33, y0 + boardHeight - 2, P.parquetDark, 130);
    }

    // Bevelled plank edges: a lit lip above, a shadowed seam below.
    canvas.rect(0, y0, 64, 1, P.parquetPale, 85);
    canvas.rect(0, y0 + boardHeight - 1, 64, 1, P.parquetDark, 150);

    // Brass nail heads beside the joint and at the tile seam.
    canvas.set(36, y0 + 3, P.brassDeep);
    canvas.set(36, y0 + boardHeight - 4, P.brassDeep);
    canvas.set(4, y0 + 3, P.brassDeep);
    canvas.set(4, y0 + boardHeight - 4, P.brassDeep);

    // A knot where a board was cut through the heartwood.
    if (row === 1) {
      const knotX = 46;
      const knotY = y0 + 8;
      canvas.disc(knotX, knotY, 2, P.parquetDark);
      canvas.set(knotX, knotY - 2, P.parquetPale, 110);
      canvas.set(knotX + 1, knotY + 1, P.parquetDark);
    }
  }

  // A diagonal wax sheen crossing the boards. The slope is 1px per column and
  // the tile is a multiple of 32 tall, so the band wraps seamlessly.
  for (let x = 0; x < 64; x += 1) {
    for (let band = 0; band < 3; band += 1) {
      const y = ((x + 9 + band) % 32 + 32) % 32;
      canvas.set(x, y, P.parquetPale, band === 1 ? 58 : 30);
    }
  }

  return canvas;
}

// Seamless 32x128 town hall wall tile, top to bottom:
//   crown moulding, picture rail, aged plaster with a crack, carved dado rail,
//   oak wainscot with a recessed lozenge panel, and a skirting board.
// The scene shows exactly one tile height, so every stage lands in frame.
function drawWallTile() {
  const canvas = new Canvas(32, 128);
  const random = createRandom(0x711a02);

  // Ceiling shadow and crown moulding (y 0-9).
  canvas.rect(0, 0, 32, 4, P.shadow);
  canvas.rect(0, 4, 32, 1, P.woodHighlight);
  canvas.rect(0, 5, 32, 3, P.woodDark);
  canvas.rect(0, 8, 32, 1, P.shadowDark);

  // Plaster field (y 10-69) with a quiet dither so it reads as a surface.
  canvas.rect(0, 10, 32, 60, P.plasterMid);
  canvas.dither(0, 14, 32, 52, P.plasterMid, P.plasterLight, 0.34);

  // Ambient occlusion under the moulding and above the dado.
  for (let y = 10; y < 20; y += 1) {
    canvas.rect(0, y, 32, 1, P.plasterDeep, Math.round(96 - (y - 10) * 9));
  }
  for (let y = 60; y < 70; y += 1) {
    canvas.rect(0, y, 32, 1, P.plasterDeep, Math.round(28 + (y - 60) * 8));
  }

  // A hairline crack running the width of the plaster. Its endpoints share a
  // row, so the fissure joins up cleanly across the tile seam.
  const crack = [[0, 44], [5, 42], [11, 45], [17, 43], [23, 46], [28, 44], [32, 44]];
  for (let step = 0; step < crack.length - 1; step += 1) {
    canvas.line(crack[step][0], crack[step][1], crack[step + 1][0], crack[step + 1][1], P.plasterDeep, 175);
    canvas.line(crack[step][0], crack[step][1] + 1, crack[step + 1][0], crack[step + 1][1] + 1, P.plasterPale, 60);
  }

  // Old smoke patina settling into the plaster. Each blotch is drawn twice,
  // once either side of the seam, so one that crosses the edge stays whole.
  for (let spot = 0; spot < 8; spot += 1) {
    const x = Math.floor(random() * 32);
    const y = 16 + Math.floor(random() * 44);
    const width = 2 + Math.floor(random() * 4);
    canvas.rect(x, y, width, 2, P.plasterDark, 36);
    canvas.rect(x - 32, y, width, 2, P.plasterDark, 36);
  }

  // Carved oak dado rail (y 70-76).
  canvas.rect(0, 70, 32, 1, P.woodHighlight);
  canvas.rect(0, 71, 32, 2, P.woodLight);
  canvas.rect(0, 73, 32, 2, P.woodMid);
  canvas.rect(0, 75, 32, 1, P.woodDark);
  canvas.rect(0, 76, 32, 1, P.shadowDark);

  // Oak wainscot (y 77-116). The stiles sit on the tile seam so the panelling
  // stays continuous when the tile repeats.
  canvas.rect(0, 77, 32, 40, P.woodDark);
  canvas.rect(0, 77, 4, 40, P.woodMid);
  canvas.rect(28, 77, 4, 40, P.woodMid);
  canvas.rect(0, 77, 4, 1, P.woodLight);
  canvas.rect(28, 77, 4, 1, P.woodLight);
  canvas.rect(3, 78, 1, 38, P.woodDeep, 160);
  canvas.rect(28, 78, 1, 38, P.woodDeep, 160);

  // Recessed panel with a bevelled inner field.
  canvas.rect(4, 81, 24, 32, P.woodMid);
  canvas.outline(4, 81, 24, 32, P.woodDeep);
  canvas.line(5, 82, 27, 82, P.woodLight);
  canvas.line(5, 82, 5, 111, P.woodLight);
  canvas.line(5, 112, 27, 112, P.woodDeep, 230);
  canvas.line(27, 83, 27, 112, P.woodDeep, 230);
  canvas.rect(7, 85, 18, 24, P.woodDark, 70);

  // Carved lozenge centred in the panel.
  const cx = 16;
  const cy = 97;
  for (let r = 0; r <= 7; r += 1) {
    canvas.line(cx - r, cy - 7 + r, cx + r, cy - 7 + r, P.woodPale, 130);
    canvas.line(cx - r, cy + 7 - r, cx + r, cy + 7 - r, P.woodDeep, 150);
  }
  canvas.disc(cx, cy, 2, P.woodDeep);
  canvas.set(cx, cy - 1, P.woodHighlight);

  // Vertical grain on the stiles.
  [1, 30].forEach((gx) => {
    for (let gy = 79; gy < 115; gy += 1) {
      if ((gx + gy) % 5 === 0) {
        canvas.set(gx, gy, P.woodDeep, 90);
      }
    }
  });

  // Skirting board (y 117-127).
  canvas.rect(0, 117, 32, 1, P.woodPale);
  canvas.rect(0, 118, 32, 7, P.woodDeep);
  canvas.rect(0, 118, 32, 2, P.woodMid);
  canvas.rect(0, 125, 32, 2, P.shadow);
  for (let gx = 4; gx < 32; gx += 8) {
    canvas.rect(gx, 120, 1, 4, P.woodDark, 160);
  }

  return canvas;
}

// Seamless 32x32 oak plank tile for the side walls and the south wall bands.
// Four vertical boards with lit edges, shadowed seams, flowing grain and a
// wrapping horizontal joint.
function drawPlankTile() {
  const canvas = new Canvas(32, 32);
  const random = createRandom(0x711a03);

  canvas.rect(0, 0, 32, 32, P.woodDeep);

  for (let x = 0; x < 32; x += 8) {
    canvas.rect(x, 0, 7, 32, P.woodDark);
    canvas.rect(x, 0, 1, 32, P.woodLight, 235);
    canvas.rect(x + 6, 0, 1, 32, P.shadow, 210);

    for (let grain = 0; grain < 4; grain += 1) {
      const gx = x + 2 + Math.floor(random() * 4);
      const gy = Math.floor(random() * 32);
      const length = 8 + Math.floor(random() * 12);
      for (let step = 0; step < length; step += 1) {
        canvas.set(gx, (gy + step) % 32, P.woodDeep, 115);
      }
    }
  }

  // A horizontal board joint that wraps around the tile.
  canvas.rect(0, 15, 32, 1, P.shadow, 220);
  canvas.rect(0, 16, 32, 1, P.woodMid, 130);
  canvas.rect(0, 14, 32, 1, P.woodLight, 90);

  // Nail heads pinning the boards at the joint.
  [3, 11, 19, 27].forEach((nx) => {
    canvas.set(nx, 12, P.brassDeep);
    canvas.set(nx, 19, P.brassDeep);
  });

  // Settled grime in the seams.
  for (let spot = 0; spot < 10; spot += 1) {
    canvas.set(Math.floor(random() * 32), Math.floor(random() * 32), P.shadow, 80);
  }

  return canvas;
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

// Exposed massive ceiling timber beam (128x24).
function drawBeam() {
  const canvas = new Canvas(128, 24);
  const random = createRandom(0x711a04);

  // Drop shadow cast downward
  canvas.rect(0, 18, 128, 6, P.shadow, 140);

  // Solid oak beam
  canvas.rect(0, 2, 128, 16, P.woodDark);
  canvas.rect(0, 2, 128, 2, P.woodWarm);
  canvas.rect(0, 2, 128, 1, P.woodHighlight, 220);
  canvas.rect(0, 16, 128, 2, P.woodDeep);
  canvas.rect(0, 17, 128, 1, P.shadow, 200);

  // Timber grain fissures running the length of the beam
  for (let grain = 0; grain < 9; grain += 1) {
    const gy = 5 + Math.floor(random() * 10);
    const start = Math.floor(random() * 120);
    const length = 14 + Math.floor(random() * 40);
    for (let step = 0; step < length; step += 1) {
      const x = (start + step) % 128;
      canvas.set(x, gy, random() > 0.7 ? P.woodLight : P.woodDeep, 120);
    }
  }
  canvas.line(10, 6, 42, 6, P.woodDeep, 150);
  canvas.line(54, 11, 92, 11, P.woodDeep, 130);
  canvas.line(80, 5, 118, 5, P.woodWarm, 110);

  // Iron mounting brackets & square rivets at beam ends and center
  [14, 64, 114].forEach((bx) => {
    canvas.rect(bx - 4, 1, 8, 18, P.iron);
    canvas.rect(bx - 4, 1, 8, 1, P.ironLight);
    canvas.rect(bx - 4, 18, 8, 1, P.ironDeep);
    canvas.outline(bx - 4, 1, 8, 18, P.shadow);
    // Square rivets
    canvas.rect(bx - 2, 4, 2, 2, P.ironLight);
    canvas.rect(bx - 2, 13, 2, 2, P.ironLight);
    canvas.set(bx - 2, 4, P.plasterPale, 120);
  });

  return canvas;
}

// Grand reception desk (256x128). Sits at (480, 175).
function drawReceptionDesk() {
  const canvas = new Canvas(256, 128);

  // Drop shadow
  canvas.rect(12, 112, 232, 16, P.shadow, 180);

  // Plinth base
  canvas.rect(14, 104, 228, 12, P.woodDeep);
  canvas.rect(14, 104, 228, 2, P.woodLight);

  // Front panel structure (y: 28-104)
  canvas.rect(18, 28, 220, 76, P.woodDark);

  // Three ornate recessed architectural panels
  const panelWidth = 60;
  const panelGap = 12;
  const startX = 26;
  for (let p = 0; p < 3; p += 1) {
    const px = startX + p * (panelWidth + panelGap);
    // Outer frame
    canvas.rect(px, 34, panelWidth, 64, P.woodDeep);
    canvas.rect(px + 2, 36, panelWidth - 4, 60, P.woodMid);
    canvas.outline(px + 2, 36, panelWidth - 4, 60, P.woodDeep);
    // Inset bevel
    canvas.line(px + 3, 37, px + panelWidth - 4, 37, P.woodLight);
    canvas.line(px + 3, 37, px + 3, 94, P.woodLight);
    canvas.line(px + 4, 94, px + panelWidth - 3, 94, P.woodDeep);
    canvas.line(px + panelWidth - 3, 38, px + panelWidth - 3, 94, P.woodDeep);

    // Center decorative diamond
    const midX = px + panelWidth / 2;
    const midY = 66;
    for (let r = 0; r <= 8; r += 1) {
      canvas.line(midX - r, midY - 8 + r, midX + r, midY - 8 + r, P.woodPale, 110);
      canvas.line(midX - r, midY + 8 - r, midX + r, midY + 8 - r, P.woodDeep, 110);
    }
  }

  // Polished tiered desktop surface (y: 12-28)
  canvas.rect(10, 18, 236, 12, P.woodLight);
  canvas.rect(8, 14, 240, 6, P.woodPale);
  canvas.rect(8, 14, 240, 1, P.woodHighlight);
  canvas.rect(8, 19, 240, 2, P.woodDark);

  // Central brass plaque on desk face
  canvas.rect(108, 40, 40, 14, P.brass);
  canvas.outline(108, 40, 40, 14, P.brassDeep);
  canvas.rect(109, 41, 38, 1, P.brassPale);
  // Engraved letters hint
  canvas.line(114, 46, 142, 46, P.inkSepia, 190);
  canvas.line(116, 49, 140, 49, P.inkSepia, 160);

  // Desktop items:
  // 1. Open municipal registry ledger (left side)
  const bookX = 36;
  const bookY = 6;
  canvas.rect(bookX, bookY + 2, 36, 14, P.bookBrown);
  canvas.rect(bookX + 2, bookY, 15, 14, P.parchmentLight);
  canvas.rect(bookX + 19, bookY, 15, 14, P.parchmentMid);
  canvas.line(bookX + 17, bookY, bookX + 17, bookY + 14, P.inkSepia);
  // Ruled lines of writing
  for (let line = 2; line <= 10; line += 2) {
    canvas.line(bookX + 4, bookY + line, bookX + 15, bookY + line, P.inkSepia, 180);
    canvas.line(bookX + 21, bookY + line, bookX + 32, bookY + line, P.inkSepia, 180);
  }

  // 2. Brass inkstand with inkwell and white feather quill (next to book)
  canvas.rect(78, 12, 12, 6, P.brass);
  canvas.rect(81, 9, 6, 4, P.shadow); // inkwell opening
  canvas.line(84, 10, 96, 2, P.flameCore); // quill shaft
  canvas.line(85, 9, 95, 1, P.parchmentPale, 190); // quill vane

  // 3. Brass counter bell (right side)
  canvas.disc(200, 12, 5, P.brassLight);
  canvas.disc(200, 11, 4, P.brassPale);
  canvas.rect(198, 7, 4, 2, P.brass);
  canvas.rect(196, 15, 8, 2, P.brassDeep);

  // 4. Tied stack of town records with red seal ribbon
  canvas.rect(150, 8, 24, 10, P.parchmentMid);
  canvas.rect(152, 6, 20, 4, P.parchmentLight);
  canvas.rect(160, 6, 2, 12, P.waxSeal); // red ribbon
  canvas.disc(161, 12, 3, P.waxSeal); // seal rosette

  return canvas;
}

// Ornate council table (180x100). Sits at (480, 350).
// The tabletop is held 16px below the top edge so the brass candle and the
// meeting notes have headroom inside the canvas instead of being clipped.
function drawCouncilTable() {
  const canvas = new Canvas(180, 100);
  const random = createRandom(0x711a05);

  // Floor shadow
  canvas.rect(14, 86, 152, 12, P.shadow, 170);

  // Turned oak legs
  [18, 148].forEach((lx) => {
    canvas.rect(lx, 44, 14, 46, P.woodDark);
    canvas.rect(lx + 2, 44, 4, 46, P.woodLight);
    canvas.rect(lx + 10, 44, 4, 46, P.woodDeep);
    // Ring turnings
    canvas.rect(lx - 2, 54, 18, 4, P.woodPale);
    canvas.rect(lx - 2, 74, 18, 4, P.woodPale);
    canvas.rect(lx - 1, 86, 16, 4, P.woodDeep);
    canvas.rect(lx - 2, 54, 18, 1, P.woodHighlight);
    canvas.rect(lx - 2, 74, 18, 1, P.woodHighlight);
  });
  // Cross stretcher bar connecting legs
  canvas.rect(26, 78, 128, 6, P.woodDark);
  canvas.rect(26, 78, 128, 1, P.woodLight);
  canvas.rect(26, 83, 128, 1, P.woodDeep);

  // Table apron & top
  canvas.rect(12, 34, 156, 14, P.woodDark);
  canvas.rect(12, 34, 156, 2, P.woodHighlight);
  canvas.rect(8, 22, 164, 14, P.woodLight);
  canvas.rect(6, 16, 168, 8, P.woodPale);
  canvas.outline(6, 16, 168, 8, P.woodHighlight);
  canvas.rect(6, 23, 168, 1, P.woodDeep, 190);

  // Inlaid emerald-green baize / leather writing pad
  canvas.rect(28, 18, 124, 12, P.baizeMid);
  canvas.outline(28, 18, 124, 12, P.baizeDark);
  // Gold tooling around the border
  canvas.outline(30, 19, 120, 10, P.gold);
  canvas.set(30, 19, P.goldLight);
  canvas.set(149, 19, P.goldLight);

  // Worn patches in the baize where hands have rested.
  for (let spot = 0; spot < 10; spot += 1) {
    const x = 32 + Math.floor(random() * 116);
    const y = 20 + Math.floor(random() * 8);
    canvas.set(x, y, P.baizeLight, 90);
  }

  // Brass candlestick with a lit candle, standing on the tabletop.
  canvas.rect(138, 13, 12, 3, P.brassDeep);
  canvas.rect(139, 12, 10, 1, P.brass);
  canvas.rect(142, 8, 4, 5, P.brass);
  canvas.rect(143, 4, 2, 4, P.parchmentPale);
  canvas.disc(144, 2, 3, P.candle);
  canvas.disc(144, 1, 2, P.candleHot);
  canvas.set(144, 0, P.flameCore);
  canvas.set(141, 9, P.brassLight);

  // Brass counter bell on the far end of the table
  canvas.disc(46, 14, 4, P.brassLight);
  canvas.disc(46, 13, 3, P.brassPale);
  canvas.rect(45, 10, 2, 2, P.brass);
  canvas.rect(43, 17, 6, 2, P.brassDeep);

  // Stack of meeting notes on the table
  canvas.rect(64, 17, 18, 9, P.parchmentLight);
  canvas.outline(64, 17, 18, 9, P.parchmentDeep);
  canvas.line(67, 19, 78, 19, P.inkSepia, 160);
  canvas.line(67, 21, 80, 21, P.inkSepia, 160);
  canvas.line(67, 23, 76, 23, P.inkSepia, 160);
  canvas.rect(66, 15, 14, 3, P.parchmentMid);

  return canvas;
}

// Worktable matching dimensions for tests (256x128).
function drawWorktable() {
  return drawReceptionDesk();
}

// Tall floor-to-ceiling archive bookcase (112x192). Sits at (145, 205) and (815, 205).
function drawShelf() {
  const canvas = new Canvas(112, 192);

  // Floor shadow
  canvas.rect(4, 184, 104, 8, P.shadow, 190);

  // Outer case
  canvas.rect(6, 6, 100, 180, P.woodDeep);
  canvas.rect(6, 6, 100, 8, P.woodDark);
  // Crown moulding
  canvas.rect(2, 2, 108, 6, P.woodLight);
  canvas.rect(4, 0, 104, 3, P.woodHighlight);
  canvas.rect(2, 7, 108, 2, P.shadowDark);

  // Plinth base
  canvas.rect(4, 178, 104, 10, P.woodDark);
  canvas.rect(4, 178, 104, 2, P.woodLight);

  // 4 Shelves at regular intervals
  const shelfY = [44, 88, 132, 172];
  shelfY.forEach((sy) => {
    canvas.rect(10, sy, 92, 6, P.woodLight);
    canvas.rect(10, sy, 92, 1, P.woodHighlight);
    canvas.rect(10, sy + 5, 92, 1, P.shadowDark);
  });

  // Shelf 1: Tall bound registries (red, brown, blue)
  let bx = 14;
  const colors1 = [P.bookRed, P.bookBrown, P.bookBrown, P.bookBlue, P.bookGreen, P.bookBrown, P.bookRed];
  colors1.forEach((col, idx) => {
    const bw = (idx % 2 === 0) ? 9 : 12;
    const bh = 28 - (idx % 3) * 2;
    canvas.rect(bx, 44 - bh, bw, bh, col);
    canvas.rect(bx + 1, 44 - bh, 1, bh, P.woodHighlight, 120);
    // Gold lettering bands on spine
    canvas.line(bx + 2, 44 - bh + 4, bx + bw - 2, 44 - bh + 4, P.bookGold);
    canvas.line(bx + 2, 44 - bh + 7, bx + bw - 2, 44 - bh + 7, P.bookGold);
    bx += bw + 1;
  });

  // Shelf 2: Leaning books and rolled blueprints/scrolls
  bx = 14;
  canvas.rect(bx, 88 - 26, 10, 26, P.bookBlue);
  canvas.rect(bx + 11, 88 - 24, 10, 24, P.bookGreen);
  // Leaning book
  canvas.line(bx + 22, 88, bx + 32, 88 - 22, P.bookRed);
  canvas.line(bx + 23, 88, bx + 33, 88 - 22, P.bookRed);
  canvas.line(bx + 24, 88, bx + 34, 88 - 22, P.bookRed);
  // Rolled scrolls tied with cord
  canvas.rect(58, 88 - 14, 22, 14, P.parchmentMid);
  canvas.circle = (cx, cy, r, c) => canvas.disc(cx, cy, r, c);
  canvas.rect(64, 88 - 14, 2, 14, P.waxSeal); // ribbon
  canvas.rect(72, 88 - 14, 2, 14, P.waxSeal);

  // Shelf 3: Folio binders and brass maritime compass
  bx = 14;
  for (let b = 0; b < 4; b += 1) {
    canvas.rect(bx, 132 - 28, 12, 28, P.bookBrown);
    canvas.rect(bx + 2, 132 - 24, 8, 8, P.bookGold, 180);
    bx += 14;
  }
  // Brass compass / chronometer on wooden mount
  canvas.disc(84, 132 - 12, 8, P.brass);
  canvas.disc(84, 132 - 12, 6, P.parchmentPale);
  canvas.line(84, 132 - 12, 87, 132 - 15, P.waxSeal); // compass needle

  // Shelf 4: Town ledger archives
  bx = 14;
  const colors4 = [P.bookGreen, P.bookRed, P.bookBlue, P.bookBrown, P.bookBrown, P.bookRed];
  colors4.forEach((col) => {
    canvas.rect(bx, 172 - 26, 13, 26, col);
    canvas.line(bx + 3, 172 - 18, bx + 10, 172 - 18, P.bookGold);
    bx += 14;
  });

  return canvas;
}

// Locked Town Archives Vault Cabinet (128x128). Sits at (690, 360).
function drawCabinet() {
  const canvas = new Canvas(128, 128);

  // Shadow
  canvas.rect(4, 118, 120, 10, P.shadow, 180);

  // Heavy dark oak frame
  canvas.rect(6, 6, 116, 114, P.woodDeep);
  canvas.outline(6, 6, 116, 114, P.woodDark);

  // Crown moulding & base
  canvas.rect(2, 2, 124, 6, P.woodLight);
  canvas.rect(4, 0, 120, 3, P.woodHighlight);
  canvas.rect(2, 118, 124, 8, P.woodDark);
  canvas.rect(2, 118, 124, 2, P.woodHighlight);

  // Two recessed door panels
  const doorW = 50;
  [12, 66].forEach((dx) => {
    canvas.rect(dx, 14, doorW, 100, P.woodDark);
    canvas.outline(dx, 14, doorW, 100, P.woodDeep);
    // Inset carved panels
    canvas.rect(dx + 4, 18, doorW - 8, 42, P.woodMid);
    canvas.outline(dx + 4, 18, doorW - 8, 42, P.woodDeep);
    canvas.rect(dx + 4, 66, doorW - 8, 42, P.woodMid);
    canvas.outline(dx + 4, 66, doorW - 8, 42, P.woodDeep);
  });

  // Wrought iron reinforced corner straps with rivets
  [[6, 6], [116, 6], [6, 112], [116, 112]].forEach(([cx, cy]) => {
    canvas.rect(cx, cy, 6, 6, P.iron);
    canvas.set(cx + 2, cy + 2, P.ironLight);
  });

  // Brass floral hinge plates on outer sides
  [[10, 24], [10, 96], [114, 24], [114, 96]].forEach(([hx, hy]) => {
    canvas.rect(hx, hy, 4, 12, P.brass);
    canvas.rect(hx + 1, hy + 2, 2, 2, P.brassPale);
    canvas.rect(hx + 1, hy + 8, 2, 2, P.brassPale);
  });

  // Central combination vault lock plate
  canvas.rect(48, 44, 32, 50, P.brass);
  canvas.outline(48, 44, 32, 50, P.brassDeep);
  canvas.rect(49, 45, 30, 1, P.brassPale);
  canvas.rect(50, 46, 28, 1, P.brassLight, 120);

  // Engraved maker's cartouche above the dials
  canvas.rect(54, 46, 20, 4, P.brassDeep, 150);
  canvas.rect(56, 47, 16, 2, P.brassPale, 110);

  // Three knurled combination dials, each with an index mark and a pointer.
  [56, 68, 80].forEach((dy, idx) => {
    // Index mark stamped into the plate above the wheel.
    canvas.rect(62, dy - 6, 4, 2, P.brassDeep);

    // Knurled rim.
    canvas.disc(64, dy, 6, P.brassDeep);
    canvas.disc(64, dy, 5, P.brass);
    canvas.disc(64, dy, 4, P.brassLight);
    for (let a = 0; a < 360; a += 45) {
      const rad = (a * Math.PI) / 180;
      const nx = Math.round(64 + Math.cos(rad) * 5.4);
      const ny = Math.round(dy + Math.sin(rad) * 5.4);
      canvas.set(nx, ny, P.brassDeep);
    }

    // Pointer resting against the index mark.
    canvas.set(64, dy - 3, P.brassPale);
    canvas.set(63, dy - 2, P.brassPale);
    canvas.set(65, dy - 2, P.brassPale);

    // Engraved station glyph worn into the face of the wheel.
    const glyphOffset = [0, 1, -1][idx];
    canvas.set(64, dy + glyphOffset, P.shadow);
  });

  // Heavy brass drop handle below the dials
  canvas.rect(62, 98, 4, 10, P.brass);
  canvas.rect(60, 106, 8, 4, P.brassLight);
  canvas.rect(60, 109, 8, 1, P.brassDeep);
  canvas.set(61, 99, P.brassPale);

  return canvas;
}

// Opened Cabinet showing velvet-lined interior (128x128).
function drawCabinetOpen() {
  const canvas = new Canvas(128, 128);

  // Shadow
  canvas.rect(4, 118, 120, 10, P.shadow, 180);

  // Outer frame
  canvas.rect(6, 6, 116, 114, P.woodDeep);
  canvas.rect(2, 2, 124, 6, P.woodLight);
  canvas.rect(2, 118, 124, 8, P.woodDark);

  // Dark interior velvet cavity
  canvas.rect(14, 14, 100, 100, [32, 14, 18]);
  canvas.outline(14, 14, 100, 100, P.shadow);

  // Velvet sheen & carved shelf
  canvas.rect(16, 62, 96, 6, P.woodLight);
  canvas.rect(16, 62, 96, 1, P.woodHighlight);

  // Empty velvet presentation cradle for the Brass Lens
  canvas.disc(64, 60, 10, [56, 18, 24]);
  canvas.outline(54, 52, 20, 12, P.gold, 140);

  // Open doors swung to the sides
  canvas.rect(2, 18, 12, 94, P.woodDark);
  canvas.rect(114, 18, 12, 94, P.woodDark);
  canvas.rect(2, 18, 2, 94, P.woodLight);
  canvas.rect(124, 18, 2, 94, P.woodDeep);

  return canvas;
}

// Municipal storage crate (64x64). Sits at (355, 350) and (605, 350).
function drawCrate() {
  const canvas = new Canvas(64, 64);

  // Drop shadow
  canvas.rect(2, 58, 60, 6, P.shadow, 160);

  // Main crate body
  canvas.rect(4, 4, 56, 56, P.woodMid);
  canvas.outline(4, 4, 56, 56, P.woodDark);

  // Horizontal planks
  for (let y = 4; y < 60; y += 14) {
    canvas.line(4, y, 60, y, P.woodDeep);
    canvas.line(4, y + 1, 60, y + 1, P.woodLight, 140);
  }

  // Diagonal cross bracing
  canvas.line(6, 6, 56, 56, P.woodDark);
  canvas.line(7, 6, 57, 56, P.woodLight, 120);
  canvas.line(6, 56, 56, 6, P.woodDark);
  canvas.line(7, 56, 57, 6, P.woodLight, 120);

  // Iron corner brackets with rivets
  [[4, 4], [52, 4], [4, 52], [52, 52]].forEach(([cx, cy]) => {
    canvas.rect(cx, cy, 8, 8, P.iron);
    canvas.set(cx + 2, cy + 2, P.ironLight);
    canvas.set(cx + 5, cy + 5, P.ironDeep);
  });

  // Stenciled town marking / shipping label
  canvas.rect(18, 24, 28, 16, P.parchmentLight);
  canvas.outline(18, 24, 28, 16, P.parchmentDeep);
  canvas.line(22, 28, 42, 28, P.inkSepia, 160);
  canvas.line(22, 32, 40, 32, P.inkSepia, 160);
  canvas.line(22, 36, 36, 36, P.inkSepia, 160);

  return canvas;
}

// Clue 1: Island Navigation Map in walnut frame (100x72). Sits at (275, 112).
function drawMap() {
  const canvas = new Canvas(100, 72);

  // Walnut frame
  canvas.rect(0, 0, 100, 72, P.woodDark);
  canvas.rect(0, 0, 100, 2, P.woodHighlight);
  canvas.rect(0, 70, 100, 2, P.shadow);
  canvas.outline(0, 0, 100, 72, P.woodDeep);

  // Aged vellum parchment map field (y: 4-68, x: 4-96)
  canvas.rect(4, 4, 92, 64, P.parchmentMid);
  canvas.dither(4, 4, 92, 64, P.parchmentMid, P.parchmentLight, 0.4);

  // Outer neatline border
  canvas.outline(6, 6, 88, 60, P.parchmentDeep);
  canvas.outline(8, 8, 84, 56, P.inkSepia);

  // Island coastline contours
  const coastPoints = [
    [16, 26], [22, 18], [34, 16], [48, 20], [60, 16], [74, 22], [82, 32],
    [84, 46], [76, 56], [62, 58], [46, 54], [32, 56], [20, 50], [14, 38], [16, 26]
  ];
  for (let i = 0; i < coastPoints.length - 1; i += 1) {
    canvas.line(coastPoints[i][0], coastPoints[i][1], coastPoints[i + 1][0], coastPoints[i + 1][1], P.inkSepia);
  }
  // Island terrain wash
  canvas.disc(48, 36, 18, P.parchmentDark, 120);
  canvas.disc(64, 34, 12, P.parchmentDark, 110);

  // Rhumb navigation lines crossing the map
  canvas.line(10, 14, 88, 58, P.inkFaded, 90);
  canvas.line(10, 58, 88, 14, P.inkFaded, 90);
  canvas.line(48, 10, 48, 62, P.inkFaded, 90);

  // Nautical Compass Rose (bottom right)
  const cx = 72;
  const cy = 48;
  canvas.disc(cx, cy, 7, P.gold);
  canvas.disc(cx, cy, 5, P.parchmentLight);
  canvas.line(cx, cy - 8, cx, cy + 8, P.waxSeal); // North arrow
  canvas.line(cx - 8, cy, cx + 8, cy, P.inkSepia);

  // THE MOON SEAL (Clue 1: "The map marks the Moon as the first seal")
  // Bold golden moon emblem in upper left sea quadrant
  const mx = 24;
  const my = 20;
  canvas.disc(mx, my, 8, P.gold);
  canvas.disc(mx + 3, my - 1, 7, P.parchmentMid); // crescent carve
  canvas.outline(mx - 8, my - 8, 16, 16, P.waxSeal, 140); // red ink circle seal

  return canvas;
}

// Clue 2: Mayor's Note on desk blotter (64x48). Sits at (650, 242).
function drawMayorNote() {
  const canvas = new Canvas(64, 48);

  // Leather desk blotter pad
  canvas.rect(0, 0, 64, 48, P.woodDark);
  canvas.rect(2, 2, 60, 44, P.baizeDark);

  // Folded / tilted rag paper document
  canvas.rect(8, 4, 48, 38, P.parchmentPale);
  canvas.outline(8, 4, 48, 38, P.parchmentDeep);

  // Town Council letterhead crest (top)
  canvas.disc(32, 10, 4, P.gold);
  canvas.set(32, 10, P.waxSeal);

  // Cursive writing lines
  for (let y = 18; y <= 34; y += 4) {
    canvas.line(12, y, 52, y, P.inkSepia, 190);
  }

  // THE EYE SEAL (Clue 2: "The mayor wrote that the Eye follows the Moon")
  // Red wax seal stamped with an open eye emblem
  const ex = 42;
  const ey = 32;
  canvas.disc(ex, ey, 6, P.waxSeal);
  canvas.disc(ex, ey, 5, P.waxSealLight);
  // Eye glyph
  for (let dx = -4; dx <= 4; dx += 1) {
    const half = Math.round(2 * Math.sqrt(Math.max(0, 1 - (dx * dx) / 16)));
    canvas.set(ex + dx, ey - half, P.waxSealDark);
    canvas.set(ex + dx, ey + half, P.waxSealDark);
  }
  canvas.set(ex, ey, P.waxSealDark); // pupil

  return canvas;
}

// Clue 3: Lighthouse Registry Record (76x58). Sits at (275, 278).
function drawLighthouseRecord() {
  const canvas = new Canvas(76, 58);

  // Bound open leather ledger cover
  canvas.rect(0, 2, 76, 54, P.bookBrown);
  canvas.outline(0, 2, 76, 54, P.woodDeep);

  // Left & right vellum pages
  canvas.rect(3, 4, 34, 50, P.parchmentLight);
  canvas.rect(39, 4, 34, 50, P.parchmentMid);
  canvas.line(37, 4, 37, 54, P.inkSepia); // book spine seam

  // Left page: Harbour shipping log rows
  for (let y = 8; y <= 48; y += 4) {
    canvas.line(6, y, 34, y, P.inkSepia, 160);
  }

  // Right page: Harbour entries and THE LIGHTHOUSE SEAL
  for (let y = 8; y <= 20; y += 4) {
    canvas.line(42, y, 70, y, P.inkSepia, 160);
  }

  // THE LIGHTHOUSE SEAL (Clue 3: "The record says the Lighthouse is the final seal")
  // Detailed ink sketch of the lighthouse with beacon rays
  const lx = 56;
  const ly = 38;
  // Tower body
  for (let r = 0; r < 12; r += 1) {
    const tw = Math.round(5 - r * 0.15);
    canvas.line(lx - tw, ly + r, lx + tw, ly + r, P.inkSepia);
  }
  // Lantern room
  canvas.rect(lx - 3, ly - 3, 7, 3, P.inkSepia);
  canvas.set(lx, ly - 2, P.goldLight);
  // Three beam rays (matching lore)
  canvas.line(lx - 6, ly - 5, lx - 10, ly - 7, P.gold);
  canvas.line(lx + 6, ly - 5, lx + 10, ly - 7, P.gold);
  canvas.line(lx, ly - 5, lx, ly - 9, P.gold);

  // Red ribbon bookmark trailing down
  canvas.line(37, 20, 42, 56, P.waxSeal);

  return canvas;
}

// Grand heraldic town hall runner rug (384x160). Sits at (480, 320).
// The council table covers the middle of the rug in play, so the decoration is
// weighted to the border, the corners and the strip above the table: braided
// fringe, a double gold border with a running guilloche, an all-over lozenge
// lattice, and a crest medallion that stays visible above the tabletop.
function drawRug() {
  const canvas = new Canvas(384, 160);
  const random = createRandom(0x711a06);

  // Shadow under the rug so it sits into the floor
  canvas.rect(2, 2, 380, 156, P.shadow, 140);

  // Main deep burgundy field
  canvas.rect(6, 6, 372, 148, P.rugMid);

  // Woven weft: fine horizontal threads across the whole field.
  for (let y = 8; y < 152; y += 2) {
    canvas.rect(8, y, 368, 1, y % 4 === 0 ? P.rugDark : P.rugLight, 42);
  }

  // Fringed ends (braided tassel fringe on left & right)
  for (let y = 8; y < 152; y += 2) {
    canvas.set(4, y, P.rugCream);
    canvas.set(5, y, P.rugGold);
    canvas.set(378, y, P.rugGold);
    canvas.set(379, y, P.rugCream);
    if (y % 4 === 0) {
      canvas.set(3, y, P.rugGold, 160);
      canvas.set(380, y, P.rugGold, 160);
    }
  }

  // Ornate double gold border
  canvas.outline(10, 10, 364, 140, P.rugDark);
  canvas.outline(12, 12, 360, 136, P.rugGold);
  canvas.outline(14, 14, 356, 132, P.rugGoldLight);
  canvas.outline(17, 17, 350, 126, P.rugDark);
  canvas.outline(19, 19, 346, 122, P.rugGold, 170);

  // Running guilloche motif inside the border, top and bottom rails.
  for (let x = 24; x < 356; x += 12) {
    canvas.line(x, 22, x + 6, 22, P.rugGold);
    canvas.line(x + 6, 22, x + 12, 26, P.rugGold, 150);
    canvas.line(x, 137, x + 6, 137, P.rugGold);
    canvas.line(x + 6, 141, x + 12, 137, P.rugGold, 150);
  }
  // Side rails.
  for (let y = 26; y < 134; y += 12) {
    canvas.line(22, y, 22, y + 6, P.rugGold);
    canvas.line(361, y, 361, y + 6, P.rugGold);
  }

  // All-over lozenge lattice across the field.
  for (let row = 0; row < 5; row += 1) {
    for (let col = 0; col < 11; col += 1) {
      const cx = 40 + col * 32 + (row % 2 === 0 ? 0 : 16);
      const cy = 34 + row * 24;
      if (cx > 344 || cy > 126) {
        continue;
      }
      canvas.line(cx - 5, cy, cx, cy - 4, P.rugGold, 120);
      canvas.line(cx, cy - 4, cx + 5, cy, P.rugGold, 120);
      canvas.line(cx + 5, cy, cx, cy + 4, P.rugGoldLight, 90);
      canvas.line(cx, cy + 4, cx - 5, cy, P.rugGoldLight, 90);
      canvas.set(cx, cy, P.rugCream, 150);
    }
  }

  // Corner rosettes.
  [[26, 26], [357, 26], [26, 133], [357, 133]].forEach(([rx, ry]) => {
    canvas.disc(rx, ry, 7, P.rugDark);
    canvas.disc(rx, ry, 6, P.rugGold);
    canvas.disc(rx, ry, 3, P.rugMid);
    canvas.set(rx, ry - 1, P.rugGoldLight);
  });

  // Heraldic crest medallion, raised into the strip the table never covers.
  const cx = 192;
  const cy = 42;
  canvas.disc(cx, cy, 26, P.rugDark);
  canvas.disc(cx, cy, 24, P.rugGold);
  canvas.disc(cx, cy, 21, P.rugMid);
  canvas.disc(cx, cy, 17, P.rugDark);
  canvas.disc(cx, cy, 15, P.rugGoldLight);
  canvas.disc(cx, cy, 11, P.rugMid);

  // Crest: a lighthouse tower between two anchor flukes.
  for (let r = 0; r < 10; r += 1) {
    const tw = Math.round(4 - r * 0.25);
    canvas.line(cx - tw, cy - 8 + r, cx + tw, cy - 8 + r, r % 3 === 0 ? P.rugCream : P.rugGold);
  }
  canvas.rect(cx - 3, cy - 11, 7, 3, P.rugCream);
  canvas.set(cx, cy - 10, P.rugGoldLight);
  canvas.line(cx - 7, cy - 12, cx - 11, cy - 14, P.rugGold);
  canvas.line(cx + 7, cy - 12, cx + 11, cy - 14, P.rugGold);
  canvas.line(cx - 6, cy + 4, cx - 10, cy + 7, P.rugGold);
  canvas.line(cx + 6, cy + 4, cx + 10, cy + 7, P.rugGold);

  // Foot-traffic wear along the walkway, kept faint.
  for (let x = 40; x < 344; x += 7) {
    canvas.line(x, 66 + Math.floor(random() * 4), x + 4, 66, P.rugLight, 70);
    canvas.line(x + 3, 112, x + 7, 112 + Math.floor(random() * 4), P.rugLight, 60);
  }

  return canvas;
}

// Brass wall sconce with hurricane glass lantern (24x44).
function drawSconce() {
  const canvas = new Canvas(24, 44);
  const random = createRandom(0x711a08);

  // Sooted halo the lamp has baked into the plaster over the years.
  for (let y = 0; y < 16; y += 1) {
    for (let x = 4; x < 20; x += 1) {
      const d = Math.hypot((x - 12) * 0.9, (y - 4) * 1.4);
      if (d < 11) {
        canvas.set(x, y, P.shadow, Math.round(48 - d * 4));
      }
    }
  }

  // Wall mounting bracket plate
  canvas.rect(8, 18, 8, 16, P.brassDeep);
  canvas.rect(9, 19, 6, 14, P.brass);
  canvas.rect(9, 19, 6, 1, P.brassPale);
  canvas.set(11, 21, P.brassLight);
  canvas.set(13, 21, P.brassLight);
  canvas.set(11, 31, P.brassDeep);
  canvas.set(13, 31, P.brassDeep);

  // Curved brass arm extending forward and down to the lamp.
  canvas.line(12, 26, 12, 36, P.brass);
  canvas.line(13, 26, 13, 36, P.brassLight);
  canvas.line(12, 36, 17, 36, P.brass);
  canvas.line(12, 37, 17, 37, P.brassDeep);

  // Lamp base / drip tray
  canvas.rect(12, 33, 10, 3, P.brassLight);
  canvas.rect(12, 35, 10, 1, P.brassDeep);
  canvas.rect(13, 32, 8, 1, P.brassPale);

  // Glass hurricane chimney
  canvas.rect(13, 14, 8, 19, P.windowGlass, 110);
  canvas.rect(13, 14, 1, 19, P.plasterPale, 150);
  canvas.rect(20, 14, 1, 19, P.plasterDeep, 150);
  canvas.outline(13, 14, 8, 19, P.brassDeep, 110);

  // Flame inside lantern, with a warm bloom on the glass.
  canvas.disc(17, 25, 5, P.candle, 55);
  canvas.disc(17, 24, 3, P.candle);
  canvas.disc(17, 23, 2, P.candleHot);
  canvas.set(17, 22, P.flameCore);
  canvas.set(16, 25, P.candleHot, 160);

  // Brass perforated top cap and chimney vent.
  canvas.rect(14, 11, 6, 3, P.brass);
  canvas.rect(14, 11, 6, 1, P.brassPale);
  canvas.rect(15, 9, 4, 2, P.brassLight);
  canvas.set(15, 10, P.brassDeep);
  canvas.set(18, 10, P.brassDeep);

  // Wax drip frozen on the tray edge.
  canvas.set(15, 36, P.parchmentPale, 170);
  canvas.set(19, 36, P.parchmentPale, 140);

  return canvas;
}

// Tall arched leaded-glass town hall window (44x56), drawn at 1:1 so the
// leadwork stays crisp. Sits on the dado rail with its sill overlapping the
// top of the panelling.
function drawWindow() {
  const canvas = new Canvas(44, 56);
  const random = createRandom(0x711a07);

  const OPEN_LEFT = 9;
  const OPEN_RIGHT = 34;
  const ARCH_Y = 22;
  const ARCH_R = 13;
  const ARCH_X = 21.5;
  const OPEN_BOTTOM = 45;

  const inOpening = (x, y) => {
    if (x < OPEN_LEFT || x > OPEN_RIGHT || y > OPEN_BOTTOM) {
      return false;
    }
    if (y >= ARCH_Y) {
      return true;
    }
    const dx = x - ARCH_X;
    return dx * dx + (y - ARCH_Y) * (y - ARCH_Y) <= ARCH_R * ARCH_R;
  };

  // --- Glass: a dusk sky seen through the opening -------------------------
  for (let y = 4; y <= OPEN_BOTTOM; y += 1) {
    for (let x = OPEN_LEFT - 1; x <= OPEN_RIGHT + 1; x += 1) {
      if (!inOpening(x, y)) {
        continue;
      }
      const t = (y - 9) / 36;
      const c = [
        Math.round(P.windowSkyWarm[0] + (P.windowGlass[0] - P.windowSkyWarm[0]) * t),
        Math.round(P.windowSkyWarm[1] + (P.windowGlass[1] - P.windowSkyWarm[1]) * t),
        Math.round(P.windowSkyWarm[2] + (P.windowGlass[2] - P.windowSkyWarm[2]) * t)
      ];
      canvas.set(x, y, c);
    }
  }

  // Low sun burning through the upper panes.
  for (let y = 6; y <= 24; y += 1) {
    for (let x = 12; x <= 31; x += 1) {
      if (!inOpening(x, y)) {
        continue;
      }
      const d = Math.hypot(x - 21, y - 14);
      if (d < 10) {
        canvas.set(x, y, P.candle, Math.round(120 - d * 11));
      }
    }
  }

  // Soft cloud banks.
  for (let cloud = 0; cloud < 3; cloud += 1) {
    const cy = 24 + cloud * 6;
    const cx = 10 + Math.floor(random() * 18);
    const width = 10 + Math.floor(random() * 8);
    for (let x = cx; x < cx + width; x += 1) {
      const y = cy + (Math.floor(Math.sin((x - cx) * 0.7) * 1.5) | 0);
      if (inOpening(x, y)) {
        canvas.set(x, y, P.parchmentPale, 58);
        canvas.set(x, y + 1, P.parchmentPale, 30);
      }
    }
  }

  // --- Leadwork: diamond cames, each with a lit leading edge --------------
  for (let k = -40; k <= 90; k += 8) {
    for (let x = OPEN_LEFT; x <= OPEN_RIGHT; x += 1) {
      const y = x + k;
      if (inOpening(x, y)) {
        canvas.set(x, y, P.ironDeep, 205);
        canvas.set(x + 1, y + 1, P.ironLight, 55);
      }
      const y2 = -x + k;
      if (inOpening(x, y2)) {
        canvas.set(x, y2, P.ironDeep, 205);
        canvas.set(x + 1, y2 + 1, P.ironLight, 55);
      }
    }
  }

  // --- Oak frame around the opening, bevelled toward the light ------------
  for (let y = 0; y < 56; y += 1) {
    for (let x = 0; x < 44; x += 1) {
      if (inOpening(x, y)) {
        continue;
      }
      let dist = 0;
      for (let r = 1; r <= 3 && dist === 0; r += 1) {
        for (let oy = -r; oy <= r && dist === 0; oy += 1) {
          for (let ox = -r; ox <= r; ox += 1) {
            if (Math.max(Math.abs(ox), Math.abs(oy)) !== r) {
              continue;
            }
            if (inOpening(x + ox, y + oy)) {
              dist = r;
              break;
            }
          }
        }
      }
      if (dist === 0) {
        continue;
      }
      if (dist === 1) {
        canvas.set(x, y, P.woodHighlight);
      } else if (dist === 2) {
        canvas.set(x, y, P.woodLight);
      } else {
        canvas.set(x, y, P.woodMid);
      }
    }
  }

  // Central mullion and transom, dividing the light into four lights.
  for (let y = 9; y <= OPEN_BOTTOM; y += 1) {
    if (inOpening(21, y) || inOpening(22, y)) {
      canvas.set(21, y, P.woodDark);
      canvas.set(22, y, P.woodDeep);
    }
  }
  for (let x = OPEN_LEFT; x <= OPEN_RIGHT; x += 1) {
    if (inOpening(x, 31) || inOpening(x, 32)) {
      canvas.set(x, 31, P.woodDark);
      canvas.set(x, 32, P.woodDeep);
    }
  }

  // A soft contact shadow where the frame meets the plaster, so the window
  // reads as set into the wall rather than pasted on top of it.
  for (let y = 0; y < 12; y += 1) {
    for (let x = 2; x < 42; x += 1) {
      if (inOpening(x, y)) {
        continue;
      }
      if (Math.hypot(x - ARCH_X, y - ARCH_Y) < ARCH_R + 7) {
        canvas.set(x, y, P.plasterDeep, 60);
      }
    }
  }

  // --- Projecting timber sill ---------------------------------------------
  canvas.rect(4, 46, 36, 6, P.woodMid);
  canvas.rect(4, 46, 36, 1, P.woodHighlight);
  canvas.rect(3, 46, 1, 6, P.woodLight);
  canvas.rect(39, 46, 1, 6, P.woodDeep);
  canvas.rect(4, 51, 36, 1, P.woodDeep);
  canvas.rect(2, 52, 40, 3, P.shadow, 150);

  return canvas;
}

// Loose scattered papers & folios (48x32).
function drawScatteredPapers() {
  const canvas = new Canvas(48, 32);

  // First paper (angled)
  canvas.rect(4, 6, 22, 16, P.parchmentMid);
  canvas.outline(4, 6, 22, 16, P.parchmentDeep);
  canvas.line(8, 10, 22, 10, P.inkSepia, 160);
  canvas.line(8, 14, 20, 14, P.inkSepia, 160);

  // Second paper overlapping
  canvas.rect(18, 12, 24, 16, P.parchmentLight);
  canvas.outline(18, 12, 24, 16, P.parchmentDeep);
  canvas.line(22, 16, 38, 16, P.inkSepia, 180);
  canvas.line(22, 20, 36, 20, P.inkSepia, 180);
  canvas.line(22, 24, 32, 24, P.inkSepia, 160);

  // Small wax seal stamp on bottom corner
  canvas.disc(36, 22, 3, P.waxSeal);

  return canvas;
}

// Heraldic town banner (56x96) hung from an oak rod, with a lighthouse crest
// worked in gold thread on a burgundy field and a swallowtail hem.
function drawBanner() {
  const canvas = new Canvas(56, 96);
  const random = createRandom(0x711a09);

  const CLOTH_LEFT = 8;
  const CLOTH_RIGHT = 47;
  const CLOTH_TOP = 6;
  const HEM_MID = 74;
  const HEM_POINT = 92;
  const hemAt = (x) => HEM_MID + (Math.abs(x - 27.5) / 19.5) * (HEM_POINT - HEM_MID);

  // Hanging rod, finials and wall brackets.
  canvas.rect(2, 2, 52, 3, P.woodDark);
  canvas.rect(2, 2, 52, 1, P.woodLight);
  canvas.rect(0, 1, 4, 5, P.brass);
  canvas.rect(52, 1, 4, 5, P.brass);
  canvas.set(1, 1, P.brassPale);
  canvas.set(54, 1, P.brassPale);
  canvas.rect(4, 0, 4, 3, P.brassDeep);
  canvas.rect(48, 0, 4, 3, P.brassDeep);

  // Burgundy field, cut to the swallowtail hem.
  for (let y = CLOTH_TOP; y <= HEM_POINT; y += 1) {
    for (let x = CLOTH_LEFT; x <= CLOTH_RIGHT; x += 1) {
      if (y > hemAt(x)) {
        continue;
      }
      canvas.set(x, y, P.rugMid);
    }
  }

  // Woven texture in the cloth.
  for (let y = CLOTH_TOP; y <= HEM_POINT; y += 2) {
    for (let x = CLOTH_LEFT; x <= CLOTH_RIGHT; x += 1) {
      if (y > hemAt(x)) {
        continue;
      }
      canvas.set(x, y, y % 4 === 0 ? P.rugDark : P.rugLight, 44);
    }
  }
  for (let spot = 0; spot < 18; spot += 1) {
    const x = CLOTH_LEFT + Math.floor(random() * (CLOTH_RIGHT - CLOTH_LEFT));
    const y = CLOTH_TOP + Math.floor(random() * 60);
    if (y <= hemAt(x)) {
      canvas.set(x, y, P.rugDark, 70);
    }
  }

  // Double gold border following the hem, plus a gold fringe.
  for (let x = CLOTH_LEFT; x <= CLOTH_RIGHT; x += 1) {
    const hem = Math.floor(hemAt(x));
    if (hem > HEM_POINT) {
      continue;
    }
    canvas.set(x, hem, P.rugGold);
    canvas.set(x, hem - 1, P.rugGold, 170);
    canvas.set(x, hem + 1, P.rugGold, 120);
    if (x % 2 === 0 && hem < HEM_POINT) {
      canvas.set(x, hem + 2, P.rugCream, 150);
    }
  }
  for (let y = CLOTH_TOP; y <= HEM_POINT; y += 1) {
    for (let x = CLOTH_LEFT; x <= CLOTH_RIGHT; x += 1) {
      const hem = Math.floor(hemAt(x));
      const inset = 4;
      if (y > hem) {
        continue;
      }
      if (
        (x === CLOTH_LEFT + inset || x === CLOTH_RIGHT - inset) ||
        (y === CLOTH_TOP + inset && x >= CLOTH_LEFT + inset && x <= CLOTH_RIGHT - inset) ||
        (y === hem - inset && x >= CLOTH_LEFT + inset && x <= CLOTH_RIGHT - inset)
      ) {
        canvas.set(x, y, P.rugGold);
      }
      if (
        (x === CLOTH_LEFT + inset + 1 || x === CLOTH_RIGHT - inset - 1) ||
        (y === CLOTH_TOP + inset + 1 && x > CLOTH_LEFT + inset && x < CLOTH_RIGHT - inset) ||
        (y === hem - inset - 1 && x > CLOTH_LEFT + inset && x < CLOTH_RIGHT - inset)
      ) {
        canvas.set(x, y, P.rugGoldLight, 150);
      }
    }
  }

  // Gold fringing loops along the rod.
  [12, 27, 43].forEach((rx) => {
    canvas.outline(rx - 2, 3, 5, 5, P.brass);
    canvas.set(rx, 3, P.brassPale);
  });

  // --- Lighthouse crest medallion -----------------------------------------
  const cx = 28;
  const cy = 40;
  canvas.disc(cx, cy, 15, P.rugDark);
  canvas.disc(cx, cy, 14, P.rugGold);
  canvas.disc(cx, cy, 12, P.rugMid);
  canvas.disc(cx, cy, 10, P.rugDark);
  canvas.disc(cx, cy, 9, P.rugMid);

  // Beams of light sweeping from the lantern room.
  canvas.line(cx - 4, cy - 8, cx - 12, cy - 12, P.rugCream, 150);
  canvas.line(cx - 4, cy - 7, cx - 12, cy - 9, P.rugCream, 110);
  canvas.line(cx + 4, cy - 8, cx + 12, cy - 12, P.rugCream, 150);
  canvas.line(cx + 4, cy - 7, cx + 12, cy - 9, P.rugCream, 110);

  // Lantern room and gallery.
  canvas.rect(cx - 3, cy - 11, 7, 2, P.rugGold);
  canvas.rect(cx - 2, cy - 9, 5, 4, P.rugCream);
  canvas.set(cx, cy - 8, P.rugGoldLight);
  canvas.rect(cx - 4, cy - 5, 9, 2, P.rugGold);
  canvas.rect(cx - 3, cy - 3, 7, 1, P.rugGoldLight);

  // Tapered tower standing on the rock.
  for (let r = 0; r < 9; r += 1) {
    const half = Math.max(1, 3 - Math.floor(r / 4));
    canvas.line(cx - half, cy - 2 + r, cx + half, cy - 2 + r, r % 3 === 1 ? P.rugGold : P.rugCream);
  }
  canvas.rect(cx - 3, cy + 2, 7, 1, P.rugDark);
  canvas.rect(cx - 4, cy + 7, 9, 2, P.rugGold);

  // --- Engraved foundation date -------------------------------------------
  const digits = {
    1: ["..#.", ".##.", "..#.", "..#.", "..#."],
    7: ["####", "...#", "..#.", ".#..", ".#.."],
    8: [".##.", "#..#", ".##.", "#..#", ".##."],
    4: ["..#.", ".##.", "#.#.", "####", "..#."]
  };
  "1784".split("").forEach((ch, i) => {
    const rows = digits[ch];
    rows.forEach((row, gy) => {
      row.split("").forEach((ch2, gx) => {
        if (ch2 === "#") {
          canvas.set(17 + i * 6 + gx, 60 + gy, P.rugCream, 210);
        }
      });
    });
  });

  return canvas;
}

// Open doorway in the south wall (100x40), seen from inside the hall: two
// oak leaves swung back against the jambs, a dark passage beyond, and a worn
// stone threshold.
function drawDoorway() {
  const canvas = new Canvas(100, 40);

  // The passage beyond: near black, lifting slightly toward the threshold.
  for (let y = 0; y < 34; y += 1) {
    const t = y / 34;
    const c = [
      Math.round(8 + t * 22),
      Math.round(11 + t * 18),
      Math.round(12 + t * 14)
    ];
    canvas.rect(12, y, 76, 1, c);
  }
  // A sliver of daylight caught on the far side of the passage.
  canvas.rect(12, 0, 76, 2, P.windowSky, 90);

  // Heavy oak jambs and lintel framing the opening.
  canvas.rect(0, 0, 12, 34, P.woodDark);
  canvas.rect(88, 0, 12, 34, P.woodDark);
  canvas.rect(0, 0, 12, 1, P.woodLight);
  canvas.rect(88, 0, 12, 1, P.woodLight);
  canvas.rect(10, 0, 2, 34, P.woodLight);
  canvas.rect(88, 0, 2, 34, P.woodDeep);
  canvas.rect(0, 0, 100, 4, P.woodDeep);
  canvas.rect(0, 0, 100, 1, P.woodHighlight);
  canvas.rect(0, 3, 100, 1, P.shadow);

  // The two leaves, folded back flat against the jambs.
  [[12, 1], [74, -1]].forEach(([lx, dir]) => {
    canvas.rect(lx, 5, 14, 29, P.woodDark);
    canvas.rect(lx + (dir > 0 ? 0 : 12), 5, 2, 29, P.woodLight);
    canvas.rect(lx + 2, 8, 10, 10, P.woodMid);
    canvas.outline(lx + 2, 8, 10, 10, P.woodDeep);
    canvas.rect(lx + 2, 21, 10, 10, P.woodMid);
    canvas.outline(lx + 2, 21, 10, 10, P.woodDeep);
    canvas.line(lx + 3, 9, lx + 10, 9, P.woodLight, 140);
    canvas.line(lx + 3, 22, lx + 10, 22, P.woodLight, 140);
    // Brass lever handle on the inner stile.
    const hx = dir > 0 ? lx + 11 : lx + 2;
    canvas.rect(hx, 18, 2, 3, P.brass);
    canvas.set(hx, 18, P.brassPale);
  });

  // Worn stone threshold with a step edge and scuff marks.
  canvas.rect(8, 34, 84, 5, P.plasterDark);
  canvas.rect(8, 34, 84, 1, P.plasterLight);
  canvas.rect(6, 34, 2, 5, P.plasterMid);
  canvas.rect(92, 34, 2, 5, P.plasterDeep);
  canvas.rect(8, 38, 84, 1, P.shadow);
  for (let x = 14; x < 88; x += 5) {
    canvas.set(x, 36, P.plasterPale, 60);
    canvas.set(x + 2, 37, P.plasterDeep, 70);
  }

  return canvas;
}
// ---------------------------------------------------------------------------
// Write the set
// ---------------------------------------------------------------------------

const assets = [
  ["tiles/tile-townhall-floor.png", drawFloorTile()],
  ["tiles/tile-townhall-wall.png", drawWallTile()],
  ["tiles/tile-townhall-plank.png", drawPlankTile()],
  ["props/th-beam.png", drawBeam()],
  ["props/th-reception-desk.png", drawReceptionDesk()],
  ["props/th-council-table.png", drawCouncilTable()],
  ["props/th-worktable.png", drawWorktable()],
  ["props/th-shelf.png", drawShelf()],
  ["props/th-cabinet.png", drawCabinet()],
  ["props/th-cabinet-open.png", drawCabinetOpen()],
  ["props/th-crate.png", drawCrate()],
  ["props/th-map.png", drawMap()],
  ["props/th-mayor-note.png", drawMayorNote()],
  ["props/th-lighthouse-record.png", drawLighthouseRecord()],
  ["props/th-rug.png", drawRug()],
  ["props/th-sconce.png", drawSconce()],
  ["props/th-window.png", drawWindow()],
  ["props/th-scattered-papers.png", drawScatteredPapers()],
  ["props/th-banner.png", drawBanner()],
  ["props/th-doorway.png", drawDoorway()]
];

for (const [relative, canvas] of assets) {
  const target = resolve(OUT_ROOT, relative);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, encodePng(canvas));
  console.log(`wrote ${relative} (${canvas.width}x${canvas.height})`);
}

console.log(`\n${assets.length} Town Hall assets written to ${OUT_ROOT}`);

