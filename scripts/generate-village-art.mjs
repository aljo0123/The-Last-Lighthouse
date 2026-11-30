// Generates the original pixel-art set for the Village exterior (Phase 3B).
//
// The set lives beside the other scene art in public/assets/art/{tiles,props}.
// Every pixel is drawn from scratch here so the set stays original,
// reproducible (all randomness comes from fixed LCG seeds) and inside the
// existing art pipeline. Nothing here is traced, scraped or AI-sourced.
//
// Usage: node scripts/generate-village-art.mjs
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const OUT_ROOT = resolve(process.cwd(), "public/assets/art");

// ---------------------------------------------------------------------------
// PNG encoder (8-bit RGBA, non-interlaced) — copied EXACTLY from the proven
// observatory generator (see ART_PIPELINE.md phase 2E lesson).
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
// Tiny pixel canvas (shared conventions)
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
// Shared palette — wind-scoured coastal village: salt grass, packed earth,
// bleached limewash, storm-grey masonry, weathered timber, sea glass.
// ---------------------------------------------------------------------------

const P = {
  // Grassland ramp.
  grassDeep: [52, 92, 62],
  grassDark: [68, 116, 76],
  grassMid: [88, 138, 88],
  grassLight: [112, 160, 100],
  grassPale: [142, 186, 118],
  // Salt-meadow highlights and dried stalks.
  sedge: [168, 176, 108],
  sedgeDark: [122, 132, 82],
  // Packed-earth path ramp.
  pathDeep: [108, 88, 60],
  pathDark: [128, 106, 74],
  pathMid: [148, 124, 88],
  pathLight: [172, 148, 108],
  pathPale: [196, 174, 132],
  pebble: [176, 160, 128],
  pebbleDark: [136, 118, 92],
  // Limewashed walls.
  washDeep: [148, 142, 124],
  washDark: [176, 170, 150],
  washMid: [204, 198, 176],
  washLight: [228, 222, 200],
  washPale: [244, 238, 218],
  // Storm-grey stone and slate.
  stoneDeep: [58, 62, 66],
  stoneDark: [76, 82, 88],
  stoneMid: [98, 106, 112],
  stoneLight: [124, 132, 138],
  stonePale: [152, 160, 164],
  // Weathered timber.
  woodDeep: [56, 40, 28],
  woodDark: [80, 58, 40],
  woodMid: [108, 80, 54],
  woodLight: [138, 106, 74],
  woodPale: [168, 134, 96],
  // Sea-worn details.
  ropeDark: [110, 94, 66],
  ropeLight: [148, 130, 94],
  verdigris: [70, 108, 96],
  rustDark: [116, 72, 40],
  rustLight: [156, 102, 58],
  waterDeep: [46, 84, 92],
  waterMid: [64, 110, 116],
  waterLight: [96, 148, 148],
  foam: [214, 230, 220],
  // Sky and glow.
  skyTop: [96, 128, 118],
  skyMid: [122, 158, 140],
  skyHorizon: [158, 190, 158],
  glowWarm: [232, 192, 120],
  glowDeep: [180, 130, 72],
  shadow: [26, 32, 26],
  ink: [20, 22, 20]
};

// ---------------------------------------------------------------------------
// Ground tiles
// ---------------------------------------------------------------------------

function drawGrassTile(variant) {
  // Coastal salt-grass turf. All three variants share the SAME base fill and
  // speckle density — they differ only in where the clumps/speckle land — so
  // overlaying one variant on another blends invisibly (no hard patch edges).
  const canvas = new Canvas(64, 64);
  const random = createRandom(0x0300 + variant * 0x101);

  canvas.rect(0, 0, 64, 64, P.grassMid);

  // Fine low-contrast speckle: same-hue ticks a single step apart in tone so
  // the turf reads as texture, not static. Wrapped in both axes.
  for (let tick = 0; tick < 340; tick += 1) {
    const x = Math.floor(random() * 64);
    const y = Math.floor(random() * 64);
    const tone = random() > 0.5 ? P.grassLight : P.grassDark;
    for (const ox of [-64, 0, 64]) {
      for (const oy of [-64, 0, 64]) {
        canvas.set(x + ox, y + oy, tone, 60);
      }
    }
  }

  // Blade clumps with seed heads (wrapped in both axes) — the readable
  // 'grass' signal sits on top of the quiet speckle base.
  for (let clump = 0; clump < 9; clump += 1) {
    const x = 5 + Math.floor(random() * 54);
    const y = 6 + Math.floor(random() * 54);
    for (const ox of [-64, 0, 64]) {
      for (const oy of [-64, 0, 64]) {
        canvas.line(x + ox, y + oy, x + ox - 2, y + oy - 4, P.sedgeDark, 170);
        canvas.line(x + ox + 1, y + oy, x + ox + 1, y + oy - 5, P.sedge, 180);
        canvas.line(x + ox + 2, y + oy, x + ox + 4, y + oy - 3, P.grassLight, 190);
      }
    }
  }

  // Sparse pale speckle for sparkle (wrapped in both axes).
  for (let speck = 0; speck < 18; speck += 1) {
    const x = Math.floor(random() * 64);
    const y = Math.floor(random() * 64);
    for (const ox of [-64, 0, 64]) {
      for (const oy of [-64, 0, 64]) {
        canvas.set(x + ox, y + oy, P.grassPale, 70);
      }
    }
  }

  return canvas;
}

function drawPathTile() {
  // Packed earth road, 64x88 so that at 2x tileScale one vertical repeat is
  // exactly the 176px road width — the grass fringe baked into the top and
  // bottom rows then lands precisely on the road edges and never reappears
  // mid-road as a dashed line.
  const canvas = new Canvas(64, 88);
  const random = createRandom(0x0309);

  canvas.rect(0, 0, 64, 88, P.pathMid);

  // Fine low-contrast speckle for the packed-earth tread (wrapped both axes).
  for (let tick = 0; tick < 420; tick += 1) {
    const x = Math.floor(random() * 64);
    const y = Math.floor(random() * 88);
    const tone = random() > 0.5 ? P.pathLight : P.pathDark;
    for (const ox of [-64, 0, 64]) {
      for (const oy of [-88, 0, 88]) {
        canvas.set(x + ox, y + oy, tone, 60);
      }
    }
  }

  // Grass fringe dithered into the top and bottom edges so the road melts
  // into the turf (wrapped horizontally).
  for (let x = 0; x < 64; x += 1) {
    const topReach = 2 + Math.floor(random() * 4);
    const bottomReach = 2 + Math.floor(random() * 4);
    for (let y = 0; y < topReach; y += 1) {
      canvas.set(x, y, y < topReach - 1 ? P.grassMid : P.grassDark, 190 - y * 34);
    }
    for (let y = 0; y < bottomReach; y += 1) {
      canvas.set(x, 87 - y, y < bottomReach - 1 ? P.grassMid : P.grassDark, 190 - y * 34);
    }
  }

  return canvas;
}

function drawPathEdgeTile() {
  // Shoulder fringe strip (64x16): transparent except the grass fringe along
  // the BOTTOM edge, so a strip laid just above a road edge has its grass
  // touching the road. flipY puts the fringe on the top edge for the far
  // shoulder; the transposed variant serves the vertical road.
  const canvas = new Canvas(64, 16);
  const random = createRandom(0x030a);

  for (let x = 0; x < 64; x += 1) {
    const reach = 5 + Math.floor(random() * 4);
    for (let y = 0; y < reach; y += 1) {
      // y counts up from the bottom edge of the canvas.
      const py = 15 - y;
      canvas.set(x, py, y < reach - 2 ? P.grassMid : P.grassDark, 235 - y * 22);
    }
  }

  return canvas;
}

function drawPathEdgeTileVertical() {
  // Transposed shoulder fringe: grass along the RIGHT edge, for the vertical
  // road's left shoulder; flipX mirrors it for the right shoulder.
  const source = drawPathEdgeTile();
  const canvas = new Canvas(source.height, source.width);
  for (let y = 0; y < source.height; y += 1) {
    for (let x = 0; x < source.width; x += 1) {
      const index = (y * source.width + x) * 4;
      canvas.set(x, y, [
        source.data[index],
        source.data[index + 1],
        source.data[index + 2]
      ], source.data[index + 3]);
    }
  }
  return canvas;
}

// The vertical road needs the same tread rotated 90° so its ruts run along
// the road, not across it. Drawn by transposing the horizontal canvas.
function drawPathTileVertical() {
  const source = drawPathTile();
  const canvas = new Canvas(source.height, source.width);
  for (let y = 0; y < source.height; y += 1) {
    for (let x = 0; x < source.width; x += 1) {
      const index = (y * source.width + x) * 4;
      canvas.set(y, x, [
        source.data[index],
        source.data[index + 1],
        source.data[index + 2]
      ], source.data[index + 3]);
    }
  }
  return canvas;
}

function drawTileSeamGrassPath() {
  // Hand-drawn corner blend where the path meets the grass, for underlays.
  const canvas = new Canvas(32, 32);
  const random = createRandom(0x030b);

  canvas.rect(0, 0, 32, 32, P.pathMid);
  for (let y = 0; y < 32; y += 2) {
    const reach = 3 + Math.floor(random() * 7);
    for (let x = 0; x < reach; x += 1) {
      canvas.set(x, y, x < reach - 3 ? P.grassMid : P.grassLight, 235 - x * 22);
    }
  }

  return canvas;
}

// ---------------------------------------------------------------------------
// Buildings — shared wall/roof panel painters
// ---------------------------------------------------------------------------

function paintLimewashWall(canvas, x, y, width, height, random) {
  canvas.rect(x, y, width, height, P.washMid);
  canvas.rect(x, y, width, 2, P.washLight, 220);
  canvas.rect(x, y + height - 2, width, 2, P.shadow, 160);
  canvas.rect(x, y, 2, height, P.washLight, 150);
  canvas.rect(x + width - 2, y, 2, height, P.shadow, 120);

  // Salt staining and limewash patches.
  for (let stain = 0; stain < 14; stain += 1) {
    const sx = x + 3 + Math.floor(random() * (width - 8));
    const sy = y + 3 + Math.floor(random() * (height - 8));
    canvas.rect(sx, sy, 2 + Math.floor(random() * 4), 1 + Math.floor(random() * 3), P.washDeep, 90);
  }
  for (let streak = 0; streak < 6; streak += 1) {
    const sx = x + 4 + Math.floor(random() * (width - 8));
    canvas.line(sx, y + 4, sx + 1, y + 10 + Math.floor(random() * (height - 14)), P.stonePale, 60);
  }
}

function paintTimberFrame(canvas, x, y, width, height, random) {
  // Dark corner posts, top rail and a diagonal brace.
  const post = P.woodDark;
  const postLight = P.woodMid;
  canvas.rect(x, y, 6, height, post);
  canvas.rect(x, y, 2, height, postLight, 200);
  canvas.rect(x + width - 6, y, 6, height, post);
  canvas.rect(x + width - 4, y, 2, height, P.shadow, 170);
  canvas.rect(x, y, width, 5, post);
  canvas.rect(x, y, width, 2, postLight, 200);

  // Diagonal brace on one side.
  const braceY = Math.floor(height * 0.55);
  canvas.line(x + 6, y + braceY, x + width - 6, y + braceY + 18, post, 235);
  canvas.line(x + 6, y + braceY + 3, x + width - 6, y + braceY + 21, P.woodDeep, 160);

  // Nail heads.
  for (let nail = 0; nail < 4; nail += 1) {
    canvas.set(x + 3, y + 8 + nail * Math.floor((height - 16) / 4), P.rustLight, 190);
  }
}

function paintSlateroof(canvas, x, y, width, height, random) {
  // Slate courses with lichen flecks and a pale ridge cap.
  canvas.rect(x, y, width, height, P.stoneDark);
  for (let row = 0; row < height; row += 6) {
    canvas.rect(x, y + row, width, 1, P.stoneLight, 170);
    canvas.rect(x, y + row + 5, width, 1, P.stoneDeep, 200);
    for (let column = 0; column < width; column += 8) {
      const offset = (row / 6) % 2 === 0 ? 0 : 4;
      canvas.line(x + column + offset, y + row, x + column + offset, y + row + 5, P.stoneDeep, 120);
    }
  }
  for (let lichen = 0; lichen < 10; lichen += 1) {
    const lx = x + 2 + Math.floor(random() * (width - 5));
    const ly = y + 2 + Math.floor(random() * (height - 5));
    canvas.disc(lx, ly, 1 + Math.floor(random() * 2), P.verdigris, 130);
  }
  // Ridge cap.
  canvas.rect(x - 2, y - 3, width + 4, 4, P.stoneMid);
  canvas.rect(x - 2, y - 3, width + 4, 1, P.stonePale, 190);
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

function drawHouseGable() {
  // Abandoned house: sagging limewash cottage with timber frame, thatched
  // slate roof, boarded window and dark doorway (the door anchor sits inside
  // the doorway at its drawn position).
  const canvas = new Canvas(420, 280);
  const random = createRandom(0x0321);

  // Ground shadow.
  canvas.ellipse(210, 268, 180, 8, P.shadow, 90);

  // Roof mass (triangular gable) drawn behind the wall top.
  for (let row = 0; row < 92; row += 1) {
    const inset = Math.floor((92 - row) * 1.35);
    canvas.rect(inset, row, 420 - inset * 2, 1, row % 7 === 0 ? P.stoneMid : P.stoneDark, row % 7 === 0 ? 255 : 235);
  }
  for (let lichen = 0; lichen < 18; lichen += 1) {
    const lx = 12 + Math.floor(random() * 380);
    const ly = 6 + Math.floor(random() * 82);
    canvas.disc(lx, ly, 1 + Math.floor(random() * 2), P.verdigris, 140);
  }
  // Ridge.
  canvas.rect(206, 0, 8, 4, P.stoneMid);

  // Wall with limewash + timber frame.
  paintLimewashWall(canvas, 10, 90, 400, 178, random);
  paintTimberFrame(canvas, 10, 90, 400, 178, random);

  // Sag: a broken roofline notch on the right.
  canvas.clear(330, 74, 30, 18);
  canvas.rect(330, 86, 30, 4, P.stoneDark);
  canvas.rect(330, 86, 30, 1, P.stoneMid, 160);

  // Doorway (dark, anchored at ~y 246 in art space).
  canvas.rect(186, 226, 44, 42, P.ink);
  canvas.rect(184, 222, 48, 5, P.woodDark);
  canvas.rect(184, 222, 48, 2, P.woodMid, 200);
  // Door frame boards.
  canvas.rect(182, 226, 4, 42, P.woodDark);
  canvas.rect(230, 226, 4, 42, P.woodDark);

  // Boarded window left of the door.
  canvas.rect(96, 150, 52, 40, P.ink);
  canvas.rect(92, 146, 60, 5, P.woodDark);
  for (let board = 0; board < 3; board += 1) {
    canvas.rect(94 + board * 18, 152, 14, 36, P.woodMid, 240);
    canvas.rect(94 + board * 18, 152, 2, 36, P.woodPale, 150);
    canvas.set(96 + board * 18, 154, P.rustLight, 200);
  }

  // Small round window right of the door.
  canvas.disc(318, 168, 16, P.ink);
  canvas.ring(318, 168, 16, 3, P.woodDark);
  canvas.line(304, 160, 332, 176, P.woodMid, 220);
  canvas.line(304, 176, 332, 160, P.woodMid, 220);

  // Missing render patch revealing stone.
  canvas.rect(252, 120, 34, 26, P.stoneDark);
  canvas.rect(252, 120, 34, 3, P.stoneMid, 200);
  canvas.rect(262, 128, 12, 2, P.stoneDeep, 200);

  // Moss skirt along the wall base.
  for (let x = 10; x < 406; x += 6) {
    const h = 3 + Math.floor(random() * 5);
    canvas.rect(x, 268 - h, 4, h, P.grassDark, 210);
    canvas.set(x + 2, 268 - h - 1, P.grassLight, 180);
  }

  return canvas;
}

function drawTownHallExterior() {
  // Old Town Hall: proud stone civic building, slate roof, arched door,
  // lintel window row (the door anchor sits inside the arched doorway).
  const canvas = new Canvas(450, 300);
  const random = createRandom(0x0322);

  canvas.ellipse(225, 292, 196, 9, P.shadow, 90);

  // Ashlar wall.
  paintLimewashWall(canvas, 8, 78, 434, 214, random);
  // Stone blocks over the limewash.
  for (let row = 0; row < 5; row += 1) {
    const y = 82 + row * 42;
    canvas.rect(8, y, 434, 1, P.stonePale, 70);
    for (let column = 0; column < 9; column += 1) {
      const offset = row % 2 === 0 ? 0 : 22;
      canvas.line(8 + column * 48 + offset, y, 8 + column * 48 + offset, y + 40, P.washDeep, 110);
    }
  }

  // Pitched slate roof with gable ends.
  for (let row = 0; row < 76; row += 1) {
    const inset = Math.floor((76 - row) * 1.2);
    canvas.rect(inset, row, 450 - inset * 2, 1, row % 6 === 0 ? P.stoneLight : P.stoneDark);
  }
  canvas.rect(6, 70, 438, 4, P.stoneMid);
  canvas.rect(6, 70, 438, 1, P.stonePale, 170);

  // Cornice between roof and wall.
  canvas.rect(8, 74, 434, 6, P.stoneMid);
  canvas.rect(8, 74, 434, 2, P.stonePale, 200);

  // Arched doorway (anchor ~x225, y251).
  canvas.rect(192, 216, 66, 78, P.ink);
  canvas.ring(225, 216, 33, 14, P.ink);
  canvas.ring(225, 216, 40, 8, P.stoneMid);
  canvas.ring(225, 216, 40, 2, P.stonePale, 180);
  canvas.rect(190, 286, 70, 8, P.stoneDark);
  canvas.rect(190, 286, 70, 2, P.stoneLight, 170);
  // Iron door studs.
  for (let stud = 0; stud < 6; stud += 1) {
    canvas.set(206 + (stud % 3) * 18, 234 + Math.floor(stud / 3) * 26, P.stoneLight, 200);
  }

  // Lintel window row above the door, plus flanking sash windows.
  const windows = [[52, 120], [122, 120], [282, 120], [352, 120], [52, 200], [352, 200]];
  windows.forEach(([wx, wy]) => {
    canvas.rect(wx, wy, 46, 34, P.waterDeep);
    canvas.rect(wx, wy, 46, 3, P.stoneMid);
    canvas.rect(wx, wy, 46, 34, P.waterDeep);
    canvas.rect(wx + 21, wy, 4, 34, P.stoneDark, 220);
    canvas.rect(wx, wy + 15, 46, 4, P.stoneDark, 220);
    canvas.rect(wx - 3, wy - 4, 52, 5, P.stoneMid);
    canvas.rect(wx - 3, wy + 34, 52, 4, P.stoneDark);
    // Moonlit glint.
    canvas.rect(wx + 5, wy + 4, 10, 8, P.waterLight, 120);
  });

  // Civic crest between upper windows.
  canvas.rect(206, 108, 38, 30, P.stoneMid);
  canvas.outline(206, 108, 38, 30, P.stoneDeep);
  canvas.line(215, 128, 225, 114, P.glowWarm, 200);
  canvas.line(225, 114, 235, 128, P.glowWarm, 200);
  canvas.rect(222, 128, 6, 6, P.stonePale, 150);

  // Steps down to the path.
  canvas.rect(186, 292, 78, 5, P.stoneMid);
  canvas.rect(186, 292, 78, 1, P.stonePale, 190);

  return canvas;
}

function drawRadioStationBuilding() {
  // Radio Station: squat concrete-and-brick transmitter building with a
  // lattice mast on the roof and a serviced door (anchor at drawn doorway).
  const canvas = new Canvas(420, 280);
  const random = createRandom(0x0323);

  canvas.ellipse(210, 270, 176, 8, P.shadow, 90);

  // Flat roof slab.
  canvas.rect(12, 44, 396, 14, P.stoneDeep);
  canvas.rect(12, 44, 396, 3, P.stoneMid, 200);
  // Wall: pale concrete with a brick base course.
  canvas.rect(8, 58, 404, 200, P.washDark);
  canvas.rect(8, 58, 404, 2, P.washMid, 220);
  canvas.rect(8, 58, 2, 200, P.washMid, 160);
  canvas.rect(410, 58, 2, 200, P.shadow, 140);
  for (let row = 0; row < 5; row += 1) {
    const y = 216 + row * 9;
    for (let column = 0; column < 26; column += 1) {
      const offset = row % 2 === 0 ? 0 : 8;
      canvas.rect(10 + column * 16 + offset, y, 14, 7, P.rustDark, 170);
      canvas.rect(10 + column * 16 + offset, y, 14, 1, P.rustLight, 120);
    }
  }

  // Rain streaks and rust bleed under the roofline.
  for (let streak = 0; streak < 10; streak += 1) {
    const sx = 20 + Math.floor(random() * 370);
    canvas.line(sx, 58, sx, 80 + Math.floor(random() * 40), P.stonePale, 70);
  }
  canvas.rect(120, 58, 60, 4, P.rustDark, 140);

  // Doorway (anchor x208, y247).
  canvas.rect(180, 206, 56, 52, P.ink);
  canvas.rect(176, 202, 64, 5, P.stoneDark);
  canvas.rect(176, 202, 64, 2, P.stoneLight, 200);
  canvas.rect(180, 206, 56, 52, P.ink);
  // Wire-reinforced glass panel in the door.
  canvas.rect(196, 216, 24, 20, P.waterDeep);
  canvas.line(196, 222, 220, 230, P.stonePale, 120);
  canvas.line(196, 230, 220, 224, P.stonePale, 120);

  // Frogged service window with shutter.
  canvas.rect(268, 120, 54, 40, P.stoneDark);
  canvas.rect(272, 124, 46, 32, P.waterDeep);
  canvas.rect(272, 124, 46, 32, P.waterDeep);
  canvas.line(272, 140, 318, 140, P.stoneDark, 200);
  canvas.rect(266, 116, 58, 5, P.stoneMid);

  // Vent louvres.
  canvas.rect(60, 120, 48, 44, P.stoneDeep);
  for (let louvre = 0; louvre < 5; louvre += 1) {
    canvas.rect(62, 124 + louvre * 8, 44, 4, P.stoneDark);
    canvas.rect(62, 124 + louvre * 8, 44, 1, P.stoneLight, 150);
  }

  // Roof lattice mast.
  for (let segment = 0; segment < 5; segment += 1) {
    const y = 44 - segment * 9;
    canvas.rect(196, y - 9, 4, 9, [70, 76, 80]);
    canvas.rect(220, y - 9, 4, 9, P.woodDark);
    canvas.line(196, y, 224, y - 9, P.woodMid, 220);
    canvas.line(224, y, 196, y - 9, P.woodMid, 220);
  }
  canvas.line(224, 0, 232, 6, P.rustDark, 230);
  canvas.set(232, 6, P.glowWarm, 230);

  return canvas;
}



function drawLighthouseExteriorArt() {
  // Coastal lighthouse on its rocky shelf: painted tower with gallery, lamp
  // room with lit lens, keeper's store lean-to and a stone stair to the door.
  // Ground contact sits at ~466/580 of the canvas height (matching the
  // VILLAGE_ART_GROUND anchor).
  const canvas = new Canvas(460, 580);
  const random = createRandom(0x0324);

  // Rocky shelf.
  canvas.ellipse(230, 470, 200, 60, P.stoneDark);
  canvas.ellipse(230, 456, 176, 46, P.stoneMid);
  canvas.ellipse(230, 444, 140, 34, P.stoneLight, 230);
  for (let crack = 0; crack < 16; crack += 1) {
    const cx = 60 + Math.floor(random() * 340);
    const cy = 440 + Math.floor(random() * 60);
    canvas.line(cx, cy, cx + 8 + Math.floor(random() * 16), cy + 3, P.stoneDeep, 180);
  }
  for (let barnacle = 0; barnacle < 24; barnacle += 1) {
    const bx = 50 + Math.floor(random() * 360);
    const by = 450 + Math.floor(random() * 56);
    canvas.set(bx, by, P.stonePale, 190);
  }

  // Sea beyond the shelf.
  canvas.rect(0, 508, 460, 72, P.waterDeep);
  for (let wave = 0; wave < 26; wave += 1) {
    const wx = Math.floor(random() * 440);
    const wy = 514 + Math.floor(random() * 60);
    canvas.line(wx, wy, wx + 10 + Math.floor(random() * 18), wy, P.waterMid, 170);
  }
  for (let foam = 0; foam < 10; foam += 1) {
    const fx = Math.floor(random() * 420);
    canvas.line(fx, 512, fx + 14 + Math.floor(random() * 20), 512, P.foam, 160);
  }

  // Tapered tower: painted bands, salt-bleached above the waterline.
  const topY = 96;
  const baseY = 470;
  for (let y = topY; y < baseY; y += 1) {
    const t = (y - topY) / (baseY - topY);
    const halfWidth = 44 + t * 36;
    const cx = 230;
    const band = Math.floor((y - topY) / 46) % 2 === 0;
    const color = band ? P.washPale : P.washMid;
    canvas.rect(cx - halfWidth, y, halfWidth * 2, 1, color);
    // Shading: dark right edge, lit left edge.
    canvas.rect(cx + halfWidth - 5, y, 5, 1, P.stonePale, 90 + Math.floor(t * 60));
    canvas.rect(cx - halfWidth, y, 4, 1, P.washLight, 150);
    // Mortar joints per band.
    if ((y - topY) % 46 === 45) {
      canvas.rect(cx - halfWidth, y, halfWidth * 2, 1, P.stonePale, 110);
    }
  }

  // Salt streaks down the tower.
  for (let streak = 0; streak < 14; streak += 1) {
    const sx = 190 + Math.floor(random() * 80);
    const sy = topY + 40 + Math.floor(random() * 240);
    canvas.line(sx, sy, sx + 1, sy + 12 + Math.floor(random() * 20), P.stonePale, 80);
  }

  // Doorway with a stone stair.
  canvas.rect(206, 408, 48, 62, P.ink);
  canvas.rect(202, 404, 56, 6, P.woodDark);
  canvas.rect(202, 404, 56, 2, P.woodMid, 210);
  for (let step = 0; step < 4; step += 1) {
    canvas.rect(196 + step * 4, 470 + step * 8, 68 - step * 8, 6, P.stoneMid);
    canvas.rect(196 + step * 4, 470 + step * 8, 68 - step * 8, 1, P.stonePale, 170);
  }

  // Small seaward window.
  canvas.rect(196, 300, 20, 26, P.waterDeep);
  canvas.rect(193, 296, 26, 5, P.stoneMid);
  canvas.rect(196, 300, 20, 26, P.waterDeep);
  canvas.line(196, 310, 216, 310, P.stoneDark, 180);

  // Gallery: iron railing ring on a corbelled band.
  canvas.rect(186, 88, 88, 10, P.stoneDark);
  canvas.rect(186, 88, 88, 2, P.stoneLight, 200);
  for (let post = 0; post < 9; post += 1) {
    canvas.rect(188 + post * 10, 68, 2, 20, P.woodDark);
  }
  canvas.rect(184, 64, 92, 3, P.woodDark);
  canvas.rect(184, 64, 92, 1, P.rustLight, 170);

  // Lamp room: glazed ring and dark dome with finial.
  canvas.rect(202, 30, 56, 34, P.waterDeep);
  for (let pane = 0; pane < 4; pane += 1) {
    canvas.line(206 + pane * 13, 30, 206 + pane * 13, 64, P.stoneDeep, 200);
  }
  canvas.disc(230, 30, 30, P.stoneDark);
  canvas.disc(230, 26, 26, P.stoneMid);
  canvas.rect(226, 0, 8, 8, P.stoneMid);
  canvas.disc(230, 2, 3, P.stonePale);

  // The lamp itself: warm core inside the glazing.
  canvas.disc(230, 48, 12, P.glowWarm, 235);
  canvas.disc(230, 48, 7, [255, 236, 180], 240);
  canvas.set(230, 48, [255, 250, 226]);

  // Keeper's store lean-to against the tower's right side.
  canvas.rect(268, 396, 96, 74, P.woodDark);
  canvas.rect(268, 396, 96, 3, P.woodMid, 200);
  // Sloped plank roof.
  for (let plank = 0; plank < 8; plank += 1) {
    canvas.line(268 + plank * 13, 396, 268 + plank * 13 + 6, 378, P.stoneDark);
    canvas.line(269 + plank * 13, 396, 275 + plank * 13, 380, P.stoneMid, 180);
  }
  // Crates and a barrel by the lean-to.
  canvas.rect(282, 428, 24, 20, P.woodMid);
  canvas.outline(282, 428, 24, 20, P.woodDeep);
  canvas.line(282, 436, 306, 436, P.woodDeep, 200);
  canvas.disc(338, 444, 11, P.woodDark);
  canvas.disc(338, 444, 7, P.rustDark, 160);

  // Gulls circling the tower.
  canvas.line(120, 150, 128, 146, P.ink, 190);
  canvas.line(128, 146, 136, 150, P.ink, 190);
  canvas.line(330, 120, 338, 116, P.ink, 170);
  canvas.line(338, 116, 346, 120, P.ink, 170);

  return canvas;
}

function drawTreeCanopy(variant) {
  // Wind-shaped coastal tree canopies. variant 0 oak, 1 pine, 2 willow.
  const sizes = [[132, 148], [132, 148], [132, 148]];
  const [width, height] = sizes[variant];
  const canvas = new Canvas(width, height);
  const random = createRandom(0x0330 + variant * 7);

  const trunkX = 66;
  const groundY = 140;

  // Trunk with root flare.
  canvas.rect(trunkX - 7, 96, 14, groundY - 96, P.woodDark);
  canvas.rect(trunkX - 7, 96, 4, groundY - 96, P.woodMid, 200);
  canvas.line(trunkX - 9, groundY, trunkX - 3, 110, P.woodDeep, 220);
  canvas.line(trunkX + 9, groundY, trunkX + 3, 112, P.woodDeep, 220);
  // Boughs.
  canvas.line(trunkX, 110, trunkX - 30, 84, P.woodDark);
  canvas.line(trunkX, 118, trunkX + 30, 88, P.woodDark);

  if (variant === 1) {
    // Pine: stacked conic tiers.
    for (let tier = 0; tier < 4; tier += 1) {
      const topY = 18 + tier * 30;
      const half = 16 + tier * 15;
      for (let row = 0; row < 34; row += 1) {
        const inset = Math.floor((34 - row) * (half / 34));
        canvas.rect(trunkX - half + inset, topY + row, (half - inset) * 2, 1, tier % 2 === 0 ? P.grassDark : P.grassMid);
      }
      canvas.line(trunkX - half + 4, topY + 30, trunkX - half + 14, topY + 34, P.grassDeep, 180);
    }
  } else {
    // Oak / willow: clustered foliage blobs.
    const blobs = variant === 2
      ? [[66, 40, 34], [34, 60, 26], [100, 58, 26], [52, 78, 22], [84, 76, 22], [66, 92, 20]]
      : [[66, 44, 38], [32, 66, 28], [100, 64, 28], [50, 86, 24], [86, 84, 24]];
    blobs.forEach(([cx, cy, r], index) => {
      canvas.disc(cx, cy, r, index % 2 === 0 ? P.grassDark : P.grassMid);
      canvas.disc(cx - r / 3, cy - r / 3, r / 2.4, P.grassLight, 190);
      canvas.disc(cx - r / 2, cy - r / 2, r / 4, P.grassPale, 140);
    });
    if (variant === 2) {
      // Willow streamers.
      for (let strand = 0; strand < 8; strand += 1) {
        const sx = 30 + strand * 10;
        canvas.line(sx, 84 + Math.floor(random() * 12), sx - 4 + Math.floor(random() * 8), 128, P.grassDark, 220);
        canvas.line(sx + 1, 88 + Math.floor(random() * 12), sx + Math.floor(random() * 6) - 2, 132, P.grassMid, 170);
      }
    }
  }

  // Wind-scoured highlights on the windward side (left).
  for (let glint = 0; glint < 26; glint += 1) {
    const gx = 24 + Math.floor(random() * 40);
    const gy = 30 + Math.floor(random() * 90);
    canvas.set(gx, gy, P.grassPale, 170);
  }

  // Ground shadow.
  canvas.ellipse(66, groundY + 2, 40, 6, P.shadow, 110);

  return canvas;
}

function drawUndergrowthClump() {
  // Salt-grass and bracken clump with a few pale wildflowers.
  const canvas = new Canvas(50, 38);
  const random = createRandom(0x0334);

  canvas.ellipse(25, 34, 18, 4, P.shadow, 90);
  for (let blade = 0; blade < 16; blade += 1) {
    const bx = 6 + Math.floor(random() * 38);
    const top = 10 + Math.floor(random() * 14);
    canvas.line(bx, 34, bx + Math.floor(random() * 7) - 3, top, random() > 0.4 ? P.grassDark : P.sedgeDark, 240);
    if (random() > 0.75) {
      canvas.set(bx, top, P.sedge, 230);
    }
  }
  // Wildflowers — sparse and small so scattered tufts do not blanket the
  // map in white specks.
  if (random() > 0.45) {
    canvas.disc(14, 16, 1, P.washPale, 190);
  }
  if (random() > 0.55) {
    canvas.disc(36, 20, 1, P.sedge, 190);
  }

  return canvas;
}

function drawShoreRock() {
  // Wave-smoothed boulder with barnacle speckle and a wet base.
  const canvas = new Canvas(46, 32);
  const random = createRandom(0x0335);

  canvas.ellipse(23, 20, 20, 11, P.stoneMid);
  canvas.ellipse(20, 17, 14, 8, P.stoneLight, 230);
  canvas.ellipse(17, 15, 7, 4, P.stonePale, 170);
  canvas.ellipse(23, 27, 19, 4, P.stoneDeep, 200);
  for (let speck = 0; speck < 14; speck += 1) {
    const sx = 8 + Math.floor(random() * 30);
    const sy = 12 + Math.floor(random() * 12);
    canvas.set(sx, sy, P.stonePale, 180);
  }
  // Barnacle cluster.
  canvas.disc(30, 16, 2, P.washPale, 190);
  canvas.disc(33, 19, 1, P.washPale, 170);
  canvas.disc(12, 20, 1, P.washPale, 150);

  return canvas;
}

function drawDriftwood() {
  // Bleached driftwood branch.
  const canvas = new Canvas(56, 22);
  const random = createRandom(0x0336);

  canvas.line(6, 14, 48, 10, P.washDark);
  canvas.line(6, 15, 48, 11, P.washDeep, 200);
  canvas.line(18, 13, 26, 5, P.washDark, 220);
  canvas.line(34, 11, 40, 6, P.washDark, 200);
  canvas.ellipse(27, 19, 20, 3, P.shadow, 90);
  for (let grain = 0; grain < 8; grain += 1) {
    const gx = 10 + Math.floor(random() * 36);
    canvas.line(gx, 12 + Math.floor(random() * 3), gx + 5, 11 + Math.floor(random() * 3), P.washDeep, 120);
  }

  return canvas;
}

function drawFenceRun() {
  // Weathered post-and-rail fence segment (links up seamlessly when tiled).
  const canvas = new Canvas(96, 64);
  const random = createRandom(0x0337);

  canvas.ellipse(48, 62, 44, 3, P.shadow, 80);

  // Two posts with nail detail.
  canvas.rect(14, 14, 8, 48, P.woodDark);
  canvas.rect(14, 14, 3, 48, P.woodMid, 210);
  canvas.rect(74, 10, 8, 52, P.woodDark);
  canvas.rect(74, 10, 3, 52, P.woodMid, 210);
  canvas.set(17, 20, P.rustLight, 200);
  canvas.set(77, 18, P.rustLight, 200);

  // Two rails.
  canvas.rect(0, 22, 96, 5, P.woodMid);
  canvas.rect(0, 22, 96, 1, P.woodLight, 190);
  canvas.rect(0, 40, 96, 5, P.woodMid);
  canvas.rect(0, 40, 96, 1, P.woodLight, 170);
  // Weathering flecks.
  for (let fleck = 0; fleck < 12; fleck += 1) {
    const fx = Math.floor(random() * 94);
    const fy = random() > 0.5 ? 23 + Math.floor(random() * 3) : 41 + Math.floor(random() * 3);
    canvas.set(fx, fy, P.woodDeep, 170);
  }

  return canvas;
}

function drawSignpostArt() {
  // Roadsign post with a shaped board and hanging bracket lantern.
  const canvas = new Canvas(72, 96);
  const random = createRandom(0x0338);

  canvas.ellipse(36, 92, 22, 4, P.shadow, 100);

  canvas.rect(32, 10, 8, 82, P.woodDark);
  canvas.rect(32, 10, 3, 82, P.woodMid, 220);
  canvas.set(35, 22, P.rustLight, 190);

  // Pointed sign board.
  for (let row = 0; row < 30; row += 1) {
    const inset = row < 8 ? 8 - row : 0;
    canvas.rect(8 + inset, 18 + row, 56 - inset * 2, 1, P.woodMid);
  }
  canvas.rect(8, 46, 56, 3, P.woodDeep, 200);
  canvas.rect(8, 18, 56, 2, P.woodLight, 170);
  // Carved arrow.
  canvas.line(20, 32, 48, 32, P.woodDeep, 220);
  canvas.line(48, 32, 42, 27, P.woodDeep, 220);
  canvas.line(48, 32, 42, 37, P.woodDeep, 220);

  // Hanging bracket lantern (unlit).
  canvas.line(40, 10, 58, 12, P.woodDark);
  canvas.rect(54, 14, 8, 10, P.stoneDeep);
  canvas.rect(55, 15, 6, 8, P.waterDeep);
  canvas.rect(53, 13, 10, 2, P.stoneDark);

  return canvas;
}

function drawBarrelProp() {
  // Salt-stained barrel with iron hoops.
  const canvas = new Canvas(40, 48);

  canvas.ellipse(20, 45, 15, 3, P.shadow, 100);
  canvas.rect(6, 8, 28, 36, P.woodMid);
  canvas.rect(6, 8, 4, 36, P.woodLight, 200);
  canvas.rect(30, 8, 4, 36, P.woodDeep, 220);
  canvas.rect(6, 12, 28, 3, P.rustDark);
  canvas.rect(6, 36, 28, 3, P.rustDark);
  canvas.rect(6, 12, 28, 1, P.rustLight, 160);
  canvas.rect(6, 36, 28, 1, P.rustLight, 120);
  for (let plank = 0; plank < 4; plank += 1) {
    canvas.line(10 + plank * 7, 8, 10 + plank * 7, 44, P.woodDeep, 150);
  }
  canvas.ellipse(20, 9, 13, 3, P.woodDark);
  canvas.ellipse(20, 9, 9, 2, P.woodDeep, 200);

  return canvas;
}

function drawCrateProp() {
  // Fish-crate with slats and rope handle.
  const canvas = new Canvas(44, 40);

  canvas.ellipse(22, 38, 18, 3, P.shadow, 100);
  canvas.rect(5, 8, 34, 28, P.woodMid);
  canvas.rect(5, 8, 34, 2, P.woodLight, 200);
  canvas.outline(5, 8, 34, 28, P.woodDeep);
  for (let slat = 0; slat < 3; slat += 1) {
    canvas.rect(8, 12 + slat * 8, 28, 4, P.woodLight, 120);
  }
  canvas.rect(5, 20, 34, 3, P.woodDeep, 180);
  // Rope handle.
  canvas.line(14, 8, 16, 3, P.ropeDark);
  canvas.line(30, 8, 28, 3, P.ropeDark);
  canvas.line(16, 3, 28, 3, P.ropeLight);

  return canvas;
}

function drawCoilRope() {
  // Coiled mooring rope.
  const canvas = new Canvas(36, 24);

  canvas.ellipse(18, 20, 15, 3, P.shadow, 90);
  canvas.ring(18, 13, 9, 4, P.ropeDark);
  canvas.ring(18, 13, 5, 3, P.ropeLight, 220);
  canvas.ring(18, 13, 2, 2, P.ropeDark, 200);
  for (let strand = 0; strand < 10; strand += 1) {
    const angle = strand / 10 * Math.PI * 2;
    canvas.set(18 + Math.cos(angle) * 7, 13 + Math.sin(angle) * 4, P.ropeLight, 170);
  }

  return canvas;
}

function drawBuoyProp() {
  // Striped fishing buoy.
  const canvas = new Canvas(28, 40);

  canvas.ellipse(14, 37, 10, 3, P.shadow, 90);
  canvas.disc(14, 20, 13, P.rustDark);
  canvas.disc(11, 17, 7, P.rustLight, 200);
  canvas.rect(1, 20, 26, 5, P.washPale);
  canvas.rect(1, 20, 26, 1, P.washLight, 180);
  canvas.rect(9, 5, 10, 4, P.ropeDark);
  canvas.line(13, 5, 13, 0, P.ropeDark);
  canvas.line(17, 5, 17, 1, P.ropeDark);
  canvas.set(14, 0, P.ropeLight, 200);

  return canvas;
}

function drawTidalPuddle() {
  // Shallow tidal puddle with foam edge (decorative overlay).
  const canvas = new Canvas(64, 28);
  const random = createRandom(0x0339);

  canvas.ellipse(32, 14, 28, 9, P.waterDeep, 200);
  canvas.ellipse(30, 13, 22, 6, P.waterMid, 190);
  canvas.ellipse(27, 12, 12, 3, P.waterLight, 160);
  for (let foam = 0; foam < 9; foam += 1) {
    const fx = 8 + Math.floor(random() * 48);
    const fy = 6 + Math.floor(random() * 16);
    canvas.set(fx, fy, P.foam, 140);
  }

  return canvas;
}

function drawMossStone() {
  // Low moss-capped wall stone.
  const canvas = new Canvas(40, 28);
  const random = createRandom(0x033a);

  canvas.ellipse(20, 18, 17, 9, P.stoneMid);
  canvas.ellipse(18, 15, 12, 6, P.stoneLight, 220);
  canvas.ellipse(20, 25, 17, 3, P.stoneDeep, 200);
  canvas.ellipse(16, 10, 10, 4, P.grassDark, 220);
  canvas.ellipse(14, 9, 5, 2, P.grassMid, 200);
  for (let speck = 0; speck < 8; speck += 1) {
    canvas.set(8 + Math.floor(random() * 24), 14 + Math.floor(random() * 8), P.stoneDeep, 150);
  }

  return canvas;
}

function drawGullFlock() {
  // Distant gulls (overlay strip, animated by drift in scene code optional).
  const canvas = new Canvas(96, 32);

  const gulls = [[14, 10], [40, 6], [66, 14], [84, 8]];
  gulls.forEach(([x, y]) => {
    canvas.line(x, y, x + 5, y - 3, P.ink, 170);
    canvas.line(x + 5, y - 3, x + 10, y, P.ink, 170);
  });

  return canvas;
}

function drawWheelbarrow() {
  // Rusty wheelbarrow with a spilling load of shingle.
  const canvas = new Canvas(64, 40);
  const random = createRandom(0x033b);

  canvas.ellipse(32, 37, 24, 3, P.shadow, 100);

  // Tray.
  canvas.line(8, 14, 20, 30, P.stoneMid);
  canvas.line(8, 14, 52, 14, P.stoneMid);
  canvas.line(52, 14, 40, 30, P.stoneMid);
  for (let t = 0; t <= 12; t += 1) {
    const tt = t / 12;
    canvas.line(8 + 12 * tt, 14 + 16 * tt, 52 - 12 * tt, 14 + 16 * tt, P.stoneMid, 235);
  }
  canvas.line(8, 14, 52, 14, P.stoneLight, 200);
  // Shingle load.
  canvas.ellipse(30, 15, 12, 4, P.pebble, 220);
  for (let grain = 0; grain < 10; grain += 1) {
    canvas.set(20 + Math.floor(random() * 20), 12 + Math.floor(random() * 5), P.pebbleDark, 190);
  }
  // Wheel, handles.
  canvas.disc(16, 33, 5, P.woodDark);
  canvas.disc(16, 33, 2, P.rustDark);
  canvas.line(40, 30, 58, 22, P.woodMid);
  canvas.line(41, 31, 59, 23, P.woodDeep, 160);

  return canvas;
}

function drawNoticeBoard() {
  // Village notice board on two posts, salt-worn papers pinned to it.
  const canvas = new Canvas(72, 84);
  const random = createRandom(0x033c);

  canvas.ellipse(36, 81, 26, 4, P.shadow, 90);

  canvas.rect(14, 30, 6, 50, P.woodDark);
  canvas.rect(52, 30, 6, 50, P.woodDark);
  canvas.rect(8, 12, 56, 26, P.woodMid);
  canvas.outline(8, 12, 56, 26, P.woodDeep);
  canvas.rect(11, 15, 50, 20, P.woodDeep);
  // Pinned papers.
  canvas.rect(15, 18, 12, 14, [206, 192, 156]);
  canvas.rect(30, 19, 11, 12, P.washPale, 230);
  canvas.rect(44, 18, 12, 15, P.washMid, 220);
  canvas.line(17, 22, 24, 22, P.ink, 150);
  canvas.line(17, 25, 23, 25, P.ink, 120);
  canvas.set(20, 19, P.rustLight, 200);
  canvas.set(50, 19, P.rustLight, 190);
  // Slight salt weathering on the frame.
  for (let fleck = 0; fleck < 8; fleck += 1) {
    canvas.set(9 + Math.floor(random() * 54), 13 + Math.floor(random() * 24), P.washDeep, 140);
  }

  return canvas;
}



// ---------------------------------------------------------------------------
// Write the set
// ---------------------------------------------------------------------------

const assets = [
  ["tiles/tile-village-grass-a.png", drawGrassTile(0)],
  ["tiles/tile-village-grass-b.png", drawGrassTile(1)],
  ["tiles/tile-village-grass-c.png", drawGrassTile(2)],
  ["tiles/tile-village-path.png", drawPathTile()],
  ["tiles/tile-village-path-v.png", drawPathTileVertical()],
  ["tiles/tile-village-path-edge.png", drawPathEdgeTile()],
  ["tiles/tile-village-path-edge-v.png", drawPathEdgeTileVertical()],
  ["tiles/tile-village-path-corner.png", drawTileSeamGrassPath()],
  ["props/vi-house-abandoned.png", drawHouseGable()],
  ["props/vi-town-hall.png", drawTownHallExterior()],
  ["props/vi-radio-station.png", drawRadioStationBuilding()],
  ["props/vi-lighthouse.png", drawLighthouseExteriorArt()],
  ["props/vi-tree-oak.png", drawTreeCanopy(0)],
  ["props/vi-tree-pine.png", drawTreeCanopy(1)],
  ["props/vi-tree-willow.png", drawTreeCanopy(2)],
  ["props/vi-undergrowth.png", drawUndergrowthClump()],
  ["props/vi-shore-rock.png", drawShoreRock()],
  ["props/vi-driftwood.png", drawDriftwood()],
  ["props/vi-fence-run.png", drawFenceRun()],
  ["props/vi-signpost.png", drawSignpostArt()],
  ["props/vi-barrel.png", drawBarrelProp()],
  ["props/vi-crate.png", drawCrateProp()],
  ["props/vi-rope-coil.png", drawCoilRope()],
  ["props/vi-buoy.png", drawBuoyProp()],
  ["props/vi-tidal-puddle.png", drawTidalPuddle()],
  ["props/vi-moss-stone.png", drawMossStone()],
  ["props/vi-gulls.png", drawGullFlock()],
  ["props/vi-wheelbarrow.png", drawWheelbarrow()],
  ["props/vi-notice-board.png", drawNoticeBoard()]
];

for (const [relative, canvas] of assets) {
  const target = resolve(OUT_ROOT, relative);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, encodePng(canvas));
  console.log(`wrote ${relative} (${canvas.width}x${canvas.height})`);
}

console.log(`\n${assets.length} assets written to ${OUT_ROOT}`);
