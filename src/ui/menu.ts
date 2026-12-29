import {
  DIFFICULTIES,
  DIFFICULTY_ORDER,
  type Difficulty,
  DRY_TYRE_ORDER,
  type GearboxMode,
  GEARBOX_ORDER,
  GRAPHICS_ORDER,
  GRAPHICS_PRESETS,
  type GraphicsQuality,
  LAP_OPTIONS,
  type LapOption,
  MODE_ORDER,
  type RaceConfig,
  type RaceMode,
  resolveTyre,
  type TrackId,
  TYRES,
  type TyreCompound,
  type Weather,
  WEATHER_GRIP,
  WEATHER_LABELS,
  WEATHER_ORDER,
} from '../game/config';
import { getTrack, TRACK_ORDER } from '../game/tracks';
import { icons } from './icons';

export interface MenuHandlers {
  onTrack: (id: TrackId) => void;
  onMode: (mode: RaceMode) => void;
  onDifficulty: (difficulty: Difficulty) => void;
  onWeather: (weather: Weather) => void;
  onGearbox: (mode: GearboxMode) => void;
  onTyre: (tyre: TyreCompound) => void;
  onLaps: (laps: LapOption) => void;
  onGraphics: (quality: GraphicsQuality) => void;
  onStart: () => void;
}

function requireEl<T extends HTMLElement>(root: ParentNode, selector: string): T {
  const el = root.querySelector<T>(selector);
  if (!el) throw new Error(`W1 UI: missing element ${selector}`);
  return el;
}

function setText(root: ParentNode, selector: string, text: string): void {
  const el = root.querySelector(selector);
  if (el && el.textContent !== text) el.textContent = text;
}

const DIFFICULTY_PIPS: Record<Difficulty, number> = { baby: 1, easy: 2, medium: 3, hard: 4 };
const MODE_COPY: Record<RaceMode, { label: string; small: string; hint: string }> = {
  standard: {
    label: 'Single Race',
    small: '3 / 5 / 8 laps',
    hint: 'One standalone race at your chosen distance.',
  },
  'grand-prix': {
    label: 'Grand Prix',
    small: 'Q3 · S5 · F10',
    hint: 'Three practice laps set the grid, then a 5-lap sprint and a 10-lap feature.',
  },
};
const GRAPHICS_TAGS: Record<GraphicsQuality, string> = {
  low: 'FAST',
  medium: 'BALANCED',
  high: 'RICH',
  ultra: 'MAX',
};
const WEATHER_COPY: Record<Weather, { label: string; sub: string }> = {
  sunny: { label: 'Sunny', sub: 'Dry · 100% grip' },
  rain: { label: 'Rain', sub: 'Wet · 68% grip' },
};

export class MenuView {
  private readonly root: HTMLElement;
  private readonly handlers: MenuHandlers;

  constructor(root: HTMLElement, handlers: MenuHandlers) {
    this.root = root;
    this.handlers = handlers;
    this.buildOptions();
    this.bind();
  }

  private buildOptions(): void {
    const trackOptions = requireEl(this.root, '#track-options');
    trackOptions.innerHTML = TRACK_ORDER.map((id) => {
      const track = getTrack(id);
      const startFrame = track.sampleAt(0);
      const startPoint = track.projectMap(startFrame.x, startFrame.z);
      return /* html */ `
        <button class="track-card" type="button" data-track="${id}" aria-pressed="false">
          <span class="track-card-map" aria-hidden="true">
            <svg viewBox="0 0 100 100">
              <path class="map-shadow" d="${track.mapPath()}" />
              <path class="map-trace" d="${track.mapPath()}" />
              <circle class="map-start" cx="${startPoint.x.toFixed(1)}" cy="${startPoint.y.toFixed(1)}" r="2.3" />
            </svg>
          </span>
          <span class="track-card-copy">
            <small>${track.def.countryCode} · ${track.def.turns} TURNS</small>
            <b>${track.def.shortName}</b>
            <span>${track.def.city}</span>
          </span>
          <span class="track-card-index">0${TRACK_ORDER.indexOf(id) + 1}</span>
        </button>
      `;
    }).join('');

    const modeOptions = requireEl(this.root, '#mode-options');
    modeOptions.innerHTML = MODE_ORDER.map((id) => {
      const copy = MODE_COPY[id];
      return /* html */ `
        <button class="opt-btn opt-mode" type="button" data-mode="${id}" aria-pressed="false">
          <b>${copy.label}</b>
          <small>${copy.small}</small>
        </button>
      `;
    }).join('');

    const difficultyOptions = requireEl(this.root, '#difficulty-options');
    difficultyOptions.innerHTML = DIFFICULTY_ORDER.map((id) => {
      const preset = DIFFICULTIES[id];
      const pips = [1, 2, 3, 4]
        .map((n) => `<i class="${n <= DIFFICULTY_PIPS[id] ? 'is-on' : ''}"></i>`)
        .join('');
      return /* html */ `
        <button class="opt-btn opt-difficulty" type="button" data-difficulty="${id}" aria-pressed="false">
          <span class="pips" aria-hidden="true">${pips}</span>
          <b>${preset.label}</b>
          <small>${preset.sublabel}</small>
        </button>
      `;
    }).join('');

    const weatherOptions = requireEl(this.root, '#weather-options');
    weatherOptions.innerHTML = WEATHER_ORDER.map((id) => {
      const copy = WEATHER_COPY[id];
      return /* html */ `
        <button class="opt-btn opt-weather" type="button" data-weather="${id}" aria-pressed="false">
          <span class="opt-icon">${id === 'sunny' ? icons.sun : icons.rain}</span>
          <span class="opt-copy">
            <b>${copy.label}</b>
            <small>${copy.sub}</small>
          </span>
        </button>
      `;
    }).join('');

    const gearboxOptions = requireEl(this.root, '#gearbox-options');
    gearboxOptions.innerHTML = GEARBOX_ORDER.map((id) => {
      const isAuto = id === 'auto';
      return /* html */ `
        <button class="opt-btn opt-compact" type="button" data-gearbox="${id}" aria-pressed="false">
          <b>${isAuto ? 'Auto' : 'Manual'}</b>
          <small>${isAuto ? 'Shift assist' : 'E / Q shift'}</small>
        </button>
      `;
    }).join('');

    const lapsOptions = requireEl(this.root, '#laps-options');
    lapsOptions.innerHTML = LAP_OPTIONS.map((option) => {
      return /* html */ `
        <button class="opt-btn opt-compact" type="button" data-laps="${option.laps}" aria-pressed="false">
          <b>${option.laps}</b>
          <small>${option.label}</small>
        </button>
      `;
    }).join('');

    const tyreOptions = requireEl(this.root, '#tyre-options');
    tyreOptions.innerHTML = DRY_TYRE_ORDER.map((id) => {
      const spec = TYRES[id];
      return /* html */ `
        <button class="opt-btn opt-tyre" type="button" data-tyre="${id}" aria-pressed="false" title="${spec.description}">
          <span class="tyre-swatch" style="--tyre-color:${spec.color}"></span>
          <b>${spec.label}</b>
        </button>
      `;
    }).join('');

    const graphicsOptions = requireEl(this.root, '#graphics-options');
    graphicsOptions.innerHTML = GRAPHICS_ORDER.map((id) => {
      const preset = GRAPHICS_PRESETS[id];
      return /* html */ `
        <button class="opt-btn opt-compact" type="button" data-graphics="${id}" aria-pressed="false">
          <b>${preset.label}</b>
          <small>${GRAPHICS_TAGS[id]}</small>
        </button>
      `;
    }).join('');
  }

  private bind(): void {
    const trackOptions = requireEl(this.root, '#track-options');
    trackOptions.addEventListener('click', (event) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-track]');
      const value = button?.dataset.track as TrackId | undefined;
      if (value) this.handlers.onTrack(value);
    });

    const bindGroup = (selector: string, attr: string, callback: (value: string) => void) => {
      const container = requireEl(this.root, selector);
      container.addEventListener('click', (event) => {
        const button = (event.target as HTMLElement).closest<HTMLButtonElement>(
          `button[data-${attr}]`,
        );
        if (button?.disabled) return;
        const value = button?.dataset[attr];
        if (value) callback(value);
      });
    };

    bindGroup('#mode-options', 'mode', (value) => this.handlers.onMode(value as RaceMode));
    bindGroup('#difficulty-options', 'difficulty', (value) =>
      this.handlers.onDifficulty(value as Difficulty),
    );
    bindGroup('#weather-options', 'weather', (value) => this.handlers.onWeather(value as Weather));
    bindGroup('#gearbox-options', 'gearbox', (value) =>
      this.handlers.onGearbox(value as GearboxMode),
    );
    bindGroup('#tyre-options', 'tyre', (value) => this.handlers.onTyre(value as TyreCompound));
    bindGroup('#laps-options', 'laps', (value) => {
      const parsed = Number(value);
      if (parsed === 3 || parsed === 5 || parsed === 8) this.handlers.onLaps(parsed);
    });
    bindGroup('#graphics-options', 'graphics', (value) =>
      this.handlers.onGraphics(value as GraphicsQuality),
    );

    requireEl<HTMLButtonElement>(this.root, '#start-race').addEventListener('click', () => {
      this.handlers.onStart();
    });
  }

  update(config: RaceConfig): void {
    const track = getTrack(config.trackId);
    const isGrandPrix = config.mode === 'grand-prix';
    this.setActiveGroup('#track-options', 'track', config.trackId);
    this.setActiveGroup('#mode-options', 'mode', config.mode);
    this.setActiveGroup('#difficulty-options', 'difficulty', config.difficulty);
    this.setActiveGroup('#weather-options', 'weather', config.weather);
    this.setActiveGroup('#gearbox-options', 'gearbox', config.gearbox);
    this.setActiveGroup('#laps-options', 'laps', String(config.laps));
    this.setActiveGroup('#graphics-options', 'graphics', config.graphics);
    this.root.querySelector<HTMLElement>('#laps-block')?.classList.toggle('is-hidden', isGrandPrix);
    this.root.querySelector<HTMLElement>('#gp-plan')?.classList.toggle('is-hidden', !isGrandPrix);

    const effectiveTyre = resolveTyre(config.weather, config.tyre);
    this.setActiveGroup('#tyre-options', 'tyre', config.tyre === 'wet' ? 'medium' : config.tyre);
    const tyreButtons = this.root.querySelectorAll<HTMLButtonElement>(
      '#tyre-options button[data-tyre]',
    );
    tyreButtons.forEach((button) => {
      button.disabled = config.weather === 'rain';
    });

    const tyreLock = requireEl(this.root, '#tyre-lock');
    const tyreOptions = requireEl(this.root, '#tyre-options');
    const isRain = config.weather === 'rain';
    tyreLock.classList.toggle('is-hidden', !isRain);
    tyreOptions.classList.toggle('is-hidden', isRain);

    setText(this.root, '#hero-country', track.def.countryCode);
    setText(this.root, '#hero-track', track.def.name);
    setText(this.root, '#hero-city', `${track.def.city} · ${track.def.country}`);
    setText(this.root, '#hero-tagline', track.def.tagline);
    setText(this.root, '#hero-length', `${(track.length / 1000).toFixed(3)} km`);
    setText(this.root, '#hero-turns', String(track.def.turns));
    setText(this.root, '#hero-laps', isGrandPrix ? '3+5+10' : String(config.laps));
    setText(this.root, '#hero-grip', `${Math.round(WEATHER_GRIP[config.weather] * 100)}%`);

    const difficulty = DIFFICULTIES[config.difficulty];
    setText(this.root, '#mode-hint', MODE_COPY[config.mode].hint);
    setText(this.root, '#difficulty-hint', difficulty.description);
    setText(this.root, '#graphics-hint', GRAPHICS_PRESETS[config.graphics].description);
    setText(this.root, '#tyre-note', isRain ? 'FULL WET MANDATORY' : 'DRY COMPOUND');

    const tyreLabel = TYRES[effectiveTyre].label;
    const distance = isGrandPrix ? 'Q3 · Sprint 5 · Feature 10' : `${config.laps} laps`;
    const summary = `${track.def.shortName} · ${isGrandPrix ? 'Grand Prix' : 'Single Race'} · ${
      difficulty.label
    } · ${WEATHER_LABELS[config.weather]} · ${config.gearbox === 'auto' ? 'Auto' : 'Manual'} · ${tyreLabel} · ${distance}`;
    setText(this.root, '#setup-summary', summary);
    setText(
      this.root,
      '#start-race .start-label b',
      isGrandPrix ? 'START GRAND PRIX' : 'START RACE',
    );
    setText(
      this.root,
      '#start-race .start-label small',
      isGrandPrix
        ? `GRID P4 · 20 CARS · GRAND PRIX WEEKEND`
        : `GRID P4 · ${difficulty.label.toUpperCase()} AI · ${config.laps} LAPS`,
    );
  }

  private setActiveGroup(containerSelector: string, attr: string, value: string): void {
    const container = requireEl(this.root, containerSelector);
    const buttons = container.querySelectorAll<HTMLButtonElement>(`button[data-${attr}]`);
    buttons.forEach((button) => {
      const active = button.dataset[attr] === value;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }
}
