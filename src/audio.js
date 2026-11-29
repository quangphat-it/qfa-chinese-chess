// Board sounds are synthesised with the Web Audio API: no asset to download, license or fail to load.
// Every cue goes through one SFX bus (user volume) and a limiter so summed cues never clip.
const SETTINGS_KEY = 'qfa.audio:v1';
const DEFAULT_SETTINGS = { muted: false, volume: 0.7 };
// Moves arrive at most a few per second; four voices cover a cue still ringing out plus the next one.
const VOICE_LIMIT = 4;

export function createSound({ storage, createContext = defaultContext, random = Math.random }) {
  let settings = sanitize(storage.getJson(SETTINGS_KEY, DEFAULT_SETTINGS));
  let context = null, bus = null, noise = null, voices = [];
  let lastError = null;

  function build() {
    const ctx = createContext();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6; limiter.knee.value = 6; limiter.ratio.value = 12;
    limiter.attack.value = 0.003; limiter.release.value = 0.25;
    limiter.connect(ctx.destination);
    bus = ctx.createGain();
    bus.connect(limiter);
    noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.25), ctx.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = random() * 2 - 1;
    return ctx;
  }
  function applyVolume() {
    // A squared slider tracks perceived loudness far better than a linear gain.
    if (bus) bus.gain.value = settings.muted ? 0 : settings.volume * settings.volume;
  }
  function save() { storage.set(SETTINGS_KEY, JSON.stringify(settings)); }

  // Browsers only allow audio after a user gesture, so this runs from pointer/keyboard handlers.
  function unlock() {
    try {
      if (!context) { context = build(); applyVolume(); }
      if (context.state === 'suspended') context.resume().catch(error => { lastError = error; });
      return true;
    } catch (error) { lastError = error; context = null; return false; }
  }

  function play(name, { delay = 0 } = {}) {
    const cue = CUES[name];
    if (!cue) throw new Error(`Unknown sound cue: ${name}`);
    if (settings.muted || settings.volume === 0 || !context || context.state !== 'running') return false;
    try {
      while (voices.length >= VOICE_LIMIT) voices.shift().stop();
      const voice = createVoice(context, bus, noise, random);
      cue(voice, context.currentTime + Math.max(0, delay));
      voice.onEnd(() => { voices = voices.filter(v => v !== voice); });
      voices.push(voice);
      return true;
    } catch (error) { lastError = error; return false; }
  }

  return {
    get settings() { return { ...settings }; },
    get lastError() { return lastError; },
    get activeVoices() { return voices.length; },
    unlock, play,
    stopAll() { for (const voice of voices) voice.stop(); voices = []; },
    setMuted(muted) { settings = { ...settings, muted: Boolean(muted) }; applyVolume(); save(); },
    setVolume(volume) { settings = sanitize({ ...settings, volume }); applyVolume(); save(); },
  };
}

function defaultContext() {
  const AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AudioContextClass) throw new Error('Trình duyệt không hỗ trợ Web Audio.');
  return new AudioContextClass();
}

function sanitize(settings) {
  const volume = Number(settings.volume);
  return { muted: Boolean(settings.muted), volume: Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : DEFAULT_SETTINGS.volume };
}

// One cue = one voice: all of its nodes stop together when the voice is stolen or the game changes.
function createVoice(ctx, bus, noise, random) {
  const sources = [], endCallbacks = [];
  let pending = 0, stopped = false;
  // ±5% pitch and ±2 dB level keep repeated moves from sounding machine-gunned.
  const pitch = 1 + (random() - 0.5) * 0.1, level = 10 ** ((random() - 0.5) * 4 / 20);
  const finish = () => { if (--pending === 0) endCallbacks.forEach(callback => callback()); };
  function envelope(time, gain, attack, decay) {
    const node = ctx.createGain();
    node.gain.setValueAtTime(0.0001, time);
    node.gain.exponentialRampToValueAtTime(gain * level, time + attack);
    node.gain.exponentialRampToValueAtTime(0.0001, time + attack + decay);
    node.connect(bus);
    return node;
  }
  function start(source, time, end) {
    pending++; sources.push(source);
    source.onended = finish;
    source.start(time); source.stop(end);
  }
  return {
    // Filtered noise burst: the "tock" of a wooden disc meeting the board.
    knock(time, { freq, q = 2, gain, decay }) {
      const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter();
      source.buffer = noise;
      filter.type = 'bandpass'; filter.frequency.value = freq * pitch; filter.Q.value = q;
      source.connect(filter); filter.connect(envelope(time, gain, 0.002, decay));
      start(source, time, time + decay + 0.02);
    },
    tone(time, { type = 'sine', freq, to = freq, gain, attack = 0.004, decay }) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freq * pitch, time);
      if (to !== freq) osc.frequency.exponentialRampToValueAtTime(to * pitch, time + attack + decay);
      osc.connect(envelope(time, gain, attack, decay));
      start(osc, time, time + attack + decay + 0.02);
    },
    onEnd(callback) { endCallbacks.push(callback); },
    stop() {
      if (stopped) return;
      stopped = true;
      for (const source of sources) { try { source.stop(); } catch { /* already ended */ } }
    },
  };
}

const place = (voice, time) => {
  voice.knock(time, { freq: 1900, q: 2.5, gain: 0.55, decay: 0.05 });
  voice.tone(time, { freq: 520, to: 380, gain: 0.32, decay: 0.07 });
  voice.tone(time, { freq: 190, gain: 0.18, decay: 0.09 });
};
const melody = (voice, time, notes, { step, decay, gain }) =>
  notes.forEach((freq, i) => voice.tone(time + i * step, { type: 'triangle', freq, gain, attack: 0.01, decay }));

// The landing knock leads every cue, so a check or game end still sounds like a piece being placed.
const CUES = {
  move: place,
  capture(voice, time) {
    voice.knock(time, { freq: 1400, q: 1.6, gain: 0.7, decay: 0.07 });
    voice.tone(time, { freq: 150, to: 82, gain: 0.6, decay: 0.16 });
    voice.knock(time + 0.035, { freq: 2600, q: 3, gain: 0.3, decay: 0.04 });
  },
  check(voice, time) {
    place(voice, time);
    melody(voice, time + 0.07, [740, 988], { step: 0.12, decay: 0.16, gain: 0.22 });
  },
  win(voice, time) {
    place(voice, time);
    melody(voice, time + 0.08, [523, 659, 784, 1047], { step: 0.09, decay: 0.34, gain: 0.2 });
  },
  lose(voice, time) {
    place(voice, time);
    melody(voice, time + 0.08, [392, 311, 262], { step: 0.14, decay: 0.4, gain: 0.18 });
  },
};

export const SOUND_CUES = Object.keys(CUES);
