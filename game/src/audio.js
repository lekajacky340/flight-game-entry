// Synthesised sound only: a WebAudio engine hum that follows throttle and
// speed, a chime for a ring, a thud for a crash and a little fanfare for a
// landing. No audio files, no network. Audio starts on the first user
// gesture; screenshot scenes never start it.

export function createAudio() {
  let context = null;
  let engineOsc = null;
  let engineGain = null;
  let windGain = null;
  let muted = false;
  let started = false;

  function ensure() {
    if (context) return true;
    try {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return false;
      context = new Ctor();
      engineOsc = context.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 70;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      engineGain = context.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(context.destination);
      engineOsc.start();
      // Wind: looped noise through a bandpass, gain follows speed.
      const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
      const noise = context.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      const band = context.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 700;
      windGain = context.createGain();
      windGain.gain.value = 0;
      noise.connect(band);
      band.connect(windGain);
      windGain.connect(context.destination);
      noise.start();
      started = true;
      return true;
    } catch {
      return false;
    }
  }

  /** Call from a user gesture (start, key press): creates the context. */
  function unlock() {
    if (ensure() && context.state === 'suspended') context.resume();
  }

  function tone(freq, dur, type, vol, when = 0) {
    if (!context || muted) return;
    const t0 = context.currentTime + when;
    const osc = context.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(context.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  return {
    get muted() {
      return muted;
    },
    toggleMute() {
      muted = !muted;
      if (engineGain) engineGain.gain.value = muted ? 0 : 0.05;
      if (windGain) windGain.gain.value = muted ? 0 : 0.02;
      return muted;
    },
    unlock,
    /** Continuous engine + wind, called every frame with the flight state. */
    update(state) {
      if (!started || muted || !context) return;
      const target = 55 + state.throttle * 55 + state.speed * 0.35;
      engineOsc.frequency.setTargetAtTime(target, context.currentTime, 0.1);
      engineGain.gain.setTargetAtTime(state.over ? 0 : 0.045, context.currentTime, 0.2);
      windGain.gain.setTargetAtTime(state.over ? 0 : Math.min(0.05, state.speed * 0.0006), context.currentTime, 0.2);
    },
    ring(centre) {
      tone(880, 0.35, 'sine', 0.16);
      tone(centre ? 1318 : 659, 0.4, 'sine', 0.14, 0.07);
    },
    miss() {
      tone(220, 0.3, 'triangle', 0.1);
    },
    crash() {
      if (!context || muted) return;
      const t0 = context.currentTime;
      const buffer = context.createBuffer(1, context.sampleRate * 0.4, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
      const noise = context.createBufferSource();
      noise.buffer = buffer;
      const gain = context.createGain();
      gain.gain.value = 0.3;
      noise.connect(gain);
      gain.connect(context.destination);
      noise.start(t0);
      tone(55, 0.6, 'sine', 0.25);
    },
    land() {
      tone(523, 0.25, 'sine', 0.15);
      tone(659, 0.25, 'sine', 0.15, 0.12);
      tone(784, 0.45, 'sine', 0.16, 0.24);
      tone(1046, 0.6, 'sine', 0.14, 0.38);
    },
    fuelLow() {
      tone(440, 0.15, 'square', 0.06);
      tone(440, 0.15, 'square', 0.06, 0.2);
    },
  };
}
