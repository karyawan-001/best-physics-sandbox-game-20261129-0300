// Tiny WebAudio bleeps — no sound files, no network. Only plays after a user gesture.
export function createSound() {
  let ctx = null;
  function ensure() {
    if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } }
    if (ctx && ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  function blip(freq, dur, type = 'sine', gain = 0.05) {
    const c = ensure(); if (!c) return;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(gain, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
    o.connect(g).connect(c.destination);
    o.start(); o.stop(c.currentTime + dur);
  }
  return {
    click() { blip(660, 0.06, 'square', 0.03); },
    build() { blip(440, 0.08, 'triangle', 0.05); blip(660, 0.1, 'triangle', 0.04); },
    thud() { blip(90, 0.18, 'sine', 0.09); },
    break_() { blip(180, 0.12, 'sawtooth', 0.05); },
  };
}
