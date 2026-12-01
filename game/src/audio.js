// Void Harvest — a tiny WebAudio synth, no audio files.
// Short oscillator blips for collect, shoot, hit, explosion, wave clear, dash
// and game over. The AudioContext is created lazily on the first user gesture
// (browsers block audio before one); M toggles mute. Every call is guarded so
// silence never throws.

export function createAudio() {
  let ctx = null;
  let muted = false;
  let master = null;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    }
    try {
      const AC = window.AudioContext ?? window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.16;
      master.connect(ctx.destination);
    } catch {
      ctx = null;
    }
    return ctx;
  }

  /** A single blip: oscillator from `from` Hz to `to` Hz over `dur` seconds. */
  function blip({ type = 'sine', from = 440, to = 440, dur = 0.08, vol = 1, when = 0 }) {
    if (muted) return;
    const c = ensure();
    if (!c || !master) return;
    try {
      const t0 = c.currentTime + when;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(20, from), t0);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
      gain.gain.setValueAtTime(vol, t0);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain);
      gain.connect(master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    } catch {
      // Audio is decoration; a failure here must never break the game.
    }
  }

  return {
    /** Call on the first click / keypress so later sounds are allowed. */
    unlock() {
      ensure();
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    collect(combo) {
      // Pitch climbs with the combo: the chain is audible.
      const base = 520 + Math.min(combo, 8) * 60;
      blip({ type: 'sine', from: base, to: base * 1.5, dur: 0.09, vol: 0.9 });
    },
    gold() {
      blip({ type: 'sine', from: 880, to: 1320, dur: 0.12, vol: 0.9 });
      blip({ type: 'sine', from: 1320, to: 1760, dur: 0.12, vol: 0.7, when: 0.07 });
    },
    shoot() {
      blip({ type: 'square', from: 720, to: 320, dur: 0.05, vol: 0.25 });
    },
    hit() {
      blip({ type: 'sawtooth', from: 220, to: 60, dur: 0.25, vol: 0.9 });
    },
    explosion() {
      blip({ type: 'sawtooth', from: 160, to: 40, dur: 0.3, vol: 0.7 });
      blip({ type: 'square', from: 90, to: 30, dur: 0.28, vol: 0.5, when: 0.02 });
    },
    dash() {
      blip({ type: 'sine', from: 300, to: 900, dur: 0.12, vol: 0.5 });
    },
    waveClear() {
      blip({ type: 'sine', from: 523, to: 523, dur: 0.1, vol: 0.8 });
      blip({ type: 'sine', from: 659, to: 659, dur: 0.1, vol: 0.8, when: 0.09 });
      blip({ type: 'sine', from: 784, to: 784, dur: 0.16, vol: 0.8, when: 0.18 });
    },
    gameOver() {
      blip({ type: 'sawtooth', from: 392, to: 392, dur: 0.22, vol: 0.7 });
      blip({ type: 'sawtooth', from: 311, to: 311, dur: 0.22, vol: 0.7, when: 0.2 });
      blip({ type: 'sawtooth', from: 233, to: 110, dur: 0.5, vol: 0.8, when: 0.4 });
    },
  };
}
