import { Threat, ThreatKind, SpawnOptions } from './threat';
import { FpvDrone } from './fpv';
import { LoiteringMunition } from './loiter';
import { PayloadQuad } from './quad';
import { Swarm } from './swarm';
import { BirdFlock } from './birds';

export * from './threat';

// Create a new threat of the given kind.
export function spawnThreat(kind: ThreatKind, opts: SpawnOptions = {}): Threat {
  switch (kind) {
    case 'fpv': return new FpvDrone(opts);
    case 'loiter': return new LoiteringMunition(opts);
    case 'quad': return new PayloadQuad(opts);
    case 'swarm': return new Swarm(opts);
    case 'bird': return new BirdFlock(opts);
  }
}

// Keyboard keys used to spawn each kind (debug mode only: add ?debug to the address).
export const SPAWN_KEYS: Record<string, ThreatKind> = {
  '1': 'fpv',
  '2': 'loiter',
  '3': 'quad',
  '4': 'swarm',
  '5': 'bird',
};
