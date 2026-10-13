import { Threat, ThreatKind } from './threat';
import { FpvDrone } from './fpv';
import { LoiteringMunition } from './loiter';
import { PayloadQuad } from './quad';
import { Swarm } from './swarm';
import { BirdFlock } from './birds';

export * from './threat';

// Create a new threat of the given kind.
export function spawnThreat(kind: ThreatKind): Threat {
  switch (kind) {
    case 'fpv': return new FpvDrone();
    case 'loiter': return new LoiteringMunition();
    case 'quad': return new PayloadQuad();
    case 'swarm': return new Swarm();
    case 'bird': return new BirdFlock();
  }
}

// Keyboard keys used to spawn each kind (for testing).
export const SPAWN_KEYS: Record<string, ThreatKind> = {
  '1': 'fpv',
  '2': 'loiter',
  '3': 'quad',
  '4': 'swarm',
  '5': 'bird',
};
