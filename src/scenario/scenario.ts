import { ThreatKind, SpawnOptions } from '../threats';
import { Rng, deriveSeed } from './random';
import { TimeOfDay, TIMES_OF_DAY } from '../world/sky';

// One thing that appears during a scenario.
export interface ScenarioEvent extends SpawnOptions {
  time: number; // seconds after the scenario starts
  type: ThreatKind;
}

// A full training scenario. This is exactly the shape of a scenario JSON file.
export interface Scenario {
  name: string;
  description?: string;
  seed: number; // drives every random choice (paths, positions) so runs are repeatable
  timeOfDay?: TimeOfDay; // 'dawn' | 'day' | 'dusk' | 'night' (default: day)
  fog?: number; // 0 = clear (default) ... 1 = thickest
  events: ScenarioEvent[];
}

const KINDS: ThreatKind[] = ['fpv', 'loiter', 'quad', 'swarm', 'bird'];

// Check a JSON file really is a scenario. Throws an Error with a clear message if not.
export function parseScenario(data: unknown): Scenario {
  const fail = (msg: string): never => {
    throw new Error(`Invalid scenario: ${msg}`);
  };
  const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const checkRange = (v: unknown, name: string, min: number, max: number) => {
    if (v === undefined) return;
    if (!isNum(v) || v < min || v > max) fail(`${name} must be a number from ${min} to ${max}`);
  };

  if (typeof data !== 'object' || data === null) fail('file must contain a JSON object');
  const s = data as Record<string, unknown>;
  if (typeof s.name !== 'string' || !s.name) fail('"name" must be a text value');
  if (!isNum(s.seed) || !Number.isInteger(s.seed)) fail('"seed" must be a whole number');
  if (s.description !== undefined && typeof s.description !== 'string') fail('"description" must be text');
  if (s.timeOfDay !== undefined && !TIMES_OF_DAY.includes(s.timeOfDay as TimeOfDay)) {
    fail(`"timeOfDay" must be one of: ${TIMES_OF_DAY.join(', ')}`);
  }
  checkRange(s.fog, '"fog"', 0, 1);
  if (!Array.isArray(s.events) || s.events.length === 0) fail('"events" must be a non-empty list');

  (s.events as unknown[]).forEach((e, i) => {
    const where = `events[${i}]`;
    if (typeof e !== 'object' || e === null) fail(`${where} must be an object`);
    const ev = e as Record<string, unknown>;
    if (!isNum(ev.time) || ev.time < 0) fail(`${where}.time must be a number of seconds (0 or more)`);
    if (!KINDS.includes(ev.type as ThreatKind)) fail(`${where}.type must be one of: ${KINDS.join(', ')}`);
    checkRange(ev.bearing, `${where}.bearing`, -180, 180);
    checkRange(ev.distance, `${where}.distance`, 100, 1500);
    checkRange(ev.count, `${where}.count`, 1, 30);
  });

  // Make sure events are in time order.
  const scenario = s as unknown as Scenario;
  return { ...scenario, events: [...scenario.events].sort((a, b) => a.time - b.time) };
}

// Build a random scenario from a seed. The same seed always gives the same scenario.
export function generateScenario(seed: number): Scenario {
  const rng = new Rng(seed);
  // Weighted list: common threats appear more often than swarms.
  const pool: ThreatKind[] = ['fpv', 'fpv', 'quad', 'quad', 'loiter', 'bird', 'bird', 'swarm'];
  const events: ScenarioEvent[] = [];
  let swarms = 0;

  const n = rng.int(4, 7);
  for (let i = 0; i < n; i++) {
    let type = rng.pick(pool);
    if (type === 'swarm' && swarms++ > 0) type = 'quad'; // at most one swarm
    events.push({
      time: Math.round(rng.range(0, 90)),
      type,
      bearing: Math.round(rng.range(-50, 50)),
    });
  }
  // Always include at least one flock of birds as decoys.
  if (!events.some((e) => e.type === 'bird')) {
    events.push({ time: 0, type: 'bird', bearing: Math.round(rng.range(-50, 50)) });
  }

  // Weather uses its own generator, so adding it did not change the events of old seeds.
  const weather = new Rng(deriveSeed(seed, 9999));
  const timeOfDay = weather.pick<TimeOfDay>(['day', 'day', 'day', 'dawn', 'dusk', 'night']);
  const fog = weather.next() < 0.6 ? 0 : Math.round(weather.range(0.2, 0.8) * 10) / 10;

  return {
    name: `Random scenario #${seed}`,
    description: `${events.length} contacts over ~90 s, generated from seed ${seed}.`,
    seed,
    timeOfDay,
    fog,
    events: events.sort((a, b) => a.time - b.time),
  };
}
