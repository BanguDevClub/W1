import { type DriverSpec, PLAYER_DRIVER, type RaceConfig, TYRES } from '../game/config';
import { formatClock, formatLapTime, formatSectorTime } from '../game/format';
import type { RaceEvent, RaceSession, StandingRow } from '../game/race';
import type { TrackRuntime } from '../game/tracks';
import { icons } from './icons';

type ToastTone = 'info' | 'good' | 'warn' | 'bad' | 'purple' | 'accent';

interface ToastOptions {
  title: string;
  subtitle?: string;
  tone?: ToastTone;
  duration?: number;
  key?: string;
  cooldown?: number;
}

const SHIFT_LIGHT_COUNT = 15;
const SECTOR_IDS = ['hud-sector-1', 'hud-sector-2', 'hud-sector-3'] as const;

function setText(element: Element | null, text: string): void {
  if (element && element.textContent !== text) element.textContent = text;
}

function setBar(element: HTMLElement | null, fraction: number): void {
  if (!element) return;
  const value = `${Math.max(0, Math.min(1, fraction)) * 100}%`;
  if (element.style.width !== value) element.style.width = value;
}

function shiftLightThreshold(index: number): number {
  if (index < 5) return 0.46 + index * 0.05;
  if (index < 10) return 0.72 + (index - 5) * 0.042;
  return 0.93 + (index - 10) * 0.024;
}

export class HudView {
  readonly root: HTMLElement;
  private readonly toastStack: HTMLElement;

  private readonly elPos = { current: null as HTMLElement | null };
  private readonly elLap = { current: null as HTMLElement | null };
  private readonly els: Record<string, HTMLElement> = {};
  private readonly shiftLights: HTMLElement[] = [];
  private readonly mapDots = new Map<string, SVGCircleElement>();
  private readonly playerDot = { current: null as SVGCircleElement | null };
  private readonly recentToasts = new Map<string, number>();

  private towerTimer = 0;
  private minimapTimer = 0;
  private lightsOutTimer = 0;
  private lastLightsOn = -1;
  private toastCounter = 0;

  constructor(root: HTMLElement, toastStack: HTMLElement) {
    this.root = root;
    this.toastStack = toastStack;
    this.buildMarkup();
    this.cacheElements();
  }

  private buildMarkup(): void {
    this.root.innerHTML = /* html */ `
      <div class="hud-top">
        <div class="hud-session glass">
          <div class="hud-pos-block">
            <small>POSITION</small>
            <div><b id="hud-pos">P4</b><span id="hud-field-size">/ 20</span></div>
          </div>
          <div class="hud-divider"></div>
          <div class="hud-lap-block">
            <small>LAP</small>
            <div><b id="hud-lap">1 / 3</b><span id="hud-time">0:00.000</span></div>
          </div>
        </div>
        <div class="hud-top-center">
          <div class="hud-lap-strip glass">
            <div><small>LAST LAP</small><b id="hud-last">--:--.---</b></div>
            <div><small>BEST LAP</small><b id="hud-best">--:--.---</b></div>
            <div class="hud-sector"><small>S1</small><b id="hud-sector-1">--.---</b></div>
            <div class="hud-sector"><small>S2</small><b id="hud-sector-2">--.---</b></div>
            <div class="hud-sector"><small>S3</small><b id="hud-sector-3">--.---</b></div>
            <div class="hud-session-state"><small>SESSION</small><b id="hud-session-label"><i class="flag-dot"></i>GRID</b></div>
          </div>
          <div class="hud-metrics glass">
            <div><small>AVG SPEED</small><b><span id="hud-avg-speed">0</span> <i>KM/H</i></b></div>
            <div><small>CURVES</small><b id="hud-corner-time">0:00.0</b></div>
            <div><small>STRAIGHTS</small><b id="hud-straight-time">0:00.0</b></div>
          </div>
        </div>
        <div class="hud-top-right">
          <div class="hud-weather glass">
            <span class="hud-weather-icon" id="hud-weather-icon"></span>
            <div><b id="hud-weather-label">SUNNY · DRY</b><small id="hud-track-label">INTERLAGOS</small></div>
          </div>
          <button class="icon-btn glass hud-icon-btn" id="hud-pause-btn" type="button" aria-label="Pause race" title="Pause (Esc)">
            ${icons.pause}
          </button>
          <button class="icon-btn glass hud-icon-btn" id="hud-sound-btn" type="button" aria-label="Mute sound" title="Mute sound">
            <span class="sound-on">${icons.volumeOn}</span>
            <span class="sound-off">${icons.volumeOff}</span>
          </button>
        </div>
      </div>

      <div class="hud-left">
        <div class="timing-tower glass" aria-label="Live timing">
          <div class="tower-head"><span>LIVE TIMING</span><span>INTERVAL</span></div>
          <div class="tower-rows" id="hud-tower"></div>
        </div>
      </div>

      <div class="hud-right">
        <div class="minimap-card glass">
          <div class="minimap-head"><span>TRACK MAP</span><b id="hud-map-lap">L1</b></div>
          <svg id="hud-map" class="minimap" viewBox="0 0 100 100" aria-hidden="true"></svg>
        </div>
        <div class="systems-card glass">
          <div class="system-block" id="sys-tyres">
            <div class="sys-head">
              <span class="sys-icon">${icons.tyre}</span>
              <div class="sys-title"><b>TYRES</b><small id="hud-tyre-temp">--°C</small></div>
              <span class="tyre-badge" id="hud-tyre-badge">M</span>
            </div>
            <div class="sys-values"><b id="hud-tyre-wear">100%</b><span id="hud-tyre-compound">MEDIUM</span></div>
            <div class="meter"><i id="hud-tyre-bar"></i></div>
          </div>
          <div class="system-block" id="sys-fuel">
            <div class="sys-head">
              <span class="sys-icon">${icons.fuel}</span>
              <div class="sys-title"><b>FUEL</b><small id="hud-fuel-sub">0.0 L</small></div>
              <b class="sys-big" id="hud-fuel-pct">100%</b>
            </div>
            <div class="meter"><i id="hud-fuel-bar" class="amber"></i></div>
          </div>
          <div class="system-block" id="sys-damage">
            <div class="sys-head">
              <span class="sys-icon">${icons.wrench}</span>
              <div class="sys-title"><b>DAMAGE</b><small id="hud-damage-sub">BODY OK</small></div>
              <b class="sys-big" id="hud-damage-pct">0%</b>
            </div>
            <div class="meter"><i id="hud-damage-bar" class="red"></i></div>
          </div>
        </div>
      </div>

      <div class="hud-speed glass">
        <div class="speed-main">
          <span class="speed-value" id="hud-speed">0</span>
          <span class="speed-unit">KM/H</span>
        </div>
        <div class="gear-box">
          <small>GEAR</small>
          <b id="hud-gear">1</b>
          <span id="hud-gearbox">AUTO</span>
        </div>
        <div class="tach">
          <div class="shift-lights" id="hud-shift-lights" aria-hidden="true"></div>
          <div class="rpm-track"><i id="hud-rpm-bar"></i></div>
          <div class="pedal-row">
            <span>THR</span>
            <div class="pedal"><i id="hud-throttle-bar"></i></div>
            <span>BRK</span>
            <div class="pedal brake"><i id="hud-brake-bar"></i></div>
            <b class="shift-prompt" id="hud-shift-prompt">SHIFT UP</b>
          </div>
        </div>
      </div>

      <div class="hud-controls glass" id="hud-controls">
        <span><kbd>W</kbd><kbd>S</kbd> THROTTLE / BRAKE</span>
        <span><kbd>A</kbd><kbd>D</kbd> STEER</span>
        <span><kbd>SPACE</kbd> HANDBRAKE</span>
        <span id="hud-shift-hint"><kbd>E</kbd><kbd>Q</kbd> SHIFT</span>
        <span><kbd>C</kbd> CAMERA</span>
        <span><kbd>R</kbd> RECOVER</span>
        <span><kbd>ESC</kbd> PAUSE</span>
      </div>

      <div class="hud-wrongway is-hidden" id="hud-wrongway">
        <b>WRONG WAY</b><small>TURN AROUND</small>
      </div>

      <div class="start-lights is-hidden" id="start-lights" aria-hidden="true">
        <div class="lights-row"><i></i><i></i><i></i><i></i><i></i></div>
        <div class="lights-caption" id="lights-caption">FORMING GRID</div>
      </div>

      <div class="lights-out is-hidden" id="lights-out" aria-hidden="true">
        <b>LIGHTS OUT</b>
        <small>AND AWAY WE GO</small>
      </div>
    `;
  }

  private cacheElements(): void {
    const ids = [
      'hud-pos',
      'hud-field-size',
      'hud-lap',
      'hud-time',
      'hud-last',
      'hud-best',
      'hud-sector-1',
      'hud-sector-2',
      'hud-sector-3',
      'hud-avg-speed',
      'hud-corner-time',
      'hud-straight-time',
      'hud-session-label',
      'hud-weather-icon',
      'hud-weather-label',
      'hud-track-label',
      'hud-tower',
      'hud-map',
      'hud-map-lap',
      'hud-tyre-temp',
      'hud-tyre-badge',
      'hud-tyre-wear',
      'hud-tyre-compound',
      'hud-tyre-bar',
      'hud-fuel-sub',
      'hud-fuel-pct',
      'hud-fuel-bar',
      'hud-damage-sub',
      'hud-damage-pct',
      'hud-damage-bar',
      'hud-speed',
      'hud-gear',
      'hud-gearbox',
      'hud-shift-lights',
      'hud-rpm-bar',
      'hud-throttle-bar',
      'hud-brake-bar',
      'hud-shift-prompt',
      'hud-shift-hint',
      'hud-controls',
      'hud-wrongway',
      'start-lights',
      'lights-caption',
      'lights-out',
      'hud-pause-btn',
      'hud-sound-btn',
      'sys-tyres',
      'sys-fuel',
      'sys-damage',
      'hud-fuel-bar',
    ];
    for (const id of ids) {
      const node = this.root.querySelector<HTMLElement>(`#${id}`);
      if (node) this.els[id] = node;
    }
    this.elPos.current = this.els['hud-pos'] ?? null;
    this.elLap.current = this.els['hud-lap'] ?? null;

    const lights = this.els['hud-shift-lights'];
    if (lights) {
      lights.innerHTML = '';
      this.shiftLights.length = 0;
      for (let i = 0; i < SHIFT_LIGHT_COUNT; i++) {
        const dot = document.createElement('i');
        const band = i < 5 ? 'green' : i < 10 ? 'red' : 'blue';
        dot.className = `shift-dot ${band}`;
        lights.appendChild(dot);
        this.shiftLights.push(dot);
      }
    }
  }

  show(): void {
    this.root.classList.remove('is-hidden');
    this.root.setAttribute('aria-hidden', 'false');
  }

  hide(): void {
    this.root.classList.add('is-hidden');
    this.root.setAttribute('aria-hidden', 'true');
  }

  /** Prepare the HUD for a new race session. */
  build(race: RaceSession): void {
    this.clearToasts();
    this.recentToasts.clear();
    this.towerTimer = 0;
    this.minimapTimer = 0;
    this.lightsOutTimer = 0;
    this.lastLightsOn = -1;

    const config: RaceConfig = race.config;
    setText(this.els['hud-field-size'] ?? null, `/ ${race.totalCars}`);
    setText(
      this.els['hud-weather-label'] ?? null,
      race.weather === 'rain' ? 'RAIN · WET' : 'SUNNY · DRY',
    );
    const stageSuffix = race.sessionLabel === 'RACE' ? '' : ` · ${race.sessionLabel}`;
    setText(
      this.els['hud-track-label'] ?? null,
      `${race.track.def.name.toUpperCase()}${stageSuffix}`,
    );
    const weatherIcon = this.els['hud-weather-icon'];
    if (weatherIcon) weatherIcon.innerHTML = race.weather === 'rain' ? icons.rain : icons.sun;
    setText(this.els['hud-gearbox'] ?? null, config.gearbox === 'manual' ? 'MANUAL' : 'AUTO');
    const shiftHint = this.els['hud-shift-hint'];
    if (shiftHint) {
      shiftHint.innerHTML =
        config.gearbox === 'manual'
          ? '<kbd>E</kbd><kbd>Q</kbd> SHIFT'
          : '<kbd>E</kbd><kbd>Q</kbd> <span class="muted">AUTO</span>';
    }

    const tyre = TYRES[race.setup.tyre];
    setText(this.els['hud-tyre-badge'] ?? null, tyre.short);
    setText(this.els['hud-tyre-compound'] ?? null, tyre.label.toUpperCase());
    const badge = this.els['hud-tyre-badge'];
    if (badge) {
      badge.style.setProperty('--tyre-color', tyre.color);
      badge.style.color = tyre.color;
      badge.style.borderColor = tyre.color;
    }

    this.buildMinimap(race.track, race);
    setText(this.els['hud-last'] ?? null, formatLapTime(null));
    setText(this.els['hud-best'] ?? null, formatLapTime(null));
    setText(this.els['hud-time'] ?? null, formatLapTime(0));
    for (const id of SECTOR_IDS) setText(this.els[id] ?? null, '--.---');
    setText(this.els['hud-avg-speed'] ?? null, '0');
    setText(this.els['hud-corner-time'] ?? null, formatClock(0));
    setText(this.els['hud-straight-time'] ?? null, formatClock(0));
    this.els['start-lights']?.classList.remove('is-hidden');
    this.els['lights-out']?.classList.add('is-hidden');
    this.els['hud-wrongway']?.classList.add('is-hidden');
    this.updateTower(race);
  }

  private buildMinimap(track: TrackRuntime, race: RaceSession): void {
    const svg = this.els['hud-map'];
    if (!svg) return;
    const path = track.mapPath();
    svg.innerHTML = `
      <path class="minimap-halo" d="${path}" />
      <path class="minimap-line" d="${path}" />
    `;
    this.mapDots.clear();
    const drivers: DriverSpec[] = [
      PLAYER_DRIVER,
      ...race.aiRacers.map((racer) => racer.state.driver),
    ];
    for (const driver of drivers) {
      const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      const isPlayer = driver.isPlayer === true;
      dot.setAttribute('r', isPlayer ? '3.1' : '2.1');
      dot.setAttribute('fill', driver.primary);
      dot.setAttribute('class', isPlayer ? 'map-dot is-player' : 'map-dot');
      if (isPlayer) {
        dot.setAttribute('stroke', '#ffffff');
        dot.setAttribute('stroke-width', '0.9');
        this.playerDot.current = dot;
      } else {
        dot.setAttribute('stroke', 'rgba(5,7,10,0.85)');
        dot.setAttribute('stroke-width', '0.6');
      }
      svg.appendChild(dot);
      this.mapDots.set(driver.id, dot);
    }
    if (this.playerDot.current) svg.appendChild(this.playerDot.current);
  }

  update(race: RaceSession, dt: number, _time: number, paused: boolean): void {
    if (paused) return;
    const player = race.player;
    const phase = race.phase;

    if (this.lightsOutTimer > 0) {
      this.lightsOutTimer -= dt;
      if (this.lightsOutTimer <= 0) this.els['lights-out']?.classList.add('is-hidden');
    }

    const controls = this.els['hud-controls'];
    controls?.classList.toggle(
      'is-faded',
      phase === 'racing' && (race.raceTime > 9 || (race.raceTime > 3 && player.speed > 11)),
    );

    const speed = Math.round(player.speed * 3.6);
    setText(this.els['hud-speed'] ?? null, String(speed));
    setText(this.els['hud-gear'] ?? null, player.retired ? 'N' : String(player.gear));

    const rpmNorm = player.rpmNorm;
    for (let i = 0; i < this.shiftLights.length; i++) {
      const dot = this.shiftLights[i];
      if (!dot) continue;
      dot.classList.toggle('is-on', phase !== 'countdown' && rpmNorm >= shiftLightThreshold(i));
    }
    setBar(this.els['hud-rpm-bar'] ?? null, (rpmNorm - 0.2) / 0.84);
    setBar(this.els['hud-throttle-bar'] ?? null, player.throttle);
    setBar(this.els['hud-brake-bar'] ?? null, player.brake);
    const shiftPrompt = this.els['hud-shift-prompt'];
    if (shiftPrompt) {
      const showShift =
        race.gearbox === 'manual' &&
        phase === 'racing' &&
        player.gear < 8 &&
        rpmNorm >= 0.88 &&
        !player.retired;
      shiftPrompt.classList.toggle('is-on', showShift);
      shiftPrompt.classList.toggle('is-limiter', player.limiter);
    }

    const retired = phase === 'retired';
    setText(this.elPos.current, retired ? 'DNF' : `P${race.position}`);
    setText(this.elLap.current, `${race.currentLap} / ${race.laps}`);

    const clock =
      phase === 'countdown'
        ? 0
        : phase === 'finished' && race.summary
          ? race.summary.raceTime
          : phase === 'retired'
            ? race.raceTime
            : race.currentLapTime;
    setText(this.els['hud-time'] ?? null, formatLapTime(clock));
    setText(this.els['hud-last'] ?? null, formatLapTime(race.lastLap));
    setText(this.els['hud-best'] ?? null, formatLapTime(race.bestLap));

    for (let i = 0; i < 3; i++) {
      const id = SECTOR_IDS[i];
      const element = id ? (this.els[id] ?? null) : null;
      if (!element) continue;
      const current = race.currentSectors[i] ?? null;
      const best = race.bestSectors[i] ?? null;
      const live = current === null && race.phase === 'racing' && i === race.currentSector;
      let text = '--.---';
      if (current !== null) text = formatSectorTime(current);
      else if (live) text = formatSectorTime(race.currentSectorElapsed);
      else if (best !== null) text = formatSectorTime(best);
      setText(element, text);
      element.classList.toggle('is-live', live);
      element.classList.toggle(
        'is-best',
        current !== null && best !== null && current <= best + 1e-6,
      );
    }
    setText(this.els['hud-avg-speed'] ?? null, String(Math.round(race.averageSpeed * 3.6)));
    setText(this.els['hud-corner-time'] ?? null, formatClock(race.totalCornerTime));
    setText(this.els['hud-straight-time'] ?? null, formatClock(race.totalStraightTime));

    const sessionLabel = this.els['hud-session-label'];
    if (sessionLabel) {
      const state =
        phase === 'countdown'
          ? 'GRID'
          : retired
            ? 'RED FLAG'
            : phase === 'finished'
              ? 'CHEQUERED'
              : 'GREEN';
      const flagClass =
        phase === 'countdown'
          ? 'is-idle'
          : retired
            ? 'is-red'
            : phase === 'finished'
              ? 'is-chequered'
              : 'is-green';
      if (sessionLabel.dataset.state !== state) {
        sessionLabel.dataset.state = state;
        sessionLabel.innerHTML = `<i class="flag-dot ${flagClass}"></i>${state}`;
      }
    }

    // Start lights and caption.
    const lightsOverlay = this.els['start-lights'];
    if (lightsOverlay) {
      const counting = phase === 'countdown';
      lightsOverlay.classList.toggle('is-hidden', !counting);
      if (counting) {
        const lit = race.lightsOn;
        if (lit !== this.lastLightsOn) {
          this.lastLightsOn = lit;
          const bulbs = lightsOverlay.querySelectorAll<HTMLElement>('.lights-row i');
          bulbs.forEach((bulb, index) => {
            bulb.classList.toggle('is-on', index < lit);
          });
          const caption = this.els['lights-caption'];
          setText(
            caption ?? null,
            lit === 0 ? 'GET READY' : lit < 5 ? 'LIGHTS ON' : 'HOLD YOUR BREATH',
          );
        }
      }
    }

    // Tyres, fuel, damage.
    const tyreSpec = TYRES[race.setup.tyre];
    const wear = Math.max(0, Math.min(100, player.tyreWear));
    setText(this.els['hud-tyre-wear'] ?? null, `${Math.round(wear)}%`);
    setText(this.els['hud-tyre-temp'] ?? null, `${Math.round(player.tyreTemp)}°C`);
    setBar(this.els['hud-tyre-bar'] ?? null, wear / 100);
    const tyreSystem = this.els['sys-tyres'];
    if (tyreSystem) {
      tyreSystem.classList.toggle('is-warning', wear <= 25 && wear > 12);
      tyreSystem.classList.toggle('is-critical', wear <= 12);
    }
    const tyreBadge = this.els['hud-tyre-badge'];
    if (tyreBadge && tyreBadge.textContent !== tyreSpec.short) {
      setText(tyreBadge, tyreSpec.short);
      setText(this.els['hud-tyre-compound'] ?? null, tyreSpec.label.toUpperCase());
      tyreBadge.style.setProperty('--tyre-color', tyreSpec.color);
      tyreBadge.style.color = tyreSpec.color;
      tyreBadge.style.borderColor = tyreSpec.color;
    }

    const fuelPct = race.fuelPct;
    setText(this.els['hud-fuel-pct'] ?? null, `${Math.round(fuelPct)}%`);
    setText(this.els['hud-fuel-sub'] ?? null, `${player.fuel.toFixed(1)} L`);
    setBar(this.els['hud-fuel-bar'] ?? null, fuelPct / 100);
    const fuelSystem = this.els['sys-fuel'];
    if (fuelSystem) {
      fuelSystem.classList.toggle('is-warning', fuelPct <= 15 && fuelPct > 6);
      fuelSystem.classList.toggle('is-critical', fuelPct <= 6);
    }

    const damage = Math.max(0, Math.min(100, player.damage));
    setText(this.els['hud-damage-pct'] ?? null, `${Math.round(damage)}%`);
    setText(
      this.els['hud-damage-sub'] ?? null,
      damage >= 80 ? 'CRITICAL' : damage >= 55 ? 'DAMAGED' : damage >= 25 ? 'MINOR' : 'BODY OK',
    );
    setBar(this.els['hud-damage-bar'] ?? null, damage / 100);
    const damageSystem = this.els['sys-damage'];
    if (damageSystem) {
      damageSystem.classList.toggle('is-warning', damage >= 55 && damage < 80);
      damageSystem.classList.toggle('is-critical', damage >= 80);
    }

    // Wrong way warning.
    this.els['hud-wrongway']?.classList.toggle('is-hidden', !race.wrongWay);

    // Live timing & minimap at lower cadence.
    this.towerTimer -= dt;
    if (this.towerTimer <= 0) {
      this.towerTimer = 0.18;
      this.updateTower(race);
    }
    this.minimapTimer -= dt;
    if (this.minimapTimer <= 0) {
      this.minimapTimer = 0.04;
      this.updateMinimap(race);
    }
    setText(this.els['hud-map-lap'] ?? null, `L${race.currentLap}`);
  }

  private updateTower(race: RaceSession): void {
    const container = this.els['hud-tower'];
    if (!container) return;
    const rows = race.getStandings();
    container.innerHTML = rows
      .map((row: StandingRow) => {
        const classes = ['tower-row'];
        if (row.isPlayer) classes.push('is-player');
        if (row.finished) classes.push('is-finished');
        return `
          <div class="${classes.join(' ')}">
            <span class="tower-pos">${row.position}</span>
            <i class="tower-bar" style="background:${row.driver.primary}"></i>
            <span class="tower-code">${row.driver.code}</span>
            <span class="tower-team">${row.driver.team}</span>
            <span class="tower-gap">${row.gapText}</span>
          </div>
        `;
      })
      .join('');
  }

  private updateMinimap(race: RaceSession): void {
    const track = race.track;
    const player = race.player;
    const playerPoint = track.projectMap(player.x, player.z);
    if (this.playerDot.current) {
      this.playerDot.current.setAttribute('cx', playerPoint.x.toFixed(1));
      this.playerDot.current.setAttribute('cy', playerPoint.y.toFixed(1));
    }
    for (const racer of race.aiRacers) {
      const dot = this.mapDots.get(racer.state.driver.id);
      if (!dot) continue;
      const frame = track.sampleAt(racer.state.d);
      const x = frame.x + frame.nx * racer.state.lat;
      const z = frame.z + frame.nz * racer.state.lat;
      const point = track.projectMap(x, z);
      dot.setAttribute('cx', point.x.toFixed(1));
      dot.setAttribute('cy', point.y.toFixed(1));
    }
  }

  // -------------------------------------------------------------------------
  // Events & toasts
  // -------------------------------------------------------------------------

  processEvents(events: readonly RaceEvent[], race: RaceSession): void {
    for (const event of events) {
      switch (event.type) {
        case 'go': {
          this.lightsOutTimer = 1.15;
          this.els['start-lights']?.classList.add('is-hidden');
          this.els['lights-out']?.classList.remove('is-hidden');
          break;
        }
        case 'lapComplete': {
          if (event.finalLap) {
            this.pushToast({
              title: 'FINAL LAP',
              subtitle: 'Empty the tank. Leave nothing out there.',
              tone: 'accent',
              duration: 2800,
              key: 'final-lap',
              cooldown: 4000,
            });
          }
          if (event.sessionBest) {
            this.pushToast({
              title: `FASTEST LAP · ${formatLapTime(event.lapTime)}`,
              subtitle: `Lap ${event.lapsCompleted} · new session benchmark`,
              tone: 'purple',
              duration: 2600,
              key: 'lap-best',
              cooldown: 1200,
            });
          } else if (event.personalBest) {
            this.pushToast({
              title: `PERSONAL BEST · ${formatLapTime(event.lapTime)}`,
              subtitle: `Lap ${event.lapsCompleted} · keep building`,
              tone: 'good',
              duration: 2200,
              key: 'lap-pb',
              cooldown: 1000,
            });
          }
          break;
        }
        case 'fastestLap': {
          if (!event.isPlayer) {
            this.pushToast({
              title: `FASTEST LAP · ${event.driver.code}`,
              subtitle: `${event.driver.name} · ${formatLapTime(event.lapTime)}`,
              tone: 'purple',
              duration: 2200,
              key: 'fastest-lap',
              cooldown: 1800,
            });
          }
          break;
        }
        case 'positionChange': {
          if (event.gained) {
            this.pushToast({
              title: `P${event.position} · OVERTAKE`,
              subtitle:
                race.laps - race.lapsCompleted > 1 ? 'Keep the momentum' : 'Final lap — hold it',
              tone: 'good',
              duration: 1500,
              key: 'position',
              cooldown: 1500,
            });
          } else if (event.position > 1) {
            this.pushToast({
              title: `P${event.position} · POSITION LOST`,
              subtitle: 'Stay calm. Hit your marks.',
              tone: 'warn',
              duration: 1400,
              key: 'position',
              cooldown: 1700,
            });
          }
          break;
        }
        case 'wall': {
          if (event.damage >= 1.5) {
            this.pushToast({
              title: `WALL CONTACT · +${Math.round(event.damage)}% DAMAGE`,
              subtitle: 'Mind the barriers on exit',
              tone: 'bad',
              duration: 1700,
              key: 'wall',
              cooldown: 700,
            });
          }
          break;
        }
        case 'collision': {
          this.pushToast({
            title: `CAR CONTACT · +${Math.round(event.damage)}% DAMAGE`,
            subtitle: 'Give each other room',
            tone: 'bad',
            duration: 1800,
            key: 'collision',
            cooldown: 800,
          });
          break;
        }
        case 'offTrack': {
          this.pushToast({
            title: 'TRACK LIMITS',
            subtitle: 'Off the racing surface — grip and speed lost',
            tone: 'warn',
            duration: 1400,
            key: 'offtrack',
            cooldown: 3200,
          });
          break;
        }
        case 'tyreCritical': {
          this.pushToast({
            title: 'TYRES CRITICAL',
            subtitle: `${Math.round(race.player.tyreWear)}% life left — the cliff is here`,
            tone: 'bad',
            duration: 3000,
            key: 'tyre-critical',
            cooldown: 5000,
          });
          break;
        }
        case 'fuelLow': {
          this.pushToast({
            title: 'LOW FUEL',
            subtitle: `${race.player.fuel.toFixed(1)} L remaining — lift and coast`,
            tone: 'warn',
            duration: 2800,
            key: 'fuel-low',
            cooldown: 5000,
          });
          break;
        }
        case 'fuelEmpty': {
          this.pushToast({
            title: 'OUT OF FUEL',
            subtitle: 'Engine cut. Try to coast to the flag.',
            tone: 'bad',
            duration: 3200,
            key: 'fuel-empty',
            cooldown: 5000,
          });
          break;
        }
        case 'damageCritical': {
          this.pushToast({
            title: 'DAMAGE CRITICAL',
            subtitle: `${Math.round(race.player.damage)}% — pace and grip are badly reduced`,
            tone: 'bad',
            duration: 3000,
            key: 'damage-critical',
            cooldown: 5000,
          });
          break;
        }
        default:
          break;
      }
    }
  }

  pushToast(options: ToastOptions): void {
    const now = performance.now();
    if (options.key) {
      const last = this.recentToasts.get(options.key) ?? -Infinity;
      if (now - last < (options.cooldown ?? 1000)) return;
      this.recentToasts.set(options.key, now);
    }

    while (this.toastStack.children.length >= 3) {
      this.toastStack.firstElementChild?.remove();
    }

    const tone = options.tone ?? 'info';
    const duration = options.duration ?? 2400;
    const toast = document.createElement('div');
    toast.className = `toast toast-${tone}`;
    toast.dataset.toastId = String(++this.toastCounter);
    const line = document.createElement('i');
    line.className = 'toast-line';
    const copy = document.createElement('div');
    copy.className = 'toast-copy';
    const title = document.createElement('b');
    title.textContent = options.title;
    copy.appendChild(title);
    if (options.subtitle) {
      const sub = document.createElement('small');
      sub.textContent = options.subtitle;
      copy.appendChild(sub);
    }
    toast.append(line, copy);
    this.toastStack.appendChild(toast);

    window.setTimeout(() => {
      toast.classList.add('is-leaving');
      window.setTimeout(() => toast.remove(), 320);
    }, duration);
  }

  clearToasts(): void {
    this.toastStack.innerHTML = '';
  }
}
