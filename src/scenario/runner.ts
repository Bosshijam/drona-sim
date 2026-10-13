import { Threat, spawnThreat, resetThreatIds } from '../threats';
import { Scenario } from './scenario';
import { Rng, deriveSeed, withRng } from './random';

// Plays a scenario: keeps the scenario clock and launches each event on time.
export class ScenarioRunner {
  scenario: Scenario | null = null;
  time = 0; // seconds since the scenario started
  private nextEvent = 0;

  start(scenario: Scenario): void {
    this.scenario = scenario;
    this.time = 0;
    this.nextEvent = 0;
    resetThreatIds();
  }

  get launched(): number {
    return this.nextEvent;
  }

  get total(): number {
    return this.scenario?.events.length ?? 0;
  }

  get allLaunched(): boolean {
    return this.scenario !== null && this.nextEvent >= this.total;
  }

  // Move the clock forward and launch every event whose time has come.
  update(dt: number, launch: (threat: Threat) => void): void {
    const s = this.scenario;
    if (!s) return;
    this.time += dt;
    while (this.nextEvent < s.events.length && s.events[this.nextEvent].time <= this.time) {
      const ev = s.events[this.nextEvent];
      // Each event gets its own seeded generator (scenario seed + event number),
      // so its path is the same every run, whatever the trainee does to other targets.
      const rng = new Rng(deriveSeed(s.seed, this.nextEvent));
      const threat = withRng(rng, () =>
        spawnThreat(ev.type, { bearing: ev.bearing, distance: ev.distance, count: ev.count }),
      );
      launch(threat);
      this.nextEvent++;
    }
  }
}
