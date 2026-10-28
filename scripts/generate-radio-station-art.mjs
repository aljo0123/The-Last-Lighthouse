// Generates the original pixel-art set for the island's radio station.
//
// The exterior set lives beside the abandoned-house art in
// public/assets/art/{tiles,props}. Every pixel is drawn from scratch here so
// the set stays original, reproducible and inside the existing art pipeline.
//
// Usage: node scripts/generate-radio-station-art.mjs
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
// Shared palette
// ---------------------------------------------------------------------------

const P = {
  shadow: [11, 15, 14],
  metalDeep: [26, 33, 33],
  metalDark: [44, 54, 52],
  metalMid: [67, 79, 74],
  metalLight: [94, 108, 100],
  metalPale: [124, 139, 125],
  stoneDeep: [52, 52, 43],
  stoneDark: [73, 71, 57],
  stoneMid: [96, 92, 73],
  stoneLight: [121, 115, 91],
  stonePale: [145, 137, 109],
  plasterDeep: [63, 59, 48],
  plasterDark: [86, 80, 64],
  plasterMid: [108, 101, 81],
  plasterLight: [132, 123, 99],
  woodDeep: [36, 27, 20],
  woodDark: [62, 46, 33],
  woodMid: [87, 66, 46],
  woodLight: [113, 88, 61],
  woodPale: [139, 109, 76],
  glassDeep: [13, 23, 25],
  glass: [31, 59, 61],
  glassLight: [70, 111, 105],
  glassPale: [118, 162, 145],
  lamp: [235, 194, 116],
  lampHot: [255, 231, 176],
  screen: [94, 158, 107],
  screenHot: [178, 220, 145],
  amber: [186, 135, 55],
  amberHot: [235, 193, 106],
  brass: [158, 122, 57],
  brassLight: [205, 168, 91],
  paper: [190, 181, 150],
  paperPale: [216, 208, 182],
  paperDark: [151, 140, 109],
  ink: [58, 55, 44],
  rust: [119, 69, 41],
  rustLight: [157, 96, 55],
  cable: [25, 23, 21],
  cableLight: [51, 47, 39],
  moss: [76, 104, 57],
  mossLight: [103, 131, 75],
  caution: [189, 162, 77]
};

// Minimal 3x5 font for the building sign and small equipment labels.
const FONT = {
  A: ["010", "101", "111", "101", "101"],
  D: ["110", "101", "101", "101", "110"],
  I: ["111", "010", "010", "010", "111"],
  N: ["101", "111", "111", "101", "101"],
  O: ["010", "101", "101", "101", "010"],
  R: ["110", "101", "110", "101", "101"],
  S: ["011", "100", "010", "001", "110"],
  T: ["111", "010", "010", "010", "010"],
  " ": ["000", "000", "000", "000", "000"]
};

function drawText(canvas, x, y, text, scale, color, alpha = 255) {
  let cursor = x;
  for (const raw of text.toUpperCase()) {
    const glyph = FONT[raw] ?? FONT[" "];
    glyph.forEach((row, rowIndex) => {
      row.split("").forEach((bit, columnIndex) => {
        if (bit === "1") {
          canvas.rect(
            cursor + columnIndex * scale,
            y + rowIndex * scale,
            scale,
            scale,
            color,
            alpha
          );
        }
      });
    });
    cursor += 4 * scale;
  }
  return cursor;
}

// ---------------------------------------------------------------------------
// Tiles
// ---------------------------------------------------------------------------

function drawFloorTile() {
  const canvas = new Canvas(64, 64);
  const random = createRandom(0x0f1007);
  const tones = [[43, 55, 52], [47, 59, 55], [39, 50, 48], [50, 62, 57]];

  canvas.rect(0, 0, 64, 64, P.metalDeep);

  for (let row = 0; row < 2; row += 1) {
    for (let column = 0; column < 2; column += 1) {
      const x = column * 32;
      const y = row * 32;
      const tone = tones[row * 2 + column];
      canvas.rect(x + 1, y + 1, 30, 30, tone);
      canvas.rect(x + 1, y + 1, 30, 1, P.metalLight, 150);
      canvas.rect(x + 1, y + 30, 30, 1, P.shadow, 190);
      canvas.rect(x + 30, y + 1, 1, 30, P.shadow, 130);

      // Recessed corner bolts.
      [[x + 4, y + 4], [x + 26, y + 4], [x + 4, y + 26], [x + 26, y + 26]]
        .forEach(([bx, by]) => {
          canvas.rect(bx, by, 2, 2, P.metalDeep);
          canvas.set(bx, by, P.metalLight);
        });

      // Sparse scuffs and grime so the repeat is not obvious.
      for (let mark = 0; mark < 5; mark += 1) {
        const mx = x + 5 + Math.floor(random() * 20);
        const my = y + 6 + Math.floor(random() * 18);
        canvas.rect(mx, my, 3 + Math.floor(random() * 4), 1, P.metalDeep, 90);
      }
    }
  }

  // A faded cable trench runs through one edge of the tile.
  canvas.rect(0, 36, 64, 2, P.metalDeep, 220);
  canvas.rect(0, 35, 64, 1, P.metalLight, 80);
  for (let x = 4; x < 64; x += 16) {
    canvas.rect(x, 34, 8, 6, P.metalDark);
    canvas.rect(x, 34, 8, 1, P.metalLight, 130);
  }

  return canvas;
}

function drawWallTile() {
  const canvas = new Canvas(64, 64);
  const random = createRandom(0x0a1105);

  canvas.rect(0, 0, 64, 64, P.metalDeep);

  // Two riveted acoustic panels per tile.
  for (let column = 0; column < 2; column += 1) {
    const x = column * 32;
    canvas.rect(x + 1, 1, 30, 46, column === 0 ? P.metalDark : [49, 61, 57]);
    canvas.rect(x + 1, 1, 30, 1, P.metalLight, 160);
    canvas.rect(x + 1, 45, 30, 2, P.shadow, 210);
    for (let groove = 5; groove < 43; groove += 7) {
      canvas.rect(x + 5, groove, 22, 1, P.metalDeep, 120);
      canvas.rect(x + 5, groove + 1, 22, 1, P.metalLight, 45);
    }
    canvas.set(x + 4, 5, P.metalPale);
    canvas.set(x + 27, 5, P.metalPale);
    canvas.set(x + 4, 40, P.metalMid);
    canvas.set(x + 27, 40, P.metalMid);
  }

  // Baseboard with chipped paint and a cable conduit.
  canvas.rect(1, 48, 62, 15, P.stoneDeep);
  canvas.rect(1, 48, 62, 2, P.stoneLight, 120);
  canvas.rect(2, 60, 60, 3, P.metalDeep);
  canvas.rect(3, 52, 14, 3, P.caution, 120);
  canvas.rect(21, 52, 2, 9, P.metalDark);
  canvas.rect(21, 52, 1, 9, P.metalLight, 90);

  for (let mark = 0; mark < 8; mark += 1) {
    const x = 4 + Math.floor(random() * 55);
    const y = 49 + Math.floor(random() * 8);
    canvas.set(x, y, P.metalDeep, 90);
  }

  return canvas;
}

// ---------------------------------------------------------------------------
// Radio station building
// ---------------------------------------------------------------------------

function drawWindow(canvas, x, y, width, height, variant) {
  canvas.rect(x, y, width, height, P.metalDeep);
  canvas.rect(x + 4, y + 4, width - 8, height - 8, P.glassDeep);
  canvas.dither(x + 5, y + 5, width - 10, height - 10, P.glassDeep, P.glass, 0.58);

  if (variant === "desk") {
    // A communications desk and shortwave set visible through the glass.
    canvas.rect(x + 12, y + height - 24, width - 24, 4, P.woodDark);
    canvas.rect(x + 16, y + height - 34, 32, 11, P.metalDeep);
    canvas.rect(x + 18, y + height - 32, 28, 7, P.metalDark);
    canvas.disc(x + 25, y + height - 28, 4, P.brass);
    canvas.disc(x + 25, y + height - 28, 2, P.glassDeep);
    canvas.rect(x + 35, y + height - 31, 8, 5, P.screen, 180);
    canvas.rect(x + 58, y + height - 33, 6, 10, P.woodDark);
    canvas.rect(x + 61, y + height - 35, 3, 3, P.amber);
    canvas.rect(x + 8, y + 13, width - 16, 2, P.metalMid, 180);
    canvas.rect(x + 12, y + 20, 18, 3, P.paperDark, 160);
    canvas.rect(x + 12, y + 26, 24, 2, P.paperDark, 120);
    canvas.rect(x + width - 34, y + 19, 22, 18, P.metalDeep, 200);
    canvas.rect(x + width - 32, y + 21, 18, 14, P.metalDark);
    canvas.rect(x + width - 28, y + 24, 10, 2, P.screen, 190);
    canvas.rect(x + width - 28, y + 29, 7, 1, P.amber, 170);
  } else {
    // Equipment racks, meters and a cable reel.
    canvas.rect(x + 8, y + 10, 18, height - 20, P.metalDeep);
    canvas.rect(x + 10, y + 12, 14, height - 24, P.metalDark);
    canvas.rect(x + 12, y + 16, 10, 4, P.screen, 165);
    canvas.rect(x + 12, y + 24, 10, 3, P.amber, 170);
    canvas.rect(x + 12, y + 31, 7, 2, P.screen, 130);
    canvas.disc(x + width - 24, y + height / 2, 9, P.metalDeep);
    canvas.disc(x + width - 24, y + height / 2, 7, P.woodDark);
    canvas.disc(x + width - 24, y + height / 2, 3, P.metalDeep);
    canvas.rect(x + width - 36, y + 13, 6, 2, P.paperDark, 160);
    canvas.rect(x + width - 35, y + 19, 4, 2, P.paperDark, 120);
    canvas.line(x + 8, y + height - 12, x + width - 8, y + 15, P.metalPale, 45);
  }

  // Frame rails and glass reflection.
  canvas.rect(x + width / 2 - 2, y + 4, 4, height - 8, P.metalDeep);
  canvas.rect(x + 4, y + height / 2 - 2, width - 8, 4, P.metalDeep);
  canvas.outline(x, y, width, height, P.metalDark);
  canvas.line(x + 6, y + height - 8, x + width - 10, y + 7, P.glassPale, 45);
}

function drawBuilding() {
  const canvas = new Canvas(420, 280);
  const random = createRandom(0xb10ad1);

  // Ground shadow and concrete footing.
  canvas.ellipse(210, 254, 184, 16, P.shadow, 85);
  canvas.rect(31, 228, 358, 32, P.stoneDeep);
  canvas.rect(37, 222, 346, 14, P.stoneDark);
  canvas.rect(37, 222, 346, 3, P.stoneLight, 150);
  canvas.rect(37, 233, 346, 3, P.shadow, 160);

  // Main plaster wall and corner pilasters.
  canvas.rect(48, 106, 324, 124, P.plasterMid);
  canvas.dither(49, 107, 322, 122, P.plasterMid, P.plasterDark, 0.36);
  canvas.rect(48, 106, 324, 4, P.plasterLight);
  canvas.rect(48, 226, 324, 4, P.plasterDeep);
  canvas.rect(41, 98, 12, 132, P.stoneDark);
  canvas.rect(41, 98, 3, 132, P.stoneLight, 170);
  canvas.rect(367, 98, 12, 132, P.stoneDark);
  canvas.rect(367, 98, 3, 132, P.stoneLight, 120);

  // Overhanging roof slab and equipment clutter.
  canvas.rect(26, 84, 368, 24, P.metalDeep);
  canvas.rect(26, 84, 368, 4, P.metalLight);
  canvas.rect(26, 104, 368, 4, P.shadow, 200);
  canvas.rect(31, 109, 358, 8, P.metalDark);
  canvas.rect(34, 112, 352, 2, P.metalMid, 130);

  // Vent boxes on the roof.
  canvas.rect(76, 64, 62, 22, P.metalDark);
  canvas.rect(76, 64, 62, 3, P.metalLight);
  canvas.rect(80, 69, 54, 12, P.metalDeep);
  for (let slot = 0; slot < 5; slot += 1) {
    canvas.rect(82, 71 + slot * 2, 48, 1, P.metalMid, 150);
  }
  canvas.rect(324, 70, 40, 16, P.metalDark);
  canvas.rect(324, 70, 40, 2, P.metalLight);
  canvas.rect(330, 75, 28, 7, P.metalDeep);

  // Lattice radio mast and dish.
  canvas.rect(204, 4, 6, 82, P.metalDark);
  canvas.rect(204, 4, 2, 82, P.metalLight, 170);
  for (let y = 12; y < 84; y += 14) {
    canvas.rect(198, y, 18, 3, P.metalMid);
    canvas.rect(200, y + 3, 14, 2, P.metalDeep);
  }
  canvas.line(204, 14, 216, 34, P.metalMid, 200);
  canvas.line(210, 14, 198, 34, P.metalMid, 200);
  canvas.line(204, 46, 216, 66, P.metalMid, 180);
  canvas.line(210, 46, 198, 66, P.metalMid, 180);
  canvas.disc(205, 3, 4, P.amber);
  canvas.disc(205, 3, 2, P.amberHot);
  canvas.line(208, 8, 76, 84, P.metalPale, 65);
  canvas.line(208, 8, 344, 84, P.metalPale, 55);
  canvas.line(212, 30, 239, 38, P.metalDark);
  canvas.disc(242, 39, 10, P.metalDark);
  canvas.disc(242, 39, 7, P.metalMid);
  canvas.disc(242, 39, 3, P.metalDeep);
  canvas.line(235, 31, 251, 46, P.metalPale, 120);

  // Sign band, lit sign and small service lamps.
  canvas.rect(52, 109, 316, 22, P.metalDark);
  canvas.rect(52, 109, 316, 2, P.metalMid, 160);
  canvas.rect(176, 112, 78, 16, P.metalDeep);
  drawText(canvas, 184, 116, "RADIO", 2, P.amberHot, 230);
  canvas.rect(62, 115, 8, 4, P.screen, 150);
  canvas.rect(350, 115, 8, 4, P.amber, 160);

  // Two lit radio rooms and the central entrance.
  drawWindow(canvas, 62, 143, 118, 76, "desk");
  drawWindow(canvas, 284, 143, 72, 76, "rack");

  canvas.rect(178, 138, 66, 8, P.metalDark);
  canvas.rect(178, 138, 66, 2, P.metalLight, 140);
  canvas.rect(184, 146, 54, 88, P.metalDeep);
  canvas.rect(188, 150, 46, 80, P.woodDark);
  canvas.rect(192, 154, 38, 24, P.glassDeep);
  canvas.rect(194, 156, 34, 20, P.glass);
  canvas.dither(195, 157, 32, 18, P.glass, P.lamp, 0.25);
  canvas.rect(193, 180, 36, 2, P.metalDark);
  canvas.rect(196, 182, 30, 44, P.woodMid);
  canvas.rect(196, 182, 30, 2, P.woodLight);
  for (let slat = 0; slat < 4; slat += 1) {
    canvas.rect(198, 186 + slat * 10, 26, 1, P.woodDeep, 180);
  }
  canvas.rect(234, 202, 3, 7, P.brass);
  canvas.rect(234, 202, 1, 7, P.brassLight);
  canvas.rect(192, 234, 38, 3, P.metalDark);
  canvas.rect(184, 234, 54, 4, P.stoneDark);
  canvas.rect(180, 238, 62, 5, P.stoneMid);
  canvas.rect(176, 243, 70, 4, P.stoneDark);

  // Wall notice, junction box and rain-stained conduit.
  canvas.rect(256, 166, 20, 26, P.metalDark);
  canvas.rect(256, 166, 20, 2, P.metalLight, 130);
  canvas.rect(259, 170, 14, 8, P.screen, 120);
  canvas.rect(259, 181, 14, 2, P.paperDark, 130);
  canvas.rect(276, 176, 3, 52, P.metalDeep);
  canvas.rect(276, 176, 1, 52, P.metalMid, 140);
  canvas.line(278, 228, 294, 236, P.cable, 220);
  canvas.rect(82, 126, 12, 12, P.paper, 150);
  canvas.rect(84, 128, 8, 1, P.ink, 140);
  canvas.rect(84, 131, 6, 1, P.ink, 120);

  // Grime, moss and small cracks in the plaster.
  for (let streak = 0; streak < 12; streak += 1) {
    const x = 55 + Math.floor(random() * 306);
    const y = 112 + Math.floor(random() * 30);
    canvas.rect(x, y, 2 + Math.floor(random() * 3), 10 + Math.floor(random() * 22), P.plasterDeep, 42);
  }
  for (let tuft = 0; tuft < 22; tuft += 1) {
    const x = 38 + Math.floor(random() * 344);
    const y = 245 + Math.floor(random() * 13);
    canvas.set(x, y, random() > 0.5 ? P.moss : P.mossLight, 180);
  }
  canvas.line(100, 214, 112, 226, P.plasterDeep, 130);
  canvas.line(112, 226, 108, 231, P.plasterDeep, 120);
  canvas.line(330, 198, 328, 218, P.plasterDeep, 100);

  // Exterior cable from the mast down the right corner.
  canvas.line(352, 112, 352, 174, P.cable);
  canvas.line(352, 174, 348, 194, P.cable);
  canvas.rect(350, 174, 5, 2, P.cableLight);
  canvas.line(372, 120, 380, 216, P.cable, 220);
  canvas.line(380, 216, 390, 244, P.cable, 220);

  return canvas;
}

// ---------------------------------------------------------------------------
// Exterior and interior props
// ---------------------------------------------------------------------------

function drawFieldRadio() {
  const canvas = new Canvas(112, 84);
  const random = createRandom(0xf13d01);

  canvas.ellipse(57, 78, 44, 6, P.shadow, 110);

  // Folding metal table.
  canvas.rect(12, 42, 88, 8, P.metalDark);
  canvas.rect(12, 42, 88, 2, P.metalLight, 170);
  canvas.rect(14, 50, 3, 26, P.metalDark);
  canvas.rect(95, 50, 3, 26, P.metalDark);
  canvas.rect(17, 64, 78, 3, P.metalDeep);
  canvas.line(17, 58, 95, 66, P.metalMid, 130);

  // Shortwave set with a big tuning dial and speaker grille.
  canvas.rect(24, 15, 62, 28, P.metalDeep);
  canvas.rect(26, 17, 58, 24, P.metalDark);
  canvas.rect(26, 17, 58, 2, P.metalLight, 140);
  canvas.disc(43, 28, 9, P.brass);
  canvas.disc(43, 28, 7, P.metalDeep);
  canvas.disc(43, 28, 4, P.glass);
  canvas.line(43, 28, 46, 24, P.amberHot);
  canvas.rect(56, 20, 22, 8, P.metalDeep);
  for (let slot = 0; slot < 4; slot += 1) {
    canvas.rect(58, 21 + slot * 2, 18, 1, P.metalMid, 170);
  }
  canvas.rect(56, 31, 22, 7, P.glassDeep);
  canvas.rect(58, 33, 10, 3, P.screen, 180);
  canvas.rect(71, 33, 5, 2, P.amber, 180);
  canvas.set(61, 19, P.screenHot);
  canvas.set(66, 19, P.amberHot);

  // Handset on a coiled cord.
  canvas.rect(84, 20, 10, 18, P.metalDark);
  canvas.rect(86, 22, 6, 4, P.metalDeep);
  canvas.rect(86, 32, 6, 4, P.metalDeep);
  for (let loop = 0; loop < 5; loop += 1) {
    canvas.disc(82 + loop * 4, 46 - (loop % 2) * 3, 2, P.cable, 210);
  }

  // Antenna rod, map and a spare battery.
  canvas.line(90, 42, 106, 4, P.metalMid);
  canvas.line(90, 42, 105, 5, P.metalLight, 140);
  canvas.set(106, 4, P.amberHot);
  canvas.rect(77, 47, 22, 10, P.paper);
  canvas.rect(77, 47, 22, 1, P.paperPale);
  canvas.rect(80, 50, 11, 1, P.ink, 150);
  canvas.rect(80, 53, 15, 1, P.ink, 110);
  canvas.line(83, 55, 86, 52, P.rust, 160);
  canvas.rect(18, 48, 11, 7, P.metalDeep);
  canvas.rect(18, 48, 11, 2, P.caution, 150);

  for (let mark = 0; mark < 8; mark += 1) {
    canvas.set(20 + Math.floor(random() * 72), 43 + Math.floor(random() * 4), P.metalDeep, 70);
  }

  return canvas;
}

function drawRadioDesk() {
  const canvas = new Canvas(192, 112);
  const random = createRandom(0xde5c07);

  canvas.ellipse(96, 104, 82, 7, P.shadow, 100);

  // Desk body.
  canvas.rect(8, 48, 176, 10, P.woodDark);
  canvas.rect(8, 48, 176, 2, P.woodLight);
  canvas.rect(14, 58, 8, 44, P.metalDark);
  canvas.rect(170, 58, 8, 44, P.metalDark);
  canvas.rect(22, 88, 148, 4, P.metalDeep);
  canvas.rect(70, 58, 52, 30, P.metalDeep, 180);

  // Main receiver, dial and meter bank.
  canvas.rect(50, 8, 94, 40, P.metalDeep);
  canvas.rect(53, 11, 88, 34, P.metalDark);
  canvas.rect(53, 11, 88, 2, P.metalLight, 150);
  canvas.rect(58, 16, 38, 22, P.glassDeep);
  canvas.dither(59, 17, 36, 20, P.glassDeep, P.glass, 0.58);
  for (let line = 0; line < 4; line += 1) {
    canvas.rect(61, 19 + line * 4, 22 + (line % 2) * 8, 1, P.screen, 150);
  }
  canvas.disc(112, 27, 8, P.brass);
  canvas.disc(112, 27, 6, P.metalDeep);
  canvas.disc(112, 27, 2, P.amberHot);
  canvas.rect(126, 16, 10, 22, P.metalDeep);
  canvas.rect(128, 18, 6, 3, P.screen, 190);
  canvas.rect(128, 23, 6, 3, P.amber, 180);
  canvas.rect(128, 28, 6, 3, P.screen, 150);
  canvas.rect(128, 33, 4, 2, P.metalMid, 180);

  // Side rack with tape reels and patch leads.
  canvas.rect(12, 20, 30, 28, P.metalDeep);
  canvas.rect(14, 22, 26, 24, P.metalDark);
  canvas.disc(23, 34, 6, P.metalDeep);
  canvas.disc(23, 34, 4, P.woodDark);
  canvas.disc(23, 34, 1, P.metalPale);
  canvas.disc(34, 34, 4, P.metalDeep);
  canvas.disc(34, 34, 2, P.woodDark);
  canvas.rect(16, 26, 8, 2, P.screen, 140);
  canvas.line(40, 28, 50, 36, P.cable, 220);
  canvas.line(40, 31, 50, 39, P.cableLight, 200);

  // Right patch panel and cables.
  canvas.rect(146, 20, 24, 28, P.metalDeep);
  canvas.rect(148, 22, 20, 24, P.metalDark);
  for (let port = 0; port < 5; port += 1) {
    canvas.rect(150, 25 + port * 4, 4, 2, P.metalLight, 170);
  }
  canvas.line(146, 26, 156, 42, P.cable, 210);
  canvas.line(146, 30, 160, 46, P.rust, 180);
  canvas.line(170, 28, 182, 52, P.cable, 210);

  // Handset, papers and a mug on the desk.
  canvas.rect(82, 52, 12, 22, P.metalDark);
  canvas.rect(84, 54, 8, 5, P.metalDeep);
  canvas.rect(84, 66, 8, 5, P.metalDeep);
  for (let loop = 0; loop < 6; loop += 1) {
    canvas.disc(98 + loop * 4, 62 + (loop % 2) * 2, 2, P.cable, 200);
  }
  canvas.rect(142, 50, 32, 12, P.paper);
  canvas.rect(142, 50, 32, 1, P.paperPale);
  canvas.rect(146, 54, 15, 1, P.ink, 170);
  canvas.rect(146, 57, 22, 1, P.ink, 120);
  canvas.rect(178, 46, 9, 10, P.metalDark);
  canvas.rect(179, 47, 7, 2, P.metalMid);
  canvas.rect(27, 46, 12, 8, P.metalDark);
  canvas.rect(28, 47, 10, 1, P.paperDark, 160);

  for (let mark = 0; mark < 10; mark += 1) {
    canvas.set(24 + Math.floor(random() * 144), 50 + Math.floor(random() * 8), P.woodDeep, 80);
  }

  return canvas;
}

function drawRelayRack() {
  const canvas = new Canvas(64, 128);
  const random = createRandom(0xbe11a7);

  canvas.ellipse(32, 122, 26, 4, P.shadow, 100);
  canvas.rect(8, 8, 48, 112, P.metalDeep);
  canvas.rect(11, 11, 42, 106, P.metalDark);
  canvas.rect(11, 11, 42, 2, P.metalLight, 140);
  canvas.rect(11, 115, 42, 3, P.shadow);
  canvas.rect(10, 118, 44, 4, P.metalDeep);

  // Shelves of relay hardware.
  [22, 48, 74, 100].forEach((y, index) => {
    canvas.rect(14, y, 36, 3, P.metalMid);
    canvas.rect(14, y, 36, 1, P.metalPale, 120);
    if (index === 0) {
      canvas.disc(23, y - 6, 5, P.metalDeep);
      canvas.disc(23, y - 6, 3, P.brass);
      canvas.disc(23, y - 6, 1, P.amberHot);
      canvas.rect(34, y - 9, 12, 7, P.metalDeep);
      canvas.rect(36, y - 7, 8, 3, P.screen, 170);
    } else if (index === 1) {
      for (let port = 0; port < 4; port += 1) {
        canvas.rect(16 + port * 8, y - 7, 5, 5, P.metalDeep);
        canvas.set(17 + port * 8, y - 6, P.metalPale);
      }
      canvas.line(14, y + 2, 30, y + 8, P.cable, 200);
      canvas.line(30, y + 8, 44, y + 2, P.rust, 180);
    } else if (index === 2) {
      canvas.rect(16, y - 10, 14, 8, P.metalDeep);
      canvas.rect(18, y - 8, 10, 3, P.amber, 170);
      canvas.rect(34, y - 8, 10, 6, P.paper, 130);
      canvas.rect(36, y - 6, 6, 1, P.ink, 110);
    } else {
      canvas.rect(16, y - 8, 9, 6, P.screen, 120);
      canvas.rect(29, y - 9, 6, 7, P.metalDeep);
      canvas.rect(37, y - 7, 7, 5, P.amber, 140);
    }
  });

  // Signal cables down the side and a status lamp.
  canvas.line(55, 24, 59, 108, P.cable, 220);
  canvas.line(6, 34, 12, 112, P.cableLight, 190);
  canvas.rect(45, 12, 4, 3, P.screen, 190);
  canvas.set(52, 13, P.amber, 180);

  for (let mark = 0; mark < 8; mark += 1) {
    canvas.set(14 + Math.floor(random() * 36), 14 + Math.floor(random() * 100), P.metalDeep, 75);
  }

  return canvas;
}

function drawStorageShelf() {
  const canvas = new Canvas(96, 128);
  const random = createRandom(0x5a0e11);

  canvas.ellipse(48, 123, 38, 4, P.shadow, 90);
  canvas.rect(4, 4, 9, 120, P.metalDark);
  canvas.rect(83, 4, 9, 120, P.metalDark);
  canvas.rect(4, 4, 2, 120, P.metalLight, 130);
  canvas.rect(83, 4, 2, 120, P.metalDeep);

  [14, 44, 80].forEach((y, index) => {
    canvas.rect(10, y, 76, 5, P.metalMid);
    canvas.rect(10, y, 76, 1, P.metalPale, 140);
    canvas.rect(10, y + 5, 76, 1, P.shadow, 170);
    if (index === 0) {
      canvas.rect(14, y - 12, 17, 12, P.metalDeep);
      canvas.rect(16, y - 10, 13, 7, P.metalDark);
      canvas.rect(36, y - 10, 10, 10, P.woodDark);
      canvas.disc(41, y - 5, 3, P.brass);
      canvas.rect(52, y - 14, 14, 14, P.metalDeep);
      canvas.rect(54, y - 12, 10, 10, P.metalMid);
      canvas.rect(73, y - 8, 9, 8, P.paperDark);
    } else if (index === 1) {
      for (let bin = 0; bin < 4; bin += 1) {
        const x = 14 + bin * 18;
        canvas.rect(x, y - 12, 15, 12, bin % 2 ? P.metalDark : P.metalDeep);
        canvas.rect(x + 2, y - 10, 11, 3, P.metalMid, 160);
        canvas.set(x + 4, y - 5, P.caution, 160);
      }
    } else {
      canvas.rect(12, y - 16, 28, 16, P.woodDark);
      canvas.rect(14, y - 14, 24, 3, P.paper, 160);
      canvas.rect(14, y - 9, 20, 2, P.paperDark, 140);
      canvas.rect(48, y - 12, 22, 12, P.metalDeep);
      canvas.rect(50, y - 10, 18, 3, P.screen, 140);
      canvas.rect(50, y - 5, 10, 2, P.amber, 150);
    }
  });

  for (let mark = 0; mark < 10; mark += 1) {
    canvas.set(8 + Math.floor(random() * 80), 10 + Math.floor(random() * 106), P.metalDeep, 70);
  }

  return canvas;
}

function drawCableBundle() {
  const canvas = new Canvas(128, 32);

  const cablePaths = [
    [3, 18, 31, 9, 63, 20, 96, 11, 125, 18],
    [3, 22, 35, 15, 69, 24, 99, 16, 125, 22],
    [4, 26, 38, 21, 72, 28, 103, 23, 124, 26]
  ];

  cablePaths.forEach(([x0, y0, cx1, cy1, cx2, cy2, cx3, cy3, x1, y1], index) => {
    const color = index === 1 ? P.cableLight : P.cable;
    let previousX = x0;
    let previousY = y0;
    for (let step = 1; step <= 32; step += 1) {
      const t = step / 32;
      const oneMinus = 1 - t;
      const x = oneMinus ** 3 * x0 + 3 * oneMinus ** 2 * t * cx1 + 3 * oneMinus * t ** 2 * cx2 + t ** 3 * x1;
      const y = oneMinus ** 3 * y0 + 3 * oneMinus ** 2 * t * cy1 + 3 * oneMinus * t ** 2 * cy2 + t ** 3 * y1;
      canvas.line(previousX, previousY, x, y, color, 235);
      previousX = x;
      previousY = y;
    }
    canvas.line(cx2, cy2, cx3, cy3, color, 160);
  });

  // Tape bands holding the run together.
  [[36, 12, 7, 12], [74, 17, 7, 12], [101, 15, 6, 10]].forEach(([x, y, width, height]) => {
    canvas.rect(x, y, width, height, P.metalDark, 230);
    canvas.rect(x, y, width, 2, P.metalMid, 150);
  });

  return canvas;
}

function drawCrate() {
  const canvas = new Canvas(48, 48);
  const random = createRandom(0xc4a7e1);

  canvas.ellipse(24, 45, 19, 3, P.shadow, 100);
  canvas.rect(4, 8, 40, 34, P.woodDark);
  canvas.rect(4, 8, 40, 3, P.woodLight);
  canvas.rect(4, 39, 40, 3, P.shadow);
  canvas.outline(4, 8, 40, 34, P.woodDeep);
  canvas.rect(4, 18, 40, 2, P.metalDark);
  canvas.rect(4, 30, 40, 2, P.metalDark);
  canvas.rect(7, 8, 4, 34, P.metalDark);
  canvas.rect(37, 8, 4, 34, P.metalDark);
  canvas.rect(19, 8, 2, 34, P.woodDeep, 160);

  // Radio-wave stencil and handling label.
  canvas.rect(13, 22, 16, 7, P.caution, 190);
  canvas.rect(15, 23, 12, 1, P.ink, 180);
  canvas.rect(15, 27, 8, 1, P.ink, 160);
  for (let wave = 0; wave < 3; wave += 1) {
    canvas.line(32, 23 + wave * 2, 38, 20 + wave * 2, P.metalPale, 150);
    canvas.line(38, 20 + wave * 2, 42, 23 + wave * 2, P.metalPale, 150);
  }
  canvas.rect(33, 31, 10, 6, P.paper, 130);
  canvas.rect(35, 33, 6, 1, P.ink, 110);

  for (let mark = 0; mark < 9; mark += 1) {
    canvas.set(7 + Math.floor(random() * 34), 11 + Math.floor(random() * 26), P.woodDeep, 80);
  }

  return canvas;
}

function drawPaperScatter() {
  const canvas = new Canvas(56, 40);

  canvas.ellipse(28, 36, 20, 3, P.shadow, 80);
  canvas.rect(6, 12, 26, 18, P.paper);
  canvas.rect(6, 12, 26, 1, P.paperPale);
  canvas.rect(9, 16, 17, 1, P.ink, 150);
  canvas.rect(9, 19, 20, 1, P.ink, 120);
  canvas.rect(9, 22, 12, 1, P.ink, 110);
  canvas.line(10, 25, 19, 20, P.rust, 150);

  canvas.rect(24, 7, 25, 17, P.paperDark);
  canvas.rect(24, 7, 25, 1, P.paper);
  canvas.rect(27, 11, 15, 1, P.ink, 130);
  canvas.rect(27, 14, 19, 1, P.ink, 110);
  canvas.rect(27, 17, 11, 1, P.ink, 100);

  canvas.line(40, 27, 49, 33, P.caution, 190);
  canvas.set(50, 34, P.metalDark);

  return canvas;
}

function drawAntenna() {
  const canvas = new Canvas(80, 180);
  const random = createRandom(0xa17e11);

  canvas.ellipse(40, 172, 26, 5, P.shadow, 100);
  canvas.rect(24, 160, 32, 12, P.stoneDark);
  canvas.rect(24, 160, 32, 2, P.stoneLight, 140);
  canvas.rect(28, 170, 24, 4, P.stoneDeep);

  // Lattice mast.
  canvas.rect(36, 14, 6, 148, P.metalDark);
  canvas.rect(36, 14, 2, 148, P.metalLight, 150);
  canvas.rect(42, 14, 2, 148, P.metalDeep);
  for (let y = 22; y < 158; y += 14) {
    canvas.rect(31, y, 16, 3, P.metalMid);
    canvas.rect(33, y + 3, 12, 2, P.metalDeep);
    canvas.line(34, y + 4, 44, y + 12, P.metalMid, 170);
    canvas.line(44, y + 4, 34, y + 12, P.metalMid, 170);
  }

  // Microwave dish near the top.
  canvas.rect(22, 24, 8, 24, P.metalDeep);
  canvas.disc(22, 35, 11, P.metalDark);
  canvas.disc(22, 35, 8, P.metalMid);
  canvas.disc(22, 35, 3, P.metalDeep);
  canvas.line(26, 27, 35, 20, P.metalPale, 150);
  canvas.line(14, 27, 30, 43, P.metalPale, 70);

  // Beacon and guy wires.
  canvas.rect(36, 8, 6, 6, P.metalDark);
  canvas.disc(39, 7, 4, P.amber);
  canvas.disc(39, 7, 2, P.amberHot);
  canvas.line(39, 12, 7, 160, P.metalPale, 55);
  canvas.line(39, 12, 72, 160, P.metalPale, 55);
  canvas.rect(5, 158, 4, 5, P.metalDark);
  canvas.rect(71, 158, 4, 5, P.metalDark);

  // Small feeder cable running down to the footing.
  canvas.line(45, 52, 51, 86, P.cable, 220);
  canvas.line(51, 86, 49, 160, P.cable, 220);
  canvas.rect(53, 104, 5, 8, P.metalDeep);
  canvas.rect(54, 106, 3, 3, P.screen, 150);

  for (let mark = 0; mark < 12; mark += 1) {
    canvas.set(32 + Math.floor(random() * 16), 20 + Math.floor(random() * 136), P.rust, 80);
  }

  return canvas;
}

function drawJunctionBox() {
  const canvas = new Canvas(40, 52);

  canvas.line(18, 0, 18, 8, P.cable, 220);
  canvas.line(25, 0, 25, 10, P.cableLight, 200);
  canvas.rect(6, 8, 28, 32, P.metalDeep);
  canvas.rect(8, 10, 24, 28, P.metalDark);
  canvas.rect(8, 10, 24, 2, P.metalLight, 140);
  canvas.rect(8, 36, 24, 2, P.shadow);
  canvas.rect(12, 14, 10, 8, P.caution, 160);
  canvas.rect(14, 16, 6, 1, P.ink, 140);
  canvas.rect(14, 19, 4, 1, P.ink, 120);
  canvas.rect(25, 15, 4, 4, P.screen, 180);
  canvas.rect(25, 22, 4, 4, P.amber, 180);
  canvas.rect(11, 27, 6, 7, P.metalDeep);
  canvas.rect(22, 27, 6, 7, P.metalDeep);
  canvas.line(15, 40, 15, 50, P.cable, 220);
  canvas.line(25, 40, 25, 50, P.cableLight, 200);
  canvas.rect(5, 39, 30, 3, P.metalDark);

  return canvas;
}

function drawNoticeBoard() {
  const canvas = new Canvas(72, 56);

  canvas.rect(4, 4, 64, 48, P.woodDark);
  canvas.rect(7, 7, 58, 42, P.stoneDark);
  canvas.dither(8, 8, 56, 40, P.stoneDark, P.stoneMid, 0.28);

  // Pinned schedules and a frequency card.
  canvas.rect(11, 12, 22, 17, P.paper);
  canvas.rect(11, 12, 22, 1, P.paperPale);
  canvas.rect(14, 16, 12, 1, P.ink, 150);
  canvas.rect(14, 19, 16, 1, P.ink, 120);
  canvas.rect(14, 22, 10, 1, P.ink, 110);
  canvas.set(21, 12, P.rustLight);

  canvas.rect(38, 11, 20, 13, P.paperPale);
  canvas.rect(40, 14, 14, 1, P.ink, 150);
  canvas.rect(40, 17, 10, 1, P.ink, 120);
  canvas.rect(40, 20, 12, 1, P.ink, 100);
  canvas.set(48, 11, P.screen, 190);

  canvas.rect(14, 33, 18, 11, P.paperDark);
  canvas.rect(17, 36, 10, 1, P.ink, 130);
  canvas.rect(17, 39, 7, 1, P.ink, 100);
  canvas.set(23, 33, P.amber);

  canvas.line(40, 29, 52, 37, P.metalPale, 120);
  canvas.rect(44, 32, 17, 12, P.metalDeep);
  canvas.rect(46, 34, 13, 8, P.glassDeep);
  for (let wave = 0; wave < 3; wave += 1) {
    canvas.line(48, 40 - wave * 2, 53, 37 - wave * 2, P.screen, 170);
    canvas.line(53, 37 - wave * 2, 58, 40 - wave * 2, P.screen, 170);
  }

  canvas.rect(4, 4, 64, 1, P.woodLight, 150);
  canvas.rect(4, 51, 64, 1, P.woodDeep);
  canvas.rect(4, 4, 1, 48, P.woodLight, 110);

  return canvas;
}

// ---------------------------------------------------------------------------
// Write the set
// ---------------------------------------------------------------------------

const assets = [
  ["tiles/tile-rs-floor.png", drawFloorTile()],
  ["tiles/tile-rs-wall.png", drawWallTile()],
  ["props/rs-building.png", drawBuilding()],
  ["props/rs-field-radio.png", drawFieldRadio()],
  ["props/rs-radio-desk.png", drawRadioDesk()],
  ["props/rs-relay-rack.png", drawRelayRack()],
  ["props/rs-storage-shelf.png", drawStorageShelf()],
  ["props/rs-cable-bundle.png", drawCableBundle()],
  ["props/rs-crate.png", drawCrate()],
  ["props/rs-paper-scatter.png", drawPaperScatter()],
  ["props/rs-antenna.png", drawAntenna()],
  ["props/rs-junction-box.png", drawJunctionBox()],
  ["props/rs-notice-board.png", drawNoticeBoard()]
];

for (const [relative, canvas] of assets) {
  const target = resolve(OUT_ROOT, relative);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, encodePng(canvas));
  console.log(`wrote ${relative} (${canvas.width}x${canvas.height})`);
}

console.log(`\n${assets.length} assets written to ${OUT_ROOT}`);
