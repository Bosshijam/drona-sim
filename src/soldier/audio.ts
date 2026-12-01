// Weapon sounds made with the browser's Web Audio API (no sound files needed).
// A gunshot is a sharp burst of noise that fades fast, plus a low "thump".

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;

// The audio system can only start after the user has clicked/pressed something.
function audio(): AudioContext {
  if (!ctx) {
    ctx = new AudioContext();
    // One second of white noise, reused for every shot.
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  return ctx;
}

export function playGunshot(): void {
  const a = audio();
  const t = a.currentTime;

  // Crack: filtered noise with a very fast fade.
  const src = a.createBufferSource();
  src.buffer = noise;
  src.playbackRate.value = 0.8 + Math.random() * 0.3;
  const filter = a.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(6000, t);
  filter.frequency.exponentialRampToValueAtTime(400, t + 0.25);
  const gain = a.createGain();
  gain.gain.setValueAtTime(0.5, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
  src.connect(filter).connect(gain).connect(a.destination);
  src.start(t);
  src.stop(t + 0.35);

  // Thump: a short low tone that drops in pitch.
  const osc = a.createOscillator();
  osc.frequency.setValueAtTime(140, t);
  osc.frequency.exponentialRampToValueAtTime(40, t + 0.12);
  const og = a.createGain();
  og.gain.setValueAtTime(0.45, t);
  og.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
  osc.connect(og).connect(a.destination);
  osc.start(t);
  osc.stop(t + 0.16);
}

// Short metallic click (empty magazine, magazine in/out).
export function playClick(pitch = 1): void {
  const a = audio();
  const t = a.currentTime;
  const osc = a.createOscillator();
  osc.type = 'square';
  osc.frequency.setValueAtTime(1800 * pitch, t);
  const g = a.createGain();
  g.gain.setValueAtTime(0.12, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
  osc.connect(g).connect(a.destination);
  osc.start(t);
  osc.stop(t + 0.05);
}

// Missile launch: a "bang" as it leaves the tube, then the long roar of the rocket motor.
export function playMissileLaunch(): void {
  const a = audio();
  const t = a.currentTime;
  const src = a.createBufferSource();
  src.buffer = noise;
  src.loop = true;
  const filter = a.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(2500, t);
  filter.frequency.exponentialRampToValueAtTime(500, t + 4);
  const gain = a.createGain();
  gain.gain.setValueAtTime(0.5, t); // ejection bang
  gain.gain.exponentialRampToValueAtTime(0.08, t + 0.4);
  gain.gain.linearRampToValueAtTime(0.35, t + 0.8); // motor lights
  gain.gain.exponentialRampToValueAtTime(0.001, t + 5); // fades as it flies away
  src.connect(filter).connect(gain).connect(a.destination);
  src.start(t);
  src.stop(t + 5);
}
