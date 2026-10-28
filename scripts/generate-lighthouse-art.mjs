// Generates the original pixel-art set for the Lighthouse interior.
//
// The set lives beside the other scene art in public/assets/art/{tiles,props}.
// Every pixel is drawn from scratch here so the set stays original,
// reproducible (all randomness comes from a fixed LCG seed) and inside the
// existing art pipeline.
//
// Usage: node scripts/generate-lighthouse-art.mjs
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
// Shared palette — coastal keeper's chamber: sea-worn stone, salt-bleached
// timber, brass fittings and lantern amber.
// ---------------------------------------------------------------------------

const P = {
  shadow: [10, 13, 13],
  stoneDeep: [30, 38, 38],
  stoneDark: [46, 56, 55],
  stoneMid: [62, 74, 72],
  stoneLight: [84, 97, 94],
  stonePale: [110, 124, 118],
  plankDeep: [46, 34, 26],
  plankDark: [66, 50, 37],
  plankMid: [88, 68, 50],
  plankLight: [112, 88, 64],
  plankPale: [136, 110, 82],
  woodDeep: [40, 29, 22],
  woodDark: [64, 47, 34],
  woodMid: [92, 70, 48],
  woodLight: [122, 95, 66],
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
  crystalDeep: [22, 58, 72],
  crystalMid: [48, 110, 130],
  crystalLight: [110, 196, 214],
  crystalPale: [180, 232, 240],
  glowMint: [117, 226, 204],
  glowMintPale: [184, 245, 222],
  ink: [28, 26, 24],
  paper: [206, 192, 156],
  paperPale: [232, 220, 186],
  paperDark: [160, 146, 114],
  saltWhite: [214, 220, 210],
  moss: [64, 88, 58],
  rope: [150, 124, 84],
  ropeDark: [108, 88, 58],
  lamp: [226, 190, 116],
  lampHot: [248, 226, 170],
  seaDeep: [24, 34, 44],
  seaMid: [38, 56, 66]
};

// ---------------------------------------------------------------------------
// Tiles
// ---------------------------------------------------------------------------

function drawFloorTile() {
  // Sea-worn timber deck boards with salt bleaching and nail heads.
  const canvas = new Canvas(64, 64);
  const random = createRandom(0x201511);

  canvas.rect(0, 0, 64, 64, P.plankDeep);

  // Four horizontal boards per tile.
  for (let row = 0; row < 4; row += 1) {
    const y = row * 16;
    const tone = row % 2 ? P.plankDark : P.plankMid;
    canvas.rect(0, y + 1, 64, 14, tone);
    canvas.rect(0, y + 1, 64, 2, P.plankPale, 120);
    canvas.rect(0, y + 13, 64, 2, P.shadow, 200);
    // Grain lines.
    for (let grain = 0; grain < 3; grain += 1) {
      const gy = y + 3 + grain * 4;
      canvas.line(2 + Math.floor(random() * 10), gy, 46 + Math.floor(random() * 16), gy, P.plankDeep, 130);
    }
    // Salt bleaching.
    if (random() > 0.5) {
      canvas.rect(Math.floor(random() * 40), y + 3, 10 + Math.floor(random() * 12), 6, P.saltWhite, 26);
    }
    // Nails at the seams.
    canvas.set(8, y + 8, P.metalDark, 200);
    canvas.set(54, y + 8, P.metalDark, 200);
  }

  return canvas;
}

function drawWallTile() {
  // Curved lighthouse masonry: coursed stone with a limewash band.
  const canvas = new Canvas(64, 64);
  const random = createRandom(0x210f13);

  canvas.rect(0, 0, 64, 64, P.stoneDeep);

  for (let column = 0; column < 2; column += 1) {
    const x = column * 32;
    const y = column === 0 ? 0 : 8;
    canvas.rect(x + 1, y + 1, 30, 22, P.stoneDark);
    canvas.rect(x + 1, y + 1, 30, 2, P.stoneLight, 150);
    canvas.rect(x + 1, y + 21, 30, 2, P.shadow, 210);
    canvas.clear(x + 1, y + 1, 3, 1);

    canvas.rect(x + 1, y + 25, 30, 38, P.stoneMid);
    canvas.rect(x + 1, y + 25, 30, 2, P.stonePale, 110);
    canvas.rect(x + 1, y + 61, 30, 2, P.shadow, 210);
    for (let crack = 0; crack < 3; crack += 1) {
      const cx = x + 4 + Math.floor(random() * 22);
      const cy = y + 28 + Math.floor(random() * 30);
      canvas.line(cx, cy, cx + 3, cy + 3, P.stoneDeep, 150);
    }
  }

  canvas.rect(0, 24, 64, 1, P.shadow, 200);

  // Salt-stain and damp near the lower courses.
  for (let stain = 0; stain < 8; stain += 1) {
    const x = 2 + Math.floor(random() * 58);
    const y = 40 + Math.floor(random() * 20);
    canvas.rect(x, y, 2 + Math.floor(random() * 4), 1, P.stoneLight, 90);
  }

  return canvas;
}

// ---------------------------------------------------------------------------
// Room features: dais ring, crystal, pedestal, register, door and dressing
// ---------------------------------------------------------------------------

function drawMechanismDais() {
  // The stone dais ring that cradles the lens mechanism (SVG prop sits on it).
  const canvas = new Canvas(192, 110);
  const random = createRandom(0x221012);

  canvas.ellipse(96, 96, 84, 8, P.shadow, 110);

  // Stepped circular dais.
  canvas.ellipse(96, 74, 88, 26, P.stoneDark);
  canvas.ellipse(96, 68, 88, 24, P.stoneMid);
  canvas.ellipse(96, 64, 66, 17, P.stoneLight);
  canvas.ellipse(96, 60, 44, 11, P.stonePale);
  canvas.ring(96, 64, 66, 2, P.shadow, 140);
  canvas.ring(96, 60, 44, 2, P.stoneDark, 150);

  // Brass inlay ring and engraved bearing marks.
  canvas.ring(96, 68, 74, 2, P.brassDark, 210);
  for (let mark = 0; mark < 12; mark += 1) {
    const angle = mark / 12 * Math.PI * 2;
    const x = 96 + Math.cos(angle) * 78;
    const y = 68 + Math.sin(angle) * 22;
    canvas.rect(x - 1, y - 1, 2, 2, P.brassLight, 170);
  }

  // Chipped stone and salt weathering.
  for (let mark = 0; mark < 14; mark += 1) {
    const x = 30 + Math.floor(random() * 130);
    const y = 46 + Math.floor(random() * 40);
    canvas.set(x, y, P.stoneDeep, 140);
  }

  return canvas;
}

function drawCrystal() {
  // The lighthouse crystal: a faceted teal shard in a bronze cradle.
  // The in-game crystal circle keeps its interaction hitbox; this is the body.
  const canvas = new Canvas(96, 128);
  const random = createRandom(0x230f11);

  canvas.ellipse(48, 122, 36, 5, P.shadow, 110);

  // Bronze cradle base.
  canvas.rect(20, 92, 56, 22, P.brassDark);
  canvas.rect(20, 92, 56, 3, P.brassLight);
  canvas.rect(20, 112, 56, 4, P.shadow);
  canvas.rect(28, 114, 40, 6, P.stoneMid);
  for (let rivet = 0; rivet < 4; rivet += 1) {
    canvas.set(26 + rivet * 14, 100, P.brassPale, 180);
  }

  // Shard silhouette: a tall hexagonal prism.
  const shardPoints = [
    [48, 14], [66, 44], [62, 92], [34, 92], [30, 44]
  ];
  for (let i = 0; i < shardPoints.length - 1; i += 1) {
    const [x0, y0] = shardPoints[i];
    const [x1, y1] = shardPoints[i + 1];
    canvas.line(x0, y0, x1, y1, P.crystalMid);
  }
  // Fill the shard interior with faceted tones.
  for (let py = 16; py < 92; py += 1) {
    const t = (py - 16) / 76;
    const halfWidth = 3 + t * 16;
    canvas.rect(48 - halfWidth, py, halfWidth * 2, 1, P.crystalDeep, 235);
    canvas.rect(48 - halfWidth, py, halfWidth * 0.7, 1, P.crystalMid, 200);
    canvas.rect(48 + halfWidth * 0.3, py, halfWidth * 0.4, 1, P.crystalLight, 150);
  }
  // Apex highlight and inner fire line.
  canvas.line(48, 16, 48, 88, P.crystalPale, 170);
  canvas.line(38, 40, 44, 78, P.crystalLight, 120);
  canvas.line(58, 40, 52, 78, P.crystalMid, 130);

  // Small facets chipped off the edges.
  for (let mark = 0; mark < 8; mark += 1) {
    canvas.set(34 + Math.floor(random() * 28), 20 + Math.floor(random() * 66), P.crystalDeep, 160);
  }

  return canvas;
}

function drawCrystalCradle() {
  // The low stone plinth the crystal stand rests on (collision stays in code).
  const canvas = new Canvas(96, 40);

  canvas.ellipse(48, 36, 40, 4, P.shadow, 100);
  canvas.rect(8, 8, 80, 24, P.stoneDark);
  canvas.rect(8, 8, 80, 3, P.stoneLight, 160);
  canvas.rect(8, 28, 80, 4, P.shadow);
  canvas.rect(4, 30, 88, 6, P.stoneMid);
  canvas.rect(4, 30, 88, 2, P.stonePale, 120);
  for (let block = 0; block < 4; block += 1) {
    canvas.rect(12 + block * 20, 12, 1, 16, P.stoneDeep, 150);
  }

  return canvas;
}

function drawPedestal() {
  // The switch pedestal: salt-bleached oak with a brass rail top.
  // The in-game pedestalSwitch circle keeps its hitbox; this is the body.
  const canvas = new Canvas(104, 116);
  const random = createRandom(0x240f10);

  canvas.ellipse(52, 110, 42, 5, P.shadow, 110);

  // Cabinet body.
  canvas.rect(16, 30, 72, 70, P.plankDark);
  canvas.rect(16, 30, 72, 3, P.plankLight);
  canvas.rect(16, 97, 72, 4, P.shadow);
  canvas.rect(20, 34, 64, 62, P.plankMid);
  // Panelled doors.
  canvas.rect(24, 38, 26, 54, P.plankDeep);
  canvas.rect(54, 38, 26, 54, P.plankDeep);
  canvas.rect(26, 40, 22, 50, P.plankDark, 200);
  canvas.rect(56, 40, 22, 50, P.plankDark, 200);
  canvas.set(46, 64, P.brassMid, 200);
  canvas.set(58, 64, P.brassMid, 200);

  // Brass rail top plate.
  canvas.rect(12, 22, 80, 12, P.brassDark);
  canvas.rect(12, 22, 80, 2, P.brassLight);
  canvas.rect(12, 32, 80, 3, P.brassDeep);
  for (let bolt = 0; bolt < 6; bolt += 1) {
    canvas.set(16 + bolt * 13, 27, P.brassPale, 190);
  }

  // Switch collar around the in-game switch circle.
  canvas.ring(52, 12, 11, 4, P.brassMid);
  canvas.ring(52, 12, 11, 1, P.brassPale, 190);
  canvas.disc(52, 12, 6, P.metalDeep);

  for (let mark = 0; mark < 9; mark += 1) {
    canvas.set(20 + Math.floor(random() * 64), 36 + Math.floor(random() * 58), P.plankDeep, 120);
  }

  return canvas;
}

function drawPedestalTop() {
  // The countertop slab behind the switch (drawn under the art body).
  const canvas = new Canvas(116, 22);

  canvas.ellipse(58, 18, 52, 3, P.shadow, 90);
  canvas.rect(2, 4, 112, 12, P.metalDark);
  canvas.rect(2, 4, 112, 2, P.metalLight, 170);
  canvas.rect(2, 14, 112, 3, P.shadow);
  canvas.rect(6, 16, 104, 4, P.metalDeep);

  return canvas;
}

function drawFoundationRegister() {
  // The source register: an inlaid bearing dial in the floor.
  // The in-game register mark keeps its state colors; this is the dial body.
  const canvas = new Canvas(140, 60);
  const random = createRandom(0x250f0f);

  canvas.ellipse(70, 52, 60, 6, P.shadow, 100);

  // Inlaid stone bezel.
  canvas.ellipse(70, 30, 64, 22, P.stoneDark);
  canvas.ellipse(70, 28, 64, 20, P.stoneMid);
  canvas.ellipse(70, 28, 52, 15, P.stoneDeep);
  canvas.ellipse(70, 28, 50, 14, P.seaDeep);

  // Brass bearing ring and cardinal marks.
  canvas.ring(70, 28, 44, 2, P.brassDark, 220);
  for (let mark = 0; mark < 16; mark += 1) {
    const angle = mark / 16 * Math.PI * 2;
    const x = 70 + Math.cos(angle) * 42;
    const y = 28 + Math.sin(angle) * 13;
    canvas.rect(x - 1, y - 1, 2, 2, P.brassLight, mark % 4 === 0 ? 220 : 140);
  }

  // Faint engraving of the forest marks.
  canvas.disc(58, 28, 3, P.brassMid, 150);
  canvas.disc(70, 22, 3, P.brassMid, 150);
  canvas.disc(82, 28, 3, P.brassMid, 150);
  canvas.line(58, 28, 70, 22, P.brassDark, 120);
  canvas.line(70, 22, 82, 28, P.brassDark, 120);

  for (let mark = 0; mark < 10; mark += 1) {
    canvas.set(24 + Math.floor(random() * 92), 12 + Math.floor(random() * 30), P.stoneDeep, 130);
  }

  return canvas;
}

function drawSealedDoor() {
  // The sealed upper-door slab with iron banding.
  const canvas = new Canvas(56, 180);

  canvas.rect(6, 6, 44, 168, P.plankDark);
  canvas.rect(6, 6, 44, 3, P.plankLight, 180);
  canvas.rect(6, 170, 44, 4, P.shadow);
  for (let plank = 0; plank < 4; plank += 1) {
    canvas.rect(8 + plank * 11, 8, 1, 162, P.plankDeep, 170);
  }

  // Iron bands and rivets.
  [30, 84, 138].forEach((y) => {
    canvas.rect(4, y, 48, 8, P.metalDark);
    canvas.rect(4, y, 48, 2, P.metalLight, 160);
    canvas.rect(4, y + 8, 48, 2, P.shadow);
    for (let rivet = 0; rivet < 4; rivet += 1) {
      canvas.set(10 + rivet * 11, y + 4, P.metalPale, 190);
    }
  });

  // Keeper's seal: a wax-red disc over the middle band.
  canvas.disc(28, 88, 8, [122, 44, 40]);
  canvas.disc(28, 88, 5, [152, 62, 54]);
  canvas.set(28, 88, [186, 96, 84]);

  return canvas;
}

function drawExitDoor() {
  // The exit doorway at the bottom wall, with sea air beyond.
  const canvas = new Canvas(112, 40);

  // Frame and dark opening.
  canvas.rect(4, 4, 104, 32, P.plankDark);
  canvas.rect(10, 8, 92, 24, P.seaDeep);
  canvas.dither(12, 10, 88, 20, P.seaDeep, P.seaMid, 0.3);

  // Timber frame ribs.
  canvas.rect(4, 4, 6, 32, P.woodMid);
  canvas.rect(102, 4, 6, 32, P.woodMid);
  canvas.rect(4, 4, 6, 2, P.woodLight, 170);
  canvas.rect(102, 4, 6, 2, P.woodLight, 170);

  // Latch plate (the in-game brass knob circle stays where it is).
  canvas.rect(76, 16, 10, 10, P.brassDark);
  canvas.rect(78, 18, 6, 6, P.brassMid);
  canvas.set(80, 20, P.brassPale);

  return canvas;
}

function drawStorageBarrel() {
  const canvas = new Canvas(56, 72);
  const random = createRandom(0x260f0e);

  canvas.ellipse(28, 68, 22, 4, P.shadow, 110);
  canvas.rect(8, 8, 40, 58, P.plankDark);
  canvas.rect(8, 8, 40, 3, P.plankLight, 200);
  canvas.rect(8, 63, 40, 3, P.shadow);
  canvas.ellipse(28, 10, 20, 6, P.plankMid);
  canvas.ellipse(28, 10, 20, 6, P.plankDeep, 60);
  canvas.ellipse(28, 10, 14, 4, P.plankDeep);

  [18, 40, 58].forEach((y) => {
    canvas.rect(6, y, 44, 4, P.metalDark);
    canvas.rect(6, y, 44, 1, P.metalLight, 160);
  });

  for (let stave = 0; stave < 4; stave += 1) {
    canvas.rect(12 + stave * 9, 12, 1, 52, P.plankDeep, 150);
  }
  for (let mark = 0; mark < 8; mark += 1) {
    canvas.set(10 + Math.floor(random() * 36), 14 + Math.floor(random() * 50), P.saltWhite, 60);
  }

  return canvas;
}

function drawRopeCoil() {
  const canvas = new Canvas(72, 44);

  canvas.ellipse(36, 40, 30, 3, P.shadow, 90);
  canvas.ring(36, 26, 20, 7, P.rope);
  canvas.ring(36, 26, 20, 2, P.ropeDark, 200);
  canvas.ring(36, 26, 12, 5, P.rope);
  canvas.ring(36, 26, 12, 1, P.ropeDark, 190);
  canvas.disc(36, 26, 6, P.ropeDark);
  canvas.ring(36, 26, 24, 1, P.shadow, 150);
  canvas.line(56, 30, 66, 40, P.ropeDark, 220);

  return canvas;
}

function drawWallLamp() {
  // A keeper's wall lamp with a warm shade.
  const canvas = new Canvas(44, 64);

  canvas.rect(6, 6, 8, 14, P.metalDark);
  canvas.rect(6, 6, 8, 2, P.metalLight, 150);
  canvas.rect(14, 16, 20, 8, P.brassDark);
  canvas.rect(14, 16, 20, 2, P.brassLight);
  canvas.disc(24, 30, 10, P.metalDeep);
  canvas.disc(24, 30, 8, P.lamp, 220);
  canvas.disc(24, 30, 4, P.lampHot, 240);
  canvas.rect(16, 40, 16, 4, P.brassMid);
  canvas.line(16, 44, 12, 58, P.metalDark, 200);
  canvas.line(32, 44, 36, 58, P.metalDark, 200);

  return canvas;
}

function drawCoilRope() {
  // A hanging mooring rope with a spliced eye, for wall dressing.
  const canvas = new Canvas(36, 120);

  canvas.rect(10, 4, 16, 8, P.metalDark);
  canvas.rect(10, 4, 16, 2, P.metalLight, 140);
  for (let link = 0; link < 11; link += 1) {
    const sway = link % 2 ? 2 : -2;
    canvas.rect(16 + sway, 14 + link * 9, 5, 8, P.rope);
    canvas.rect(17 + sway, 16 + link * 9, 3, 4, P.ropeDark, 180);
  }
  canvas.disc(18, 112, 6, P.rope);
  canvas.disc(18, 112, 3, P.ropeDark);

  return canvas;
}

function drawSaltStain() {
  // A faint salt bloom for the stonework.
  const canvas = new Canvas(64, 40);
  const random = createRandom(0x270f0d);

  for (let speck = 0; speck < 40; speck += 1) {
    const x = 4 + Math.floor(random() * 56);
    const y = 4 + Math.floor(random() * 32);
    canvas.rect(x, y, 1 + Math.floor(random() * 3), 1, P.saltWhite, 40 + Math.floor(random() * 50));
  }

  return canvas;
}

// ---------------------------------------------------------------------------
// Write the set
// ---------------------------------------------------------------------------

const assets = [
  ["tiles/tile-lighthouse-floor.png", drawFloorTile()],
  ["tiles/tile-lighthouse-wall.png", drawWallTile()],
  ["props/lh-dais.png", drawMechanismDais()],
  ["props/lh-crystal.png", drawCrystal()],
  ["props/lh-crystal-cradle.png", drawCrystalCradle()],
  ["props/lh-pedestal.png", drawPedestal()],
  ["props/lh-pedestal-top.png", drawPedestalTop()],
  ["props/lh-foundation-register.png", drawFoundationRegister()],
  ["props/lh-sealed-door.png", drawSealedDoor()],
  ["props/lh-exit-door.png", drawExitDoor()],
  ["props/lh-storage-barrel.png", drawStorageBarrel()],
  ["props/lh-rope-coil.png", drawRopeCoil()],
  ["props/lh-wall-lamp.png", drawWallLamp()],
  ["props/lh-hanging-rope.png", drawCoilRope()],
  ["props/lh-salt-stain.png", drawSaltStain()]
];

for (const [relative, canvas] of assets) {
  const target = resolve(OUT_ROOT, relative);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, encodePng(canvas));
  console.log(`wrote ${relative} (${canvas.width}x${canvas.height})`);
}

console.log(`\n${assets.length} assets written to ${OUT_ROOT}`);
