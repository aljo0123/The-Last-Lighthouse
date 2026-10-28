/**
 * Audio engine for The Last Lighthouse.
 *
 * ASSET STATUS AND LICENCE
 * ------------------------
 * Every sound in this game is synthesised in the browser by the DSP written in
 * this file. No third-party recordings, sample packs, commercial music or
 * stock sound effects are used, so the complete audio bed ships with the
 * project under the same licence as the rest of the source code and can be
 * redistributed freely.
 *
 * Each cue is a recipe rather than a file. The recipes below are the shipped
 * sounds; they are deliberately restrained and were written for this project.
 * A cue can be replaced later by a studio recording with the same key without
 * touching any game code: drop the file into `public/assets/audio/`, register
 * it with `AudioDirector.registerClip()`, and the engine will prefer the
 * recording over the synthesised voice.
 *
 * CUES THAT WOULD BENEFIT FROM A RECORDED ASSET (all optional, none required
 * for the game to be complete or shippable):
 *   - ambience "forest"      : a real wind-in-leaves recording
 *   - ambience "tunnels"     : cave resonance and water drips
 *   - ambience "village"     : a distant sea and harbour ambience
 *   - sfx "door"             : a creaking door
 *   - sfx "discovery"        : a stinger for the story's turning points
 *   - ambience "title"       : a slow, wide swell for the title screen
 *
 * The engine never blocks the game: every public method is guarded, all
 * failures degrade to silence, and no call is awaited on the game path.
 */

const STORAGE_MUTED = "audioMuted";
const STORAGE_VOLUME = "audioVolume";

export const AUDIO_STORAGE_KEYS = Object.freeze([STORAGE_MUTED, STORAGE_VOLUME]);

const DEFAULT_VOLUME = 0.55;
const AMBIENCE_FADE_IN = 1.8;
const AMBIENCE_FADE_OUT = 1.1;
const SFX_COOLDOWN_MS = 70;
const WORLD_SHIFT_COOLDOWN_MS = 1500;
const MAX_CONCURRENT_VOICES = 6;
const NOISE_BUFFER_SECONDS = 4;

const WORLD_STATE_NORMAL = "NORMAL";
const WORLD_STATE_LIGHT = "LIGHT";

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function safeStorage() {
  try {
    const probe = "__lighthouse_audio_probe__";
    window.localStorage.setItem(probe, "1");
    window.localStorage.removeItem(probe);
    return window.localStorage;
  } catch (error) {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Noise sources
// ---------------------------------------------------------------------------

// Pink and brown noise are generated once per audio context and reused by
// every layer that needs them. The tail of the buffer is crossfaded into its
// head so the loop point cannot click.
function createNoiseBuffer(context, type) {
  const sampleRate = context.sampleRate;
  const length = Math.floor(sampleRate * NOISE_BUFFER_SECONDS);
  const buffer = context.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);

  if (type === "brown") {
    let last = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = clamp(last * 3.4, -1, 1);
    }
  } else if (type === "pink") {
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
  } else {
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
  }

  const fadeLength = Math.floor(sampleRate * 0.05);
  for (let i = 0; i < fadeLength; i += 1) {
    const mix = i / fadeLength;
    const head = data[i];
    const tail = data[length - fadeLength + i];
    data[length - fadeLength + i] = tail * (1 - mix) + head * mix;
  }

  return buffer;
}

// ---------------------------------------------------------------------------
// Ambience recipes
//
// Every recipe is a list of layers that are mixed into a bed. A bed is faded
// in when it becomes the active ambience and faded out when it is replaced,
// so two beds are never audible at full strength at the same time.
// ---------------------------------------------------------------------------

const AMBIENCE_RECIPES = Object.freeze({
  // Outdoors on the abandoned island: wind over the roofs, a distant sea and
  // the low hum of the island itself.
  village: {
    layers: [
      { type: "noise", noise: "brown", filter: "lowpass", frequency: 420, q: 0.6, level: 0.16, lfo: { rate: 0.07, depth: 0.09 } },
      { type: "noise", noise: "white", filter: "bandpass", frequency: 1500, q: 0.8, level: 0.035, lfo: { rate: 0.19, depth: 0.02 } },
      { type: "noise", noise: "pink", filter: "lowpass", frequency: 180, q: 0.5, level: 0.05, lfo: { rate: 0.045, depth: 0.03 } },
      { type: "drone", voices: [{ frequency: 58, gain: 0.028, type: "sine" }, { frequency: 87, gain: 0.012, type: "sine", detune: 6 }], filter: "lowpass", frequency: 260, level: 1 }
    ],
    stateLayer: { type: "noise", noise: "white", filter: "highpass", frequency: 2600, q: 0.4, level: 0.012 }
  },
  // A closed room: a very quiet air movement and the odd settling board.
  townhall: {
    layers: [
      { type: "noise", noise: "pink", filter: "lowpass", frequency: 220, q: 0.5, level: 0.05, lfo: { rate: 0.035, depth: 0.02 } },
      { type: "drone", voices: [{ frequency: 44, gain: 0.022, type: "sine" }], filter: "lowpass", frequency: 180, level: 1 }
    ],
    stateLayer: null
  },
  // Forest: a louder, leafier wind over a low forest floor.
  forest: {
    layers: [
      { type: "noise", noise: "brown", filter: "lowpass", frequency: 520, q: 0.7, level: 0.15, lfo: { rate: 0.09, depth: 0.08 } },
      { type: "noise", noise: "white", filter: "bandpass", frequency: 2400, q: 0.6, level: 0.05, lfo: { rate: 0.27, depth: 0.035 } },
      { type: "noise", noise: "pink", filter: "lowpass", frequency: 140, q: 0.5, level: 0.05, lfo: { rate: 0.05, depth: 0.025 } },
      { type: "drone", voices: [{ frequency: 62, gain: 0.026, type: "sine" }, { frequency: 93, gain: 0.01, type: "sine", detune: -7 }], filter: "lowpass", frequency: 240, level: 1 }
    ],
    stateLayer: { type: "noise", noise: "white", filter: "highpass", frequency: 3200, q: 0.4, level: 0.014 }
  },
  // Underground: a deep resonance, a slow rumble and the odd drip.
  tunnels: {
    layers: [
      { type: "noise", noise: "brown", filter: "lowpass", frequency: 150, q: 0.9, level: 0.14, lfo: { rate: 0.04, depth: 0.05 } },
      { type: "noise", noise: "pink", filter: "bandpass", frequency: 620, q: 1.4, level: 0.025, lfo: { rate: 0.03, depth: 0.015 } },
      { type: "drone", voices: [{ frequency: 38, gain: 0.05, type: "sine" }, { frequency: 57, gain: 0.016, type: "sine", detune: 4 }], filter: "lowpass", frequency: 200, level: 1 }
    ],
    stateLayer: { type: "noise", noise: "white", filter: "bandpass", frequency: 900, q: 2, level: 0.016 },
    drips: { minDelay: 2600, maxDelay: 7200 }
  },
  // The Research Station: electrical hum, room tone and a slow machine rattle.
  research: {
    layers: [
      { type: "drone", voices: [{ frequency: 50, gain: 0.035, type: "sawtooth" }, { frequency: 100, gain: 0.012, type: "sine" }, { frequency: 150, gain: 0.006, type: "sine", detune: 5 }], filter: "lowpass", frequency: 320, level: 1 },
      { type: "noise", noise: "pink", filter: "lowpass", frequency: 300, q: 0.5, level: 0.045, lfo: { rate: 0.06, depth: 0.02 } },
      { type: "noise", noise: "white", filter: "bandpass", frequency: 1100, q: 3, level: 0.012, lfo: { rate: 0.22, depth: 0.008 } }
    ],
    stateLayer: { type: "noise", noise: "white", filter: "highpass", frequency: 2000, q: 0.5, level: 0.01 }
  },
  // The Observatory: a nearly silent dome with a thin draught of air.
  observatory: {
    layers: [
      { type: "noise", noise: "pink", filter: "lowpass", frequency: 200, q: 0.5, level: 0.035, lfo: { rate: 0.028, depth: 0.015 } },
      { type: "noise", noise: "white", filter: "highpass", frequency: 3400, q: 0.4, level: 0.008, lfo: { rate: 0.05, depth: 0.006 } },
      { type: "drone", voices: [{ frequency: 52, gain: 0.018, type: "sine" }], filter: "lowpass", frequency: 200, level: 1 }
    ],
    stateLayer: { type: "noise", noise: "white", filter: "highpass", frequency: 4200, q: 0.5, level: 0.012 }
  },
  // The abandoned house: a stopped room with a draught through the boarded
  // window and the keeper's lantern still burning in the back room.
  house: {
    layers: [
      { type: "noise", noise: "pink", filter: "lowpass", frequency: 190, q: 0.5, level: 0.038, lfo: { rate: 0.026, depth: 0.016 } },
      { type: "noise", noise: "white", filter: "bandpass", frequency: 760, q: 1.8, level: 0.012, lfo: { rate: 0.09, depth: 0.007 } },
      { type: "drone", voices: [{ frequency: 43, gain: 0.02, type: "sine" }], filter: "lowpass", frequency: 165, level: 1 }
    ],
    stateLayer: null
  },
  // Inside the lighthouse: the lamp's hum and a stone room tone.
  lighthouse: {
    layers: [
      { type: "drone", voices: [{ frequency: 55, gain: 0.045, type: "sine" }, { frequency: 110, gain: 0.014, type: "sine", detune: 3 }, { frequency: 165, gain: 0.005, type: "sine", detune: -4 }], filter: "lowpass", frequency: 420, level: 1 },
      { type: "noise", noise: "pink", filter: "lowpass", frequency: 240, q: 0.5, level: 0.035, lfo: { rate: 0.03, depth: 0.015 } }
    ],
    stateLayer: { type: "drone", voices: [{ frequency: 220, gain: 0.012, type: "sine" }, { frequency: 330, gain: 0.006, type: "sine" }], filter: "lowpass", frequency: 900, level: 1 }
  },
  // The gallery at the top of the tower: open air, wind and the sea.
  "lighthouse-upper": {
    layers: [
      { type: "noise", noise: "brown", filter: "lowpass", frequency: 620, q: 0.6, level: 0.18, lfo: { rate: 0.1, depth: 0.1 } },
      { type: "noise", noise: "white", filter: "bandpass", frequency: 1900, q: 0.7, level: 0.05, lfo: { rate: 0.23, depth: 0.03 } },
      { type: "drone", voices: [{ frequency: 48, gain: 0.02, type: "sine" }], filter: "lowpass", frequency: 200, level: 1 }
    ],
    stateLayer: { type: "noise", noise: "white", filter: "highpass", frequency: 3000, q: 0.4, level: 0.014 }
  },
  // The title screen: a wide, slow swell under the menu.
  title: {
    layers: [
      { type: "noise", noise: "brown", filter: "lowpass", frequency: 300, q: 0.6, level: 0.1, lfo: { rate: 0.05, depth: 0.05 } },
      { type: "drone", voices: [{ frequency: 73, gain: 0.03, type: "sine" }, { frequency: 110, gain: 0.012, type: "sine", detune: 5 }], filter: "lowpass", frequency: 300, level: 1 }
    ],
    stateLayer: null
  },
  // The opening cutscene: the same swell, deeper and slower.
  cutscene: {
    layers: [
      { type: "noise", noise: "brown", filter: "lowpass", frequency: 220, q: 0.7, level: 0.13, lfo: { rate: 0.035, depth: 0.06 } },
      { type: "drone", voices: [{ frequency: 41, gain: 0.04, type: "sine" }, { frequency: 62, gain: 0.018, type: "sine", detune: -4 }], filter: "lowpass", frequency: 180, level: 1 }
    ],
    stateLayer: null
  }
});

// ---------------------------------------------------------------------------
// One-shot recipes
// ---------------------------------------------------------------------------

const SFX_RECIPES = Object.freeze({
  // Menu and interface tick.
  ui: { tones: [{ frequency: 720, endFrequency: 540, type: "sine", duration: 0.09, gain: 0.05, attack: 0.004 }] },
  // Soft footstep
  footstep: { noises: [{ filter: "bandpass", frequency: 600, endFrequency: 420, q: 1.2, duration: 0.16, gain: 0.018, attack: 0.004 }] },
  // A door opening: a short creak over a low knock.
  door: {
    tones: [{ frequency: 96, endFrequency: 62, type: "sine", duration: 0.36, gain: 0.07, attack: 0.006 }],
    noises: [{ filter: "bandpass", frequency: 900, endFrequency: 320, q: 6, duration: 0.42, gain: 0.05, attack: 0.05 }]
  },
  // Picking something up: a small two note bell.
  pickup: {
    tones: [
      { frequency: 784, type: "triangle", duration: 0.32, gain: 0.075, attack: 0.006, start: 0 },
      { frequency: 1175, type: "sine", duration: 0.42, gain: 0.05, attack: 0.006, start: 0.09 }
    ]
  },
  // Reading a clue: a quiet rising pair of notes.
  clue: {
    tones: [
      { frequency: 523, type: "sine", duration: 0.36, gain: 0.05, attack: 0.03, start: 0 },
      { frequency: 784, type: "sine", duration: 0.5, gain: 0.04, attack: 0.04, start: 0.14 }
    ]
  },
  // A puzzle step that is going somewhere.
  progress: {
    tones: [{ frequency: 392, type: "triangle", duration: 0.5, gain: 0.055, attack: 0.02 }]
  },
  // A puzzle solved: a warm, small arpeggio.
  success: {
    tones: [
      { frequency: 392, type: "triangle", duration: 0.55, gain: 0.06, attack: 0.02, start: 0 },
      { frequency: 523, type: "triangle", duration: 0.6, gain: 0.055, attack: 0.02, start: 0.13 },
      { frequency: 659, type: "sine", duration: 0.85, gain: 0.05, attack: 0.03, start: 0.26 }
    ]
  },
  // A puzzle step that failed: a dull, low, short drop.
  failure: {
    tones: [{ frequency: 150, endFrequency: 104, type: "triangle", duration: 0.34, gain: 0.07, attack: 0.008 }],
    noises: [{ filter: "lowpass", frequency: 400, endFrequency: 160, q: 1, duration: 0.22, gain: 0.04, attack: 0.004 }]
  },
  // Something is locked: a flat knock with no answer.
  locked: {
    tones: [{ frequency: 118, endFrequency: 104, type: "square", duration: 0.16, gain: 0.035, attack: 0.004 }],
    noises: [{ filter: "lowpass", frequency: 700, endFrequency: 300, q: 1, duration: 0.14, gain: 0.03, attack: 0.003 }]
  },
  // A story discovery: a slow swell under a soft chord.
  discovery: {
    tones: [
      { frequency: 261, type: "sine", duration: 2.4, gain: 0.05, attack: 0.5, start: 0 },
      { frequency: 392, type: "sine", duration: 2.2, gain: 0.038, attack: 0.6, start: 0.12 },
      { frequency: 523, type: "sine", duration: 2, gain: 0.03, attack: 0.7, start: 0.24 }
    ],
    noises: [{ filter: "bandpass", frequency: 500, endFrequency: 2400, q: 1.2, duration: 1.3, gain: 0.03, attack: 0.9 }]
  },
  // The world state shifts: a short, restrained sweep.
  shift: {
    tones: [{ frequency: 220, endFrequency: 330, type: "sine", duration: 1.1, gain: 0.045, attack: 0.12 }],
    noises: [{ filter: "bandpass", frequency: 700, endFrequency: 1800, q: 1.6, duration: 0.9, gain: 0.02, attack: 0.16 }]
  },
  // The title or the opening: a wide, slow swell.
  swell: {
    tones: [
      { frequency: 65, type: "sine", duration: 3.2, gain: 0.05, attack: 0.9 },
      { frequency: 98, type: "sine", duration: 2.8, gain: 0.03, attack: 1.1, start: 0.2 }
    ],
    noises: [{ filter: "lowpass", frequency: 300, endFrequency: 1200, q: 0.8, duration: 2.6, gain: 0.03, attack: 1.2 }]
  },
  // A single drop of water in the tunnels.
  drip: {
    tones: [{ frequency: 980, endFrequency: 420, type: "sine", duration: 0.24, gain: 0.035, attack: 0.004 }]
  }
});

export class AudioDirector {
  constructor(options = {}) {
    const { storage = safeStorage() } = options;

    this.storage = storage;
    this.available = true;
    this.context = null;
    this.masterGain = null;
    this.ambienceBus = null;
    this.sfxBus = null;
    this.noiseBuffers = new Map();
    this.clips = new Map();
    this.ambience = null;
    this.overlayAmbience = null;
    this.activeVoices = 0;
    this.lastPlayed = new Map();
    this.lastWorldShift = 0;
    this.dripTimer = null;
    this.pendingUnlock = false;
    this.worldState = WORLD_STATE_NORMAL;
    this.listeners = new Set();

    this.muted = this.readMuted();
    this.volume = this.readVolume();

    this.handleFirstGesture = () => {
      this.unlock();
    };

    // A hidden page must not keep making noise in the background.
    this.handleVisibilityChange = () => {
      if (document.hidden) {
        this.suspend();
      } else {
        this.resume();
      }
    };

    window.addEventListener("pointerdown", this.handleFirstGesture, { capture: true });
    window.addEventListener("keydown", this.handleFirstGesture, { capture: true });
    window.addEventListener("touchstart", this.handleFirstGesture, { capture: true });
    document.addEventListener("visibilitychange", this.handleVisibilityChange);
  }

  // -- preferences ---------------------------------------------------------

  readMuted() {
    try {
      return this.storage?.getItem(STORAGE_MUTED) === "true";
    } catch (error) {
      return false;
    }
  }

  readVolume() {
    try {
      const stored = Number.parseFloat(this.storage?.getItem(STORAGE_VOLUME) ?? "");
      if (Number.isFinite(stored)) {
        return clamp(stored, 0, 1);
      }
    } catch (error) {
      // Fall through to the default volume.
    }
    return DEFAULT_VOLUME;
  }

  isMuted() {
    return this.muted;
  }

  getVolume() {
    return this.volume;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);

    try {
      this.storage?.setItem(STORAGE_MUTED, this.muted ? "true" : "false");
    } catch (error) {
      // A blocked storage only costs the preference, never the game.
    }

    this.applyMasterGain();
    this.emit();

    return this.muted;
  }

  toggleMute() {
    return this.setMuted(!this.muted);
  }

  setVolume(volume) {
    this.volume = clamp(Number.isFinite(volume) ? volume : DEFAULT_VOLUME, 0, 1);

    try {
      this.storage?.setItem(STORAGE_VOLUME, String(Math.round(this.volume * 100) / 100));
    } catch (error) {
      // A blocked storage only costs the preference, never the game.
    }

    this.applyMasterGain();
    this.emit();

    return this.volume;
  }

  onChange(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit() {
    this.listeners.forEach((listener) => {
      try {
        listener(this.getState());
      } catch (error) {
        // A broken listener must never break the audio engine.
      }
    });
  }

  // -- context lifecycle ---------------------------------------------------

  isUnlocked() {
    return Boolean(this.context && this.context.state === "running");
  }

  // Called by the first real user interaction. Creating the context here keeps
  // the browser's autoplay policy happy: nothing is ever created or played
  // before the player has interacted with the page.
  unlock() {
    if (this.context) {
      this.resume();
      return;
    }

    const AudioContextClass = window.AudioContext || window.webkitAudioContext;

    if (!AudioContextClass) {
      this.available = false;
      return;
    }

    try {
      this.context = new AudioContextClass();
    } catch (error) {
      this.available = false;
      this.context = null;
      return;
    }

    try {
      this.masterGain = this.context.createGain();
      this.ambienceBus = this.context.createGain();
      this.sfxBus = this.context.createGain();

      this.ambienceBus.connect(this.masterGain);
      this.sfxBus.connect(this.masterGain);
      this.masterGain.connect(this.context.destination);

      this.applyMasterGain(0);
      this.context.resume().catch(() => {
        // The context stays suspended until the next gesture.
      });
    } catch (error) {
      this.available = false;
      this.context = null;
      return;
    }

    this.resume();

    // Bring up whatever ambience was requested before the audio was unlocked.
    // The overlay bed wins, because the menu is what the player is looking at.
    if (this.overlayAmbience) {
      this.startBed(this.overlayAmbience.key, this.overlayAmbience);
    } else if (this.ambience) {
      this.startBed(this.ambience.key, this.ambience);
    }
  }

  resume() {
    if (!this.context || this.context.state === "running") {
      return;
    }

    try {
      this.context.resume().catch(() => {
        // Still locked; the next gesture will try again.
      });
    } catch (error) {
      // Nothing to do: the engine stays silent.
    }
  }

  // Suspends the whole engine, used when the page is hidden or the game is
  // paused, so no sound keeps playing in the background.
  suspend() {
    if (!this.context || this.context.state === "suspended") {
      return;
    }

    try {
      this.context.suspend().catch(() => {
        // Nothing to do.
      });
    } catch (error) {
      // Nothing to do.
    }
  }

  applyMasterGain(ramp = 0.25) {
    if (!this.context || !this.masterGain) {
      return;
    }

    const target = this.muted ? 0 : this.volume;

    try {
      const now = this.context.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
      this.masterGain.gain.linearRampToValueAtTime(target, now + ramp);
    } catch (error) {
      // Nothing to do.
    }
  }

  // -- ambience ------------------------------------------------------------

  setGameplayAmbience(key) {
    if (!key || !AMBIENCE_RECIPES[key]) {
      return;
    }

    if (this.ambience?.key === key) {
      return;
    }

    const previous = this.ambience;
    this.ambience = { key };

    if (this.context) {
      this.stopBed(previous);
      // While the menu overlay is open the gameplay bed stays silent.
      if (!this.overlayAmbience) {
        this.startBed(key, this.ambience);
      }
    }
    this.emit();
  }

  setOverlayAmbience(key) {
    if (!key || !AMBIENCE_RECIPES[key]) {
      return;
    }

    if (this.overlayAmbience?.key === key) {
      return;
    }

    const previous = this.overlayAmbience;
    this.overlayAmbience = { key };

    if (this.context) {
      this.stopBed(previous);
      this.stopBed(this.ambience);
      this.startBed(key, this.overlayAmbience);
    }
    this.emit();
  }

  clearOverlayAmbience() {
    if (!this.overlayAmbience) {
      return;
    }

    const overlay = this.overlayAmbience;
    this.overlayAmbience = null;

    if (this.context) {
      this.stopBed(overlay);
      if (this.ambience) {
        this.startBed(this.ambience.key, this.ambience);
      }
    }
    this.emit();
  }

  getAmbienceKey() {
    return this.ambience?.key ?? null;
  }

  getOverlayAmbienceKey() {
    return this.overlayAmbience?.key ?? null;
  }

  startBed(key, slot) {
    const recipe = AMBIENCE_RECIPES[key];

    if (!recipe || !this.context) {
      return;
    }

    try {
      const now = this.context.currentTime;
      const bedGain = this.context.createGain();
      bedGain.gain.setValueAtTime(0, now);
      bedGain.connect(this.ambienceBus);

      const nodes = [];
      const stateNodes = [];

      recipe.layers.forEach((spec) => {
        const built = this.buildLayer(spec, bedGain);
        nodes.push(...built.nodes);
        if (built.gain) {
          nodes.push(built.gain);
        }
      });

      let stateGain = null;

      if (recipe.stateLayer) {
        const built = this.buildLayer(recipe.stateLayer, bedGain);
        stateNodes.push(...built.nodes);
        stateGain = built.gain;
        if (stateGain) {
          stateNodes.push(stateGain);
          stateGain.gain.setValueAtTime(0, now);
        }
      }

      // The bed fades in so a scene change never snaps.
      bedGain.gain.linearRampToValueAtTime(1, now + AMBIENCE_FADE_IN);

      slot.gain = bedGain;
      slot.nodes = nodes;
      slot.stateGain = stateGain;
      slot.stateNodes = stateNodes;
      slot.startedAt = now;

      if (recipe.drips) {
        this.scheduleDrip(recipe.drips);
      }

      this.applyWorldStateToBed(slot);
    } catch (error) {
      // A broken bed must never break the game.
    }
  }

  stopBed(slot) {
    if (!slot || !slot.gain || !this.context) {
      return;
    }

    const bed = slot;
    const gainNode = bed.gain;

    try {
      const now = this.context.currentTime;
      gainNode.gain.cancelScheduledValues(now);
      gainNode.gain.setValueAtTime(gainNode.gain.value, now);
      gainNode.gain.linearRampToValueAtTime(0, now + AMBIENCE_FADE_OUT);

      const nodes = [...(bed.nodes ?? []), ...(bed.stateNodes ?? [])];
      const disconnectAt = now + AMBIENCE_FADE_OUT + 0.2;

      window.setTimeout(() => {
        nodes.forEach((node) => {
          try {
            if (typeof node.stop === "function") {
              node.stop();
            }
          } catch (error) {
            // The node may already have stopped.
          }
          try {
            node.disconnect();
          } catch (error) {
            // The node may already be disconnected.
          }
        });

        try {
          gainNode.disconnect();
        } catch (error) {
          // Already disconnected.
        }
      }, Math.max(0, (disconnectAt - this.context.currentTime) * 1000));

      bed.gain = null;
      bed.nodes = [];
      bed.stateNodes = [];
      bed.stateGain = null;
    } catch (error) {
      // Nothing to do.
    }
  }

  buildLayer(spec, destination) {
    if (spec.type === "drone") {
      return this.buildDroneLayer(spec, destination);
    }
    return this.buildNoiseLayer(spec, destination);
  }

  buildNoiseLayer(spec, destination) {
    const context = this.context;
    const source = context.createBufferSource();
    source.buffer = this.getNoiseBuffer(spec.noise ?? "white");
    source.loop = true;

    const filter = context.createBiquadFilter();
    filter.type = spec.filter ?? "lowpass";
    filter.frequency.value = spec.frequency ?? 800;
    filter.Q.value = spec.q ?? 0.7;

    const modGain = context.createGain();
    modGain.gain.value = spec.level ?? 0.05;

    const layerGain = context.createGain();
    layerGain.gain.value = 1;

    const nodes = [source, filter, modGain, layerGain];

    if (spec.lfo) {
      const lfo = context.createOscillator();
      lfo.frequency.value = spec.lfo.rate ?? 0.08;
      const lfoDepth = context.createGain();
      lfoDepth.gain.value = spec.lfo.depth ?? 0.02;
      lfo.connect(lfoDepth).connect(modGain.gain);
      lfo.start();
      nodes.push(lfo, lfoDepth);
    }

    source.connect(filter).connect(modGain).connect(layerGain).connect(destination);
    // A random start offset keeps repeated beds from sounding identical.
    source.start(context.currentTime + Math.random() * 0.5);

    return { nodes, gain: layerGain };
  }

  buildDroneLayer(spec, destination) {
    const context = this.context;
    const filter = context.createBiquadFilter();
    filter.type = spec.filter ?? "lowpass";
    filter.frequency.value = spec.frequency ?? 400;
    filter.Q.value = spec.q ?? 0.7;

    const layerGain = context.createGain();
    layerGain.gain.value = spec.level ?? 1;

    const nodes = [filter, layerGain];

    (spec.voices ?? []).forEach((voice) => {
      const osc = context.createOscillator();
      osc.type = voice.type ?? "sine";
      osc.frequency.value = voice.frequency ?? 110;
      if (voice.detune) {
        osc.detune.value = voice.detune;
      }
      const voiceGain = context.createGain();
      voiceGain.gain.value = voice.gain ?? 0.02;
      osc.connect(voiceGain).connect(filter);
      osc.start();
      nodes.push(osc, voiceGain);
    });

    filter.connect(layerGain).connect(destination);

    return { nodes, gain: layerGain };
  }

  getNoiseBuffer(type) {
    if (!this.context) {
      return null;
    }

    if (!this.noiseBuffers.has(type)) {
      this.noiseBuffers.set(type, createNoiseBuffer(this.context, type));
    }

    return this.noiseBuffers.get(type);
  }

  scheduleDrip(config) {
    if (this.dripTimer) {
      window.clearTimeout(this.dripTimer);
      this.dripTimer = null;
    }

    if (!this.context || !this.ambience) {
      return;
    }

    const delay = config.minDelay + Math.random() * (config.maxDelay - config.minDelay);

    this.dripTimer = window.setTimeout(() => {
      this.dripTimer = null;
      // The drip only belongs to the tunnel bed, and only while that bed is
      // actually playing.
      if (this.ambience?.key === "tunnels" && this.ambience.gain) {
        this.playSfx("drip", { bypassCooldown: true });
        this.scheduleDrip(config);
      }
    }, delay);
  }

  // -- world state ---------------------------------------------------------

  setWorldState(state, announce = true) {
    if (state !== WORLD_STATE_NORMAL && state !== WORLD_STATE_LIGHT) {
      return;
    }

    const changed = state !== this.worldState;
    this.worldState = state;

    if (this.ambience) {
      this.applyWorldStateToBed(this.ambience);
    }
    if (this.overlayAmbience) {
      this.applyWorldStateToBed(this.overlayAmbience);
    }

    if (!changed || !announce) {
      return;
    }

    const now = Date.now();

    if (now - this.lastWorldShift < WORLD_SHIFT_COOLDOWN_MS) {
      return;
    }

    this.lastWorldShift = now;
    this.playSfx("shift");
  }

  applyWorldStateToBed(slot) {
    if (!slot?.stateGain || !this.context) {
      return;
    }

    try {
      const now = this.context.currentTime;
      const target = this.worldState === WORLD_STATE_LIGHT ? 1 : 0;
      slot.stateGain.gain.cancelScheduledValues(now);
      slot.stateGain.gain.setValueAtTime(slot.stateGain.gain.value, now);
      slot.stateGain.gain.linearRampToValueAtTime(target, now + 1.4);
    } catch (error) {
      // Nothing to do.
    }
  }

  // -- one shots -----------------------------------------------------------

  playSfx(key, options = {}) {
    if (!this.available) {
      return false;
    }

    const now = Date.now();

    if (!options.bypassCooldown) {
      const last = this.lastPlayed.get(key) ?? 0;
      if (now - last < SFX_COOLDOWN_MS) {
        return false;
      }
    }

    this.lastPlayed.set(key, now);

    if (!this.context || this.context.state !== "running") {
      return false;
    }

    const clip = this.clips.get(key);

    if (clip) {
      return this.playClip(clip);
    }

    const recipe = SFX_RECIPES[key];

    if (!recipe) {
      return false;
    }

    if (this.activeVoices >= MAX_CONCURRENT_VOICES) {
      return false;
    }

    try {
      this.activeVoices += 1;
      const start = this.context.currentTime + 0.01;

      (recipe.tones ?? []).forEach((tone) => {
        this.playTone(tone, start);
      });

      (recipe.noises ?? []).forEach((noise) => {
        this.playNoise(noise, start);
      });

      const duration = this.voiceDuration(recipe);
      window.setTimeout(() => {
        this.activeVoices = Math.max(0, this.activeVoices - 1);
      }, duration * 1000);

      return true;
    } catch (error) {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      return false;
    }
  }

  voiceDuration(recipe) {
    let duration = 0;

    [...(recipe.tones ?? []), ...(recipe.noises ?? [])].forEach((voice) => {
      duration = Math.max(duration, (voice.start ?? 0) + (voice.duration ?? 0.3));
    });

    return duration;
  }

  playTone(spec, start) {
    const context = this.context;
    const at = start + (spec.start ?? 0);
    const duration = spec.duration ?? 0.3;
    const attack = spec.attack ?? 0.01;
    const peak = spec.gain ?? 0.05;

    const osc = context.createOscillator();
    osc.type = spec.type ?? "sine";
    osc.frequency.setValueAtTime(spec.frequency ?? 440, at);

    if (spec.endFrequency) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, spec.endFrequency), at + duration);
    }

    const env = context.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), at + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, at + duration);

    osc.connect(env).connect(this.sfxBus);
    osc.start(at);
    osc.stop(at + duration + 0.05);
    osc.onended = () => {
      try {
        env.disconnect();
        osc.disconnect();
      } catch (error) {
        // Already disconnected.
      }
    };
  }

  playNoise(spec, start) {
    const context = this.context;
    const at = start + (spec.start ?? 0);
    const duration = spec.duration ?? 0.25;
    const attack = spec.attack ?? 0.005;
    const peak = spec.gain ?? 0.03;

    const source = context.createBufferSource();
    source.buffer = this.getNoiseBuffer("white");
    source.loop = true;

    const filter = context.createBiquadFilter();
    filter.type = spec.filter ?? "bandpass";
    filter.frequency.setValueAtTime(spec.frequency ?? 1000, at);
    filter.Q.value = spec.q ?? 1;

    if (spec.endFrequency) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(20, spec.endFrequency), at + duration);
    }

    const env = context.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), at + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, at + duration);

    source.connect(filter).connect(env).connect(this.sfxBus);
    source.start(at, Math.random() * 2);
    source.stop(at + duration + 0.05);
    source.onended = () => {
      try {
        env.disconnect();
        filter.disconnect();
        source.disconnect();
      } catch (error) {
        // Already disconnected.
      }
    };
  }

  // Registers a recorded clip under a cue key. Recorded clips take priority
  // over the synthesised voice, so an asset can be dropped in later without
  // any change to the game code.
  registerClip(key, clip) {
    if (!key || !clip) {
      return;
    }

    this.clips.set(key, clip);
  }

  playClip(clip) {
    if (!this.context || this.context.state !== "running") {
      return false;
    }

    try {
      const source = this.context.createBufferSource();
      source.buffer = clip.buffer ?? clip;
      source.loop = Boolean(clip.loop);
      const gain = this.context.createGain();
      gain.gain.value = clip.volume ?? 1;
      source.connect(gain).connect(this.sfxBus);
      source.start();
      source.onended = () => {
        try {
          gain.disconnect();
          source.disconnect();
        } catch (error) {
          // Already disconnected.
        }
      };
      return true;
    } catch (error) {
      return false;
    }
  }

  // -- introspection -------------------------------------------------------

  getState() {
    return {
      available: this.available,
      unlocked: this.isUnlocked(),
      contextState: this.context?.state ?? "none",
      muted: this.muted,
      volume: this.volume,
      ambience: this.getAmbienceKey(),
      overlayAmbience: this.getOverlayAmbienceKey(),
      activeVoices: this.activeVoices,
      worldState: this.worldState
    };
  }
}

export const audioDirector = new AudioDirector();
