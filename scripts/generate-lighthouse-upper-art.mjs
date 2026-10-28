// Generates the original pixel-art set for the Lighthouse Upper gallery —
// the lamp room at the top of the tower where the keeper's journal waits.
//
// Coastal lamp-room palette: salt-bleached timber, wet sea air, storm glass,
// brass fittings and lantern amber — tonally continuous with the keeper's
// chamber below (scripts/generate-lighthouse-art.mjs) but a step brighter and
// sky-facing, matching the scene's airy atmosphere palette.
//
// Every pixel is drawn from scratch here so the set stays original,
// reproducible (all randomness comes from fixed LCG seeds) and inside the
// existing art pipeline.
//
// Usage: node scripts/generate-lighthouse-upper-art.mjs
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const OUT_ROOT = resolve(process.cwd(), "public/assets/art");

// ---------------------------------------------------------------------------
// PNG encoder (8-bit RGBA, non-interlaced) — shared with every generator.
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
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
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
// Shared palette — the lamp room: salt-bleached timber, storm-sky glass,
// brass fittings and lantern amber. Brighter and bluer than the chamber
// below; derived from the lighthouse palette with a sea-air shift.
// ---------------------------------------------------------------------------

const P = {
  shadow: [10, 13, 13],
  plankDeep: [46, 34, 26],
  plankDark: [66, 50, 37],
  plankMid: [88, 68, 50],
  plankLight: [112, 88, 64],
  plankPale: [136, 110, 82],
  deckLight: [150, 122, 90],
  woodDeep: [40, 29, 22],
  woodDark: [64, 47, 34],
  woodMid: [92, 70, 48],
  woodLight: [122, 95, 66],
  saltWhite: [214, 220, 210],
  glassDeep: [26, 44, 58],
  glassMid: [42, 68, 86],
  glassLight: [86, 122, 140],
  glassPale: [150, 186, 198],
  skyPale: [188, 214, 220],
  seaDeep: [24, 34, 44],
  seaMid: [38, 56, 66],
  seaLight: [58, 84, 92],
  forest: [26, 44, 36],
  forestDark: [18, 32, 26],
  moon: [226, 216, 178],
  brassDeep: [92, 66, 28],
  brassDark: [128, 96, 40],
  brassMid: [164, 126, 56],
  brassLight: [202, 162, 82],
  brassPale: [234, 198, 124],
  metalDeep: [36, 40, 42],
  metalDark: [58, 64, 66],
  metalMid: [86, 94, 96],
  metalLight: [118, 128, 130],
  metalPale: [152, 162, 162],
  ink: [28, 26, 24],
  paper: [206, 192, 156],
  paperPale: [232, 220, 186],
  paperDark: [160, 146, 114],
  rope: [150, 124, 84],
  ropeDark: [108, 88, 58],
  moss: [64, 88, 58],
  lamp: [226, 190, 116],
  lampHot: [248, 226, 170],
  fernLight: [82, 112, 70],
  crystalMid: [48, 110, 130],
  crystalLight: [110, 196, 214]
};

// ---------------------------------------------------------------------------
// Tiles
// ---------------------------------------------------------------------------

function drawGalleryFloorTile() {
  // Lamp-room deck: the same keeper's timber as the chamber below, but more
  // salt-bleached — the sea air is stronger up here.
  const canvas = new Canvas(64, 64);
  const random = createRandom(0x2e1107);

  canvas.rect(0, 0, 64, 64, P.plankDeep);

  for (let row = 0; row < 4; row += 1) {
    const y = row * 16;
    const tone = row % 2 ? P.plankDark : P.plankMid;
    canvas.rect(0, y + 1, 64, 14, tone);
    canvas.rect(0, y + 1, 64, 2, P.deckLight, 120);
    canvas.rect(0, y + 13, 64, 2, P.shadow, 200);
    for (let grain = 0; grain < 3; grain += 1) {
      const gy = y + 3 + grain * 4;
      canvas.line(2 + Math.floor(random() * 10), gy, 46 + Math.floor(random() * 16), gy, P.plankDeep, 130);
    }
    // Heavier salt bleaching than the chamber below.
    if (random() > 0.35) {
      canvas.rect(Math.floor(random() * 40), y + 3, 12 + Math.floor(random() * 14), 6, P.saltWhite, 34);
    }
    canvas.set(8, y + 8, P.metalDark, 200);
    canvas.set(54, y + 8, P.metalDark, 200);
  }

  return canvas;
}

function drawGalleryWallTile() {
  // Interior lamp-room cladding: pale salt-washed boards over the tower's
  // curvature, calmer than the exterior masonry, with faint spray lines.
  const canvas = new Canvas(64, 64);
  const random = createRandom(0x33110a);

  canvas.rect(0, 0, 64, 64, P.plankDark);

  // Vertical pale boards with shadowed seams.
  for (let column = 0; column < 4; column += 1) {
    const x = column * 16;
    canvas.rect(x + 1, 0, 14, 64, column % 2 ? P.plankMid : P.plankLight);
    canvas.rect(x + 1, 0, 2, 64, P.plankPale, 110);
    canvas.rect(x + 15, 0, 1, 64, P.shadow, 190);
  }

  // Salt bloom and spray streaks.
  for (let streak = 0; streak < 6; streak += 1) {
    const x = Math.floor(random() * 58);
    const y = Math.floor(random() * 52);
    canvas.rect(x, y, 2 + Math.floor(random() * 4), 6 + Math.floor(random() * 10), P.saltWhite, 26);
  }
  canvas.rect(0, 0, 64, 3, P.saltWhite, 30);

  return canvas;
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

function drawLanternCore() {
  // The heart of the lamp room: the great lantern assembly on its pedestal —
  // central column, crystalline lamp ring and brass crown.
  const canvas = new Canvas(120, 150);

  // Stone-and-brass base plinth.
  canvas.rect(28, 118, 64, 22, P.metalDeep);
  canvas.rect(30, 116, 60, 4, P.metalDark);
  canvas.rect(36, 132, 48, 6, P.brassDark);
  canvas.rect(36, 132, 48, 2, P.brassMid);

  // Central column.
  canvas.rect(52, 52, 16, 66, P.metalDark);
  canvas.rect(52, 52, 4, 66, P.metalMid);
  canvas.rect(64, 52, 3, 66, P.metalDeep, 160);
  canvas.rect(46, 108, 28, 10, P.brassDark);
  canvas.rect(46, 108, 28, 3, P.brassMid);
  canvas.rect(46, 62, 28, 8, P.brassDark);
  canvas.rect(46, 62, 28, 2, P.brassLight);

  // Crystalline lamp ring — the lens assembly that carries the beam.
  canvas.ring(60, 42, 26, 6, P.crystalMid, 210);
  canvas.ring(60, 42, 26, 2, P.crystalLight, 230);
  canvas.disc(60, 42, 12, P.lampHot, 235);
  canvas.disc(60, 42, 7, [255, 246, 214]);
  for (let spoke = 0; spoke < 6; spoke += 1) {
    const angle = (Math.PI * 2 * spoke) / 6 + Math.PI / 6;
    canvas.line(
      60 + Math.cos(angle) * 8,
      42 + Math.sin(angle) * 8,
      60 + Math.cos(angle) * 20,
      42 + Math.sin(angle) * 20,
      P.crystalLight,
      190
    );
  }

  // Brass crown and finial.
  canvas.rect(44, 14, 32, 5, P.brassDark);
  canvas.rect(46, 10, 28, 4, P.brassMid);
  canvas.rect(50, 6, 20, 4, P.brassLight);
  canvas.rect(57, 1, 6, 5, P.brassPale);

  return canvas;
}

function drawStormPane() {
  // One storm-glass pane of the lantern glazing: salt-hazed, with sea and
  // sky glimpsed through it.
  const canvas = new Canvas(72, 96);

  canvas.rect(0, 0, 72, 96, P.glassDeep);
  // Sky gradient bands.
  canvas.rect(2, 2, 68, 30, P.glassMid);
  canvas.rect(2, 14, 68, 18, P.glassLight, 190);
  canvas.rect(2, 32, 68, 40, P.seaMid);
  canvas.rect(2, 32, 68, 8, P.seaLight, 170);
  canvas.rect(2, 66, 68, 28, P.seaDeep);

  // Salt haze creeping from the corners.
  const random = createRandom(0x5a110c);
  for (let haze = 0; haze < 26; haze += 1) {
    const edge = Math.floor(random() * 4);
    const x = edge === 0 ? Math.floor(random() * 18) : edge === 1 ? 54 + Math.floor(random() * 18) : Math.floor(random() * 70);
    const y = edge === 2 ? Math.floor(random() * 18) : edge === 3 ? 78 + Math.floor(random() * 16) : Math.floor(random() * 94);
    canvas.rect(x, y, 2 + Math.floor(random() * 5), 2, P.saltWhite, 30 + Math.floor(random() * 40));
  }

  // Mullion and frame.
  canvas.rect(34, 0, 4, 96, P.metalDark);
  canvas.rect(0, 0, 2, 96, P.metalDeep);
  canvas.rect(70, 0, 2, 96, P.metalDeep);
  canvas.rect(0, 0, 72, 3, P.metalMid);
  canvas.rect(0, 93, 72, 3, P.metalDeep);

  return canvas;
}

function drawKeeperJournal() {
  // The keeper's observation journal, open on its reading stand — the scene's
  // interaction focus. Leather cover, ribbon marker, handwritten block.
  const canvas = new Canvas(88, 56);

  // Reading stand.
  canvas.rect(10, 46, 68, 8, P.woodDark);
  canvas.rect(14, 42, 60, 4, P.woodMid);
  canvas.rect(38, 50, 12, 6, P.brassDark);

  // Open journal — two pages with a spine shadow.
  canvas.rect(12, 12, 64, 32, P.paper);
  canvas.rect(12, 12, 31, 32, P.paperPale);
  canvas.rect(44, 12, 32, 32, P.paper);
  canvas.rect(43, 12, 2, 32, P.paperDark, 190);
  canvas.outline(12, 12, 64, 32, P.ink, 200);

  // Handwriting lines — denser on the left page.
  const random = createRandom(0x64110a);
  for (let line = 0; line < 6; line += 1) {
    const y = 17 + line * 4;
    canvas.rect(16, y, 22 + Math.floor(random() * 8), 1, P.ink, 150);
    canvas.rect(48, y, 16 + Math.floor(random() * 10), 1, P.ink, 120);
  }

  // Ribbon marker spilling from the spine.
  canvas.line(43, 42, 47, 50, [148, 62, 58], 220);

  return canvas;
}

function drawBarometer() {
  // A ship's barometer on the wall: brass case, dial, glass face.
  const canvas = new Canvas(44, 72);

  canvas.disc(22, 26, 18, P.brassDeep);
  canvas.disc(22, 26, 16, P.brassDark);
  canvas.disc(22, 26, 12, [234, 220, 180]);
  canvas.ring(22, 26, 13, 2, P.brassMid, 200);
  canvas.line(22, 26, 30, 18, P.ink, 220);
  canvas.set(22, 26, P.ink);
  canvas.rect(18, 42, 8, 22, P.brassDark);
  canvas.rect(20, 42, 2, 22, P.brassLight, 160);

  return canvas;
}

function drawChartDrawer() {
  // A low chart cabinet: salt-scuffed drawers, brass pulls, rolled charts on
  // top.
  const canvas = new Canvas(96, 72);

  canvas.rect(4, 20, 88, 48, P.woodDark);
  canvas.rect(4, 20, 88, 3, P.woodLight, 170);
  canvas.rect(4, 64, 88, 4, P.shadow, 210);

  // Two drawer rows.
  for (let row = 0; row < 2; row += 1) {
    const y = 26 + row * 20;
    canvas.outline(10, y, 34, 16, P.ink, 130);
    canvas.outline(52, y, 34, 16, P.ink, 130);
    canvas.rect(24, y + 7, 6, 2, P.brassMid);
    canvas.rect(66, y + 7, 6, 2, P.brassMid);
  }

  // Rolled charts resting on top.
  canvas.ellipse(26, 14, 20, 7, P.paperDark);
  canvas.ellipse(26, 12, 20, 6, P.paper);
  canvas.rect(6, 12, 40, 2, P.paperPale, 150);
  canvas.ellipse(66, 12, 14, 6, P.paperDark, 230);
  canvas.ellipse(66, 10, 14, 5, P.paperPale, 230);

  return canvas;
}

function drawSignalFlags() {
  // Coiled signal pennants on a wall peg — colour against the pale cladding.
  const canvas = new Canvas(52, 60);
  const sway = createRandom(0x74110b);

  // Wall peg.
  canvas.rect(24, 2, 4, 8, P.metalDark);
  canvas.rect(22, 8, 8, 3, P.metalMid);

  // Pennant folds in alternating signal colours.
  const folds = [
    [196, 74, 66],
    [226, 190, 116],
    [64, 108, 150]
  ];
  for (let fold = 0; fold < 6; fold += 1) {
    const x = 10 + fold * 5;
    const droop = 14 + Math.floor(sway() * 6);
    canvas.line(x, 11, x + 2, droop, P.metalDark, 90);
    canvas.rect(x, 11, 4, droop - 11, folds[fold % folds.length], 235);
    canvas.rect(x, 11, 4, 2, [255, 255, 255], 70);
  }

  return canvas;
}

function drawRainBarrel() {
  // A rain barrel tucked in the corner: hooped staves, standing water.
  const canvas = new Canvas(64, 76);

  canvas.rect(8, 14, 48, 58, P.plankDark);
  for (let stave = 0; stave < 5; stave += 1) {
    const x = 9 + stave * 9;
    canvas.rect(x, 15, 8, 56, stave % 2 ? P.plankMid : P.plankLight, 220);
  }
  canvas.rect(6, 22, 52, 5, P.metalDark);
  canvas.rect(6, 22, 52, 2, P.metalLight, 150);
  canvas.rect(6, 54, 52, 5, P.metalDark);
  canvas.rect(6, 54, 52, 2, P.metalLight, 150);
  // Standing rainwater.
  canvas.ellipse(32, 18, 22, 6, P.seaDeep);
  canvas.ellipse(32, 17, 18, 4, P.seaMid, 220);
  canvas.outline(8, 14, 48, 58, P.shadow, 220);

  return canvas;
}

function drawSeaSpray() {
  // A faint spray-and-salt streak for the glazing and walls.
  const canvas = new Canvas(64, 40);
  const random = createRandom(0x7d110c);

  for (let speck = 0; speck < 44; speck += 1) {
    const x = 4 + Math.floor(random() * 56);
    const y = 4 + Math.floor(random() * 32);
    canvas.rect(x, y, 1 + Math.floor(random() * 3), 1, P.saltWhite, 36 + Math.floor(random() * 46));
  }

  return canvas;
}

function drawCoilRope() {
  // A mooring rope on a deck cleat.
  const canvas = new Canvas(56, 40);
  const random = createRandom(0x81110d);

  // Deck cleat.
  canvas.rect(20, 30, 16, 6, P.metalDark);
  canvas.rect(22, 36, 4, P.metalDeep);

  // Coiled rope.
  canvas.ring(28, 18, 13, 6, P.rope, 235);
  canvas.ring(28, 18, 13, 2, P.ropeDark, 190);
  canvas.disc(28, 18, 5, P.plankDeep, 220);
  for (let wrap = 0; wrap < 5; wrap += 1) {
    const x = 16 + Math.floor(random() * 24);
    canvas.rect(x, 8 + Math.floor(random() * 20), 3, 2, P.ropeDark, 150);
  }

  return canvas;
}

function drawLampGlow() {
  // A soft additive glow decal layered behind the lantern core.
  const canvas = new Canvas(160, 160);

  canvas.disc(80, 80, 76, P.lamp, 26);
  canvas.disc(80, 80, 54, P.lampHot, 34);
  canvas.disc(80, 80, 30, [255, 244, 210], 40);

  return canvas;
}

function drawMoonVeil() {
  // Sky dressing seen through the lantern glazing: the moon behind thin
  // cloud.
  const canvas = new Canvas(96, 64);
  const random = createRandom(0x8a110e);

  canvas.rect(0, 0, 96, 64, P.glassDeep, 0);
  canvas.rect(0, 30, 96, 34, P.glassMid, 150);
  canvas.rect(0, 44, 96, 20, P.glassMid, 200);
  // Cloud banding.
  for (let band = 0; band < 5; band += 1) {
    const y = 34 + band * 6;
    canvas.rect(Math.floor(random() * 30), y, 40 + Math.floor(random() * 50), 2, P.skyPale, 40 + Math.floor(random() * 40));
  }

  return canvas;
}

// ---------------------------------------------------------------------------
// Write the set
// ---------------------------------------------------------------------------

const assets = [
  ["tiles/tile-lighthouse-upper-floor.png", drawGalleryFloorTile()],
  ["tiles/tile-lighthouse-upper-wall.png", drawGalleryWallTile()],
  ["props/lu-lantern-core.png", drawLanternCore()],
  ["props/lu-storm-pane.png", drawStormPane()],
  ["props/lu-keeper-journal.png", drawKeeperJournal()],
  ["props/lu-barometer.png", drawBarometer()],
  ["props/lu-chart-drawer.png", drawChartDrawer()],
  ["props/lu-rain-barrel.png", drawRainBarrel()],
  ["props/lu-signal-flags.png", drawSignalFlags()],
  ["props/lu-sea-spray.png", drawSeaSpray()],
  ["props/lu-rope-coil.png", drawCoilRope()],
  ["props/lu-lamp-glow.png", drawLampGlow()],
  ["props/lu-moon-veil.png", drawMoonVeil()]
];

for (const [relative, canvas] of assets) {
  const target = resolve(OUT_ROOT, relative);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, encodePng(canvas));
  console.log(`wrote ${relative} (${canvas.width}x${canvas.height})`);
}

console.log(`\n${assets.length} assets written to ${OUT_ROOT}`);
