// Seeded random numbers.
//
// Math.random() gives different numbers every time. A *seeded* generator gives the
// SAME sequence of numbers for the same seed. So "scenario seed 42" always produces
// exactly the same threats, paths and timings: fair for comparing trainees, and
// needed later for replays.

// Mulberry32: a tiny, fast, well-known seeded generator. Returns numbers in [0, 1).
export class Rng {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  next(): number {
    let t = (this.state = (this.state + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  // Random number between min and max.
  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  // Random whole number from min to max (both included).
  int(min: number, max: number): number {
    return Math.floor(this.range(min, max + 1));
  }

  // Random item from a list.
  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.next() * items.length)];
  }
}

// Mix two numbers into a new seed (so each threat gets its own generator).
export function deriveSeed(seed: number, index: number): number {
  return (Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) + Math.imul(index + 1, 0xc2b2ae35)) >>> 0;
}

// ---------- The "current" generator used while threats are being created ----------
// Threats call rand()/randFloat()/randSpread() below instead of Math.random().
// withRng() decides which seeded generator those calls use.

let current = new Rng(Date.now());

export function withRng<T>(rng: Rng, fn: () => T): T {
  const previous = current;
  current = rng;
  try {
    return fn();
  } finally {
    current = previous;
  }
}

export function rand(): number {
  return current.next();
}

export function randFloat(min: number, max: number): number {
  return current.range(min, max);
}

// Random number between -range/2 and +range/2.
export function randSpread(range: number): number {
  return current.range(-range / 2, range / 2);
}
