import { Scenario, parseScenario, generateScenario } from './scenario';
import { ScenarioRunner } from './runner';

// All scenario files in src/scenarios/ are bundled into the app (works offline).
const files = import.meta.glob('../scenarios/*.json', { eager: true, import: 'default' });
const BUILT_IN: Scenario[] = Object.keys(files)
  .sort()
  .map((path) => parseScenario(files[path]));

const RANDOM = 'random';

// Console panel to pick a scenario, set the seed, start it, or load a JSON file.
export class ScenarioPanel {
  private scenarios: Scenario[] = [...BUILT_IN];
  private select: HTMLSelectElement;
  private seedInput: HTMLInputElement;
  private desc: HTMLElement;
  private status: HTMLElement;
  private clock: HTMLElement;
  private fileInput: HTMLInputElement;
  private timer = 0;

  constructor(root: HTMLElement, private onStart: (s: Scenario) => void) {
    this.select = root.querySelector('#scn-select')!;
    this.seedInput = root.querySelector('#scn-seed')!;
    this.desc = root.querySelector('#scn-desc')!;
    this.status = root.querySelector('#scn-status')!;
    this.clock = root.querySelector('#scn-clock')!;
    this.fileInput = root.querySelector('#scn-file')!;

    this.fillSelect();
    this.select.addEventListener('change', () => this.showChoice());
    this.seedInput.addEventListener('input', () => this.showChoice());
    root.querySelector('#scn-start')!.addEventListener('click', () => this.start());
    root.querySelector('#scn-load')!.addEventListener('click', () => this.fileInput.click());
    this.fileInput.addEventListener('change', () => this.loadFile());

    // A fresh random seed each visit; type your own to repeat a scenario exactly.
    this.seedInput.value = String(Math.floor(Math.random() * 100000));
    this.showChoice();
  }

  private fillSelect(selectIndex = 0): void {
    this.select.innerHTML = '';
    this.scenarios.forEach((s, i) => this.select.add(new Option(s.name, String(i))));
    this.select.add(new Option('Random scenario (from seed)', RANDOM));
    this.select.selectedIndex = selectIndex;
  }

  // The scenario currently chosen in the dropdown.
  private chosen(): Scenario {
    if (this.select.value === RANDOM) {
      const seed = Math.abs(Math.floor(Number(this.seedInput.value) || 0));
      return generateScenario(seed);
    }
    return this.scenarios[Number(this.select.value)];
  }

  private showChoice(): void {
    const isRandom = this.select.value === RANDOM;
    this.seedInput.disabled = !isRandom; // file scenarios use their own seed
    const s = this.chosen();
    if (!isRandom) this.seedInput.value = String(s.seed);
    const fog = s.fog ?? 0;
    const conditions = `${(s.timeOfDay ?? 'day').toUpperCase()} · ${fog === 0 ? 'clear' : `fog ${fog}`}`;
    this.desc.innerHTML = '';
    const cond = document.createElement('div');
    cond.className = 'scn-cond';
    cond.textContent = `Conditions: ${conditions}`;
    this.desc.append(s.description ?? '', cond);
  }

  private start(): void {
    this.onStart(this.chosen());
  }

  // Choose a scenario by its position in the list (1 = first) and start it.
  startByNumber(n: number): void {
    if (n < 1 || n > this.select.options.length) return;
    this.select.selectedIndex = n - 1;
    this.showChoice();
    this.start();
  }

  // Read a scenario JSON file picked by the user, check it, and add it to the list.
  private async loadFile(): Promise<void> {
    const file = this.fileInput.files?.[0];
    this.fileInput.value = ''; // allow loading the same file again
    if (!file) return;
    try {
      const scenario = parseScenario(JSON.parse(await file.text()));
      this.scenarios.push(scenario);
      this.fillSelect(this.scenarios.length - 1);
      this.showChoice();
      this.status.textContent = `Loaded "${scenario.name}". Press START.`;
    } catch (err) {
      this.status.textContent = `Could not load ${file.name}: ${(err as Error).message}`;
    }
  }

  // Called every frame to update the clock and progress text.
  update(dt: number, runner: ScenarioRunner, contactsLeft: number): void {
    this.timer += dt;
    if (this.timer < 0.25) return;
    this.timer = 0;

    if (!runner.scenario) {
      this.clock.textContent = '--:--';
      if (!this.status.textContent) this.status.textContent = 'Choose a scenario and press START.';
      return;
    }
    const t = Math.floor(runner.time);
    this.clock.textContent = `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
    this.status.textContent = runner.allLaunched && contactsLeft === 0
      ? `COMPLETE: "${runner.scenario.name}". All contacts resolved.`
      : `RUNNING: ${runner.launched}/${runner.total} contacts launched, ${contactsLeft} active.`;
  }
}
