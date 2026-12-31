import '@fontsource-variable/inter';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/barlow-condensed/latin-800.css';
import '@fontsource/barlow-condensed/latin-900.css';
import './styles.css';
import { AudioEngine, type AudioTelemetry } from './game/audio';
import {
  DIFFICULTIES,
  type Difficulty,
  type GearboxMode,
  GRAPHICS_ORDER,
  GRAPHICS_PRESETS,
  type GraphicsQuality,
  type LapOption,
  REPO_URL,
  type RaceConfig,
  type RaceMode,
  type TrackId,
  TYRES,
  type TyreCompound,
  type Weather,
} from './game/config';
import { formatClock, formatLapTime, formatSectorTime, ordinal } from './game/format';
import { RaceSession, type RaceEvent, type ResultRow } from './game/race';
import { getTrack } from './game/tracks';
import { GP_STAGE_LABELS, GP_STAGE_LAPS, GrandPrixWeekend } from './game/weekend';
import { GameWorld } from './game/world';
import { loadPreferences, type Preferences, savePreferences } from './settings';
import { HudView } from './ui/hud';
import { icons } from './ui/icons';
import { MenuView } from './ui/menu';
import { isTouchDevice, MobileControls } from './ui/mobileControls';
import { buildShellHtml } from './ui/shell';
import { TelemetryDashboard } from './ui/telemetryDashboard';

type Screen = 'menu' | 'countdown' | 'racing' | 'paused' | 'results';

function requireAppRoot(): HTMLElement {
  const root = document.getElementById('app');
  if (!root) throw new Error('W1: #app root is missing');
  return root;
}

const app = requireAppRoot();
const touchDevice = isTouchDevice();
app.classList.toggle('is-touch', touchDevice);

const prefs: Preferences = loadPreferences();
let config: RaceConfig = { ...prefs.config };
let world: GameWorld | null = null;
let race: RaceSession | null = null;
let weekend: GrandPrixWeekend | null = null;
let menu: MenuView | null = null;
let hud: HudView | null = null;
let mobile: MobileControls | null = null;
let telemetry: TelemetryDashboard | null = null;
let audio: AudioEngine | null = null;
let screen: Screen = 'menu';
let pausedFrom: 'countdown' | 'racing' = 'racing';
let lastFrame = performance.now();
let elapsed = 0;
const keys = new Set<string>();

const DRIVE_KEYS: Record<string, true> = {
  KeyW: true,
  KeyA: true,
  KeyS: true,
  KeyD: true,
  KeyE: true,
  KeyQ: true,
  KeyR: true,
  KeyC: true,
  KeyP: true,
  ArrowUp: true,
  ArrowDown: true,
  ArrowLeft: true,
  ArrowRight: true,
  Space: true,
};

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`W1: missing #${id}`);
  return el as T;
}

function randomSeed(): number {
  try {
    const value = crypto.getRandomValues(new Uint32Array(1))[0];
    if (typeof value === 'number') return value >>> 0;
  } catch {
    // fall through
  }
  return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('button, a, input, select, textarea') !== null;
}

// ---------------------------------------------------------------------------
// UI helpers
// ---------------------------------------------------------------------------

function syncSoundUi(): void {
  if (!audio) return;
  const muted = prefs.muted;
  const buttons = document.querySelectorAll<HTMLButtonElement>('#sound-toggle, #hud-sound-btn');
  buttons.forEach((button) => {
    button.classList.toggle('is-muted', muted);
    button.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
    button.setAttribute('aria-pressed', muted ? 'true' : 'false');
    button.title = muted ? 'Unmute sound' : 'Mute sound';
  });
}

function toggleMute(): void {
  prefs.muted = !prefs.muted;
  savePreferences(prefs);
  if (audio) {
    if (!prefs.muted) audio.unlock();
    audio.setMuted(prefs.muted);
  }
  syncSoundUi();
}

function setScreen(next: Screen): void {
  screen = next;
  app.dataset.screen = next;
  const pauseOverlay = byId('pause');
  const resultsOverlay = byId('results');
  pauseOverlay.classList.toggle('is-hidden', next !== 'paused');
  resultsOverlay.classList.toggle('is-hidden', next !== 'results');
  if (hud) {
    if (next === 'menu') hud.hide();
    else hud.show();
  }
  if (telemetry?.isOpen && next !== 'paused' && next !== 'results') telemetry.close();
  if (next === 'menu' || next === 'paused' || next === 'results') {
    keys.clear();
    mobile?.reset();
  }
}

function updateConfig(patch: Partial<RaceConfig>, rebuildScene: boolean): void {
  config = { ...config, ...patch };
  delete config.seed;
  prefs.config = { ...config };
  savePreferences(prefs);
  if (rebuildScene) {
    world?.showPreview(config.trackId, config.weather, config.graphics);
  }
  menu?.update(config);
}

// ---------------------------------------------------------------------------
// Race lifecycle
// ---------------------------------------------------------------------------

function beginSession(raceSession: RaceSession): void {
  if (!world || !audio) return;
  race = raceSession;
  mobile?.reset();
  mobile?.setManual(raceSession.gearbox === 'manual');
  hideResults();
  audio.unlock();
  audio.setMuted(prefs.muted);
  audio.setPaused(false);
  audio.startRace(raceSession.weather);
  world.startRace(raceSession);
  hud?.build(raceSession);
  pausedFrom = 'countdown';
  setScreen('countdown');
  lastFrame = performance.now();
}

function startNewRace(): void {
  void mobile?.requestSensorPermission();
  const seed = randomSeed();
  if (config.mode === 'grand-prix') {
    weekend = new GrandPrixWeekend({ ...config, seed });
    beginSession(weekend.session);
    return;
  }
  weekend = null;
  beginSession(new RaceSession({ ...config, seed }));
}

function openTelemetryDashboard(): void {
  if (!race || !telemetry) return;
  telemetry.open({
    sessionLabel: race.sessionLabel,
    trackName: race.track.def.name,
    weatherLabel: race.weather === 'rain' ? 'Wet' : 'Dry',
    totalLaps: race.laps,
    raceTime: race.summary?.raceTime ?? race.raceTime,
    isFinal: race.summary !== null,
    drivers: race.summary?.driverMetrics ?? race.getDriverMetrics(),
  });
}

function restartCurrentRace(): void {
  if (weekend) {
    beginSession(weekend.restartStage());
    return;
  }
  startNewRace();
}

function advanceResults(): void {
  if (weekend && race && weekend.session === race && race.summary && !weekend.isFinalStage) {
    if (weekend.results[weekend.stage]) return;
    const next = weekend.advance();
    if (next) beginSession(next);
    return;
  }
  startNewRace();
}

function pauseRace(): void {
  if (!race || (screen !== 'racing' && screen !== 'countdown')) return;
  pausedFrom = screen;
  race.resetInput();
  keys.clear();
  audio?.setPaused(true);
  updatePauseContent(race);
  updatePauseGraphics();
  setScreen('paused');
  lastFrame = performance.now();
}

function resumeRace(): void {
  if (!race || screen !== 'paused') return;
  audio?.unlock();
  audio?.setPaused(false);
  setScreen(pausedFrom);
  lastFrame = performance.now();
}

function goToGarage(): void {
  audio?.stopRace();
  audio?.setPaused(false);
  race = null;
  weekend = null;
  hideResults();
  keys.clear();
  setScreen('menu');
  world?.showPreview(config.trackId, config.weather, config.graphics);
  menu?.update(config);
  lastFrame = performance.now();
}

function updatePauseContent(raceSession: RaceSession): void {
  const track = raceSession.track;
  const p = raceSession.player;
  const stage = raceSession.sessionLabel === 'RACE' ? '' : ` · ${raceSession.sessionLabel}`;
  byId('pause-sub').textContent =
    `${track.def.name}${stage} · Lap ${raceSession.currentLap} / ${raceSession.laps} · ${
      raceSession.weather === 'rain' ? 'Wet' : 'Dry'
    } · ${DIFFICULTIES[raceSession.config.difficulty].label} AI`;
  byId('pause-pos').textContent =
    raceSession.phase === 'retired' ? 'DNF' : `P${raceSession.position}`;
  byId('restart-btn').textContent = weekend ? 'Restart session' : 'Restart race';
  const tyre = TYRES[raceSession.setup.tyre];
  const sectors = raceSession.bestSectors;
  byId('pause-stats').innerHTML = `
    <div><small>BEST LAP</small><b>${formatLapTime(raceSession.bestLap)}</b></div>
    <div><small>AVG SPEED</small><b>${Math.round(raceSession.averageSpeed * 3.6)} <i>KM/H</i></b></div>
    <div><small>TOP SPEED</small><b>${Math.round(raceSession.topSpeed * 3.6)} <i>KM/H</i></b></div>
    <div><small>S1 BEST</small><b>${formatSectorTime(sectors[0])}</b></div>
    <div><small>S2 BEST</small><b>${formatSectorTime(sectors[1])}</b></div>
    <div><small>S3 BEST</small><b>${formatSectorTime(sectors[2])}</b></div>
    <div><small>CURVES</small><b>${formatClock(raceSession.totalCornerTime)}</b></div>
    <div><small>STRAIGHTS</small><b>${formatClock(raceSession.totalStraightTime)}</b></div>
    <div><small>TYRES</small><b>${tyre.label} · ${Math.round(p.tyreWear)}%</b></div>
    <div><small>FUEL</small><b>${p.fuel.toFixed(1)} L · ${Math.round(raceSession.fuelPct)}%</b></div>
    <div><small>DAMAGE</small><b>${Math.round(p.damage)}%</b></div>
  `;
}

function updatePauseGraphics(): void {
  const container = byId('pause-graphics-options');
  container.querySelectorAll<HTMLButtonElement>('button[data-graphics]').forEach((button) => {
    const active = button.dataset.graphics === config.graphics;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}

function changeGraphicsDuringPause(value: GraphicsQuality): void {
  if (value === config.graphics) return;
  config = { ...config, graphics: value };
  delete config.seed;
  prefs.config = { ...config };
  savePreferences(prefs);
  if (race) {
    race.config.graphics = value;
    world?.setGraphics(value, race);
  }
  updatePauseGraphics();
  menu?.update(config);
  if (hud) {
    hud.pushToast({
      title: `GRAPHICS · ${GRAPHICS_PRESETS[value].label.toUpperCase()}`,
      subtitle: GRAPHICS_PRESETS[value].description,
      tone: 'info',
      duration: 1800,
      key: 'graphics',
      cooldown: 400,
    });
  }
}

function hideResults(): void {
  byId('results').classList.add('is-hidden');
}

function resultRowHtml(row: ResultRow): string {
  const classes = ['result-row'];
  if (row.isPlayer) classes.push('is-player');
  if (row.status === 'retired') classes.push('is-retired');
  if (row.fastestLap) classes.push('has-fastest');
  const pos = row.position !== null ? String(row.position).padStart(2, '0') : '—';
  const name = row.driver.isPlayer ? 'You' : row.driver.name;
  return `
    <tr class="${classes.join(' ')}">
      <td class="res-pos">${pos}</td>
      <td class="res-driver">
        <i class="res-bar" style="background:${row.driver.primary}"></i>
        <div>
          <b>${name}${row.isPlayer ? '<em>YOU</em>' : ''}${row.fastestLap ? '<span class="fl-chip">FL</span>' : ''}</b>
          <small>${row.driver.team} · #${row.driver.number}</small>
        </div>
      </td>
      <td class="res-best">${formatLapTime(row.bestLap)}</td>
      <td class="res-time">${row.timeText}</td>
      <td class="res-gap">${row.gapText}</td>
    </tr>
  `;
}

function showResults(raceSession: RaceSession): void {
  const summary = raceSession.summary;
  if (!summary) return;
  const track = getTrack(summary.trackId);
  const isQualifying = summary.sessionKind === 'qualifying';
  const activeWeekend = weekend?.session === raceSession ? weekend : null;
  const nextStage = activeWeekend?.nextStage ?? null;
  const fieldSize = summary.rows.length;
  audio?.stopRace();
  audio?.setPaused(false);
  keys.clear();
  raceSession.resetInput();

  const overlay = byId('results');
  let eyebrow = `${summary.weather === 'rain' ? 'WET GRAND PRIX' : 'CHEQUERED FLAG'} · ${track.def.name.toUpperCase()}`;
  if (isQualifying) {
    eyebrow = `QUALIFYING · ${track.def.name.toUpperCase()}`;
  } else if (activeWeekend && raceSession.sessionLabel === 'SPRINT') {
    eyebrow = `SPRINT · ${track.def.name.toUpperCase()}`;
  } else if (activeWeekend && raceSession.sessionLabel === 'FEATURE') {
    eyebrow = `${summary.weather === 'rain' ? 'WET GRAND PRIX' : 'GRAND PRIX'} · ${track.def.name.toUpperCase()}`;
  }
  byId('results-eyebrow').textContent = eyebrow;

  let titleText: string = summary.headline;
  if (summary.headline === 'POLE') titleText = 'POLE POSITION';
  else if (isQualifying && summary.headline === 'CLASSIFIED') titleText = 'QUALIFYING CLASSIFIED';
  else if (
    summary.headline === 'VICTORY' &&
    activeWeekend &&
    raceSession.sessionLabel === 'FEATURE'
  ) {
    titleText = 'GRAND PRIX VICTORY';
  }
  const title = byId('results-title');
  title.innerHTML = `${titleText}<span>.</span>`;
  const badge = byId('results-badge');
  badge.classList.toggle('is-dnf', summary.headline === 'RETIRED');
  byId('results-pos').textContent =
    summary.headline === 'RETIRED' ? 'DNF' : `P${summary.position ?? '—'}`;

  const difficulty = DIFFICULTIES[summary.difficulty].label;
  const sub = byId('results-sub');
  if (isQualifying) {
    const practiceCount = summary.stats.lapTimes.length;
    const gridText =
      summary.headline === 'RETIRED' || summary.position === null
        ? 'Retired — no grid position'
        : `${ordinal(summary.position)} of ${fieldSize}`;
    sub.textContent = `${gridText} · ${practiceCount} practice ${
      practiceCount === 1 ? 'lap' : 'laps'
    } · Best ${formatLapTime(summary.stats.bestLap)} · ${track.def.name} · ${difficulty} AI`;
  } else if (summary.headline === 'RETIRED') {
    const reason = summary.reason === 'fuel' ? 'Out of fuel' : 'Retired with damage';
    sub.textContent = `${reason} · Lap ${Math.min(
      summary.totalLaps,
      summary.stats.lapsCompleted + 1,
    )} of ${summary.totalLaps} · ${track.def.name} · ${difficulty} AI`;
  } else {
    const sprintPrefix = activeWeekend && raceSession.sessionLabel === 'SPRINT' ? 'Sprint · ' : '';
    sub.textContent = `${sprintPrefix}${summary.position ? ordinal(summary.position) : '—'} of ${fieldSize} · ${
      summary.totalLaps
    } laps · ${formatLapTime(summary.raceTime)} · ${track.def.name} · ${difficulty} AI · ${
      summary.weather === 'rain' ? 'Wet' : 'Sunny'
    }`;
  }

  byId('results-body').innerHTML = summary.rows.map(resultRowHtml).join('');

  const fastestCard = byId('fastest-card');
  if (isQualifying) {
    const laps = summary.stats.lapTimes;
    const lapList =
      laps.length > 0
        ? laps.map((time, index) => `P${index + 1} ${formatLapTime(time)}`).join(' · ')
        : 'No timed lap';
    const poleNote = summary.fastestLap ? ` · ${summary.fastestLap.driver.code} ON POLE` : '';
    fastestCard.innerHTML = `
      <div class="fastest-icon">${icons.flag}</div>
      <div>
        <small>PRACTICE TIMES${poleNote}</small>
        <b>${formatLapTime(summary.stats.bestLap)}</b>
        <span>${lapList}</span>
      </div>
    `;
  } else if (summary.fastestLap) {
    const fl = summary.fastestLap;
    fastestCard.innerHTML = `
      <div class="fastest-icon">${icons.flag}</div>
      <div>
        <small>FASTEST LAP</small>
        <b>${formatLapTime(fl.time)}</b>
        <span>${fl.driver.code} · ${fl.driver.isPlayer ? 'You' : fl.driver.name} · Lap ${fl.lapNumber}</span>
      </div>
    `;
  } else {
    fastestCard.innerHTML = `
      <div class="fastest-icon">${icons.flag}</div>
      <div><small>FASTEST LAP</small><b>—</b><span>No flying lap completed</span></div>
    `;
  }

  const stats = summary.stats;
  const sectors = stats.bestSectors;
  byId('results-stats').innerHTML = `
    <div><small>BEST LAP</small><b>${formatLapTime(stats.bestLap)}</b></div>
    <div><small>AVG SPEED</small><b>${Math.round(stats.averageSpeedKmh)} <i>KM/H</i></b></div>
    <div><small>TOP SPEED</small><b>${Math.round(stats.topSpeedKmh)} <i>KM/H</i></b></div>
    <div><small>LAPS LED</small><b>${stats.lapsLed}</b></div>
    <div><small>BEST S1</small><b>${formatSectorTime(sectors[0])}</b></div>
    <div><small>BEST S2</small><b>${formatSectorTime(sectors[1])}</b></div>
    <div><small>BEST S3</small><b>${formatSectorTime(sectors[2])}</b></div>
    <div><small>CURVES</small><b>${formatClock(stats.cornerTime)}</b></div>
    <div><small>STRAIGHTS</small><b>${formatClock(stats.straightTime)}</b></div>
    <div><small>FUEL LEFT</small><b>${stats.fuelRemaining.toFixed(1)} <i>L</i></b></div>
    <div><small>TYRES LEFT</small><b>${Math.round(stats.tyreWear)}<i>%</i></b></div>
    <div><small>DAMAGE</small><b>${Math.round(stats.damage)}<i>%</i></b></div>
  `;

  const primaryLabel = byId('results-primary-label');
  if (nextStage) {
    primaryLabel.innerHTML = `${icons.flag} Start ${GP_STAGE_LABELS[nextStage]} · ${GP_STAGE_LAPS[nextStage]} laps`;
  } else if (activeWeekend) {
    primaryLabel.innerHTML = `${icons.flag} New Grand Prix`;
  } else {
    primaryLabel.innerHTML = `${icons.flag} Race again`;
  }

  overlay.classList.remove('is-hidden');
  setScreen('results');
  lastFrame = performance.now();
  window.setTimeout(() => {
    if (screen === 'results')
      byId<HTMLButtonElement>('race-again-btn').focus({ preventScroll: true });
  }, 80);
}

// ---------------------------------------------------------------------------
// Input & events
// ---------------------------------------------------------------------------

function currentInput(): { throttle: number; brake: number; steer: number; handbrake: boolean } {
  const touch = mobile?.getInput();
  const keyThrottle = keys.has('KeyW') || keys.has('ArrowUp');
  const keyBrake = keys.has('KeyS') || keys.has('ArrowDown');
  const keyLeft = keys.has('KeyA') || keys.has('ArrowLeft');
  const keyRight = keys.has('KeyD') || keys.has('ArrowRight');
  return {
    throttle: keyThrottle || (touch?.throttle ?? 0) > 0 ? 1 : 0,
    brake: keyBrake || (touch?.brake ?? 0) > 0 ? 1 : 0,
    steer: keyLeft || keyRight ? (keyLeft ? 1 : 0) - (keyRight ? 1 : 0) : (touch?.steer ?? 0),
    handbrake: keys.has('Space') || touch?.handbrake === true,
  };
}

function buildAudioState(raceSession: RaceSession): AudioTelemetry {
  const p = raceSession.player;
  return {
    active: raceSession.phase === 'countdown' || raceSession.phase === 'racing',
    throttle: p.throttle,
    rpmNorm: p.rpmNorm,
    speedRatio: p.speed / Math.max(raceSession.setup.vmax, 1),
    slip: p.slip,
    offTrack: p.offTrack,
    scrape: p.scrape,
    rain: raceSession.weather === 'rain',
    inTunnel: raceSession.track.inTunnel(p.d),
  };
}

function handleSimulationEvents(events: readonly RaceEvent[], raceSession: RaceSession): void {
  for (const event of events) {
    switch (event.type) {
      case 'wall':
        world?.triggerImpact(event.strength);
        audio?.playImpact(event.strength);
        break;
      case 'collision':
        world?.triggerImpact(event.strength * 1.2);
        audio?.playImpact(event.strength * 1.3);
        break;
      case 'shift':
        audio?.playShift(event.direction === 'up');
        break;
      default:
        break;
    }
  }
  hud?.processEvents(events, raceSession);
}

function handleRecover(): void {
  if (!race || screen !== 'racing') return;
  const events = race.recoverPlayer();
  if (!events) {
    if (race.player.resetCooldown > 0) {
      hud?.pushToast({
        title: 'RECOVERY COOLING DOWN',
        tone: 'info',
        duration: 1000,
        key: 'recover-cool',
        cooldown: 600,
      });
    }
    return;
  }
  hud?.pushToast({
    title: 'RECOVERED TO TRACK',
    subtitle: `Car reset on the centreline · +${Math.round(events.damageTaken)}% damage`,
    tone: 'info',
    duration: 1600,
    key: 'recover',
    cooldown: 500,
  });
  if (events.retired) {
    const pending = race.drainEvents();
    handleSimulationEvents(pending, race);
  }
}

function cycleCamera(): void {
  const label = world?.cycleCamera() ?? 'CHASE';
  hud?.pushToast({
    title: `CAMERA · ${label}`,
    subtitle:
      label === 'T-CAM'
        ? 'Onboard the airbox'
        : label === 'CLOSE'
          ? 'Tight behind the rear wing'
          : 'Broadcast chase',
    tone: 'info',
    duration: 1400,
    key: 'camera',
    cooldown: 350,
  });
}

function onKeyDown(event: KeyboardEvent): void {
  const code = event.code;
  if (telemetry?.isOpen) {
    if (code === 'Escape') {
      event.preventDefault();
      telemetry.close();
    }
    return;
  }
  const driving = screen === 'racing' || screen === 'countdown';

  if (code === 'Escape' || code === 'KeyP') {
    if (screen === 'paused') {
      event.preventDefault();
      resumeRace();
      return;
    }
    if (driving) {
      event.preventDefault();
      pauseRace();
      return;
    }
  }

  if (code === 'Enter' && !isInteractiveTarget(event.target)) {
    if (screen === 'menu') {
      event.preventDefault();
      startNewRace();
      return;
    }
    if (screen === 'results') {
      event.preventDefault();
      advanceResults();
      return;
    }
    if (screen === 'paused') {
      event.preventDefault();
      resumeRace();
      return;
    }
  }

  if (!driving) return;
  if (DRIVE_KEYS[code]) event.preventDefault();

  if (!event.repeat && screen === 'racing' && race) {
    if (code === 'KeyE') race.requestShift('up');
    if (code === 'KeyQ') race.requestShift('down');
    if (code === 'KeyC') cycleCamera();
    if (code === 'KeyR') handleRecover();
  }

  if (DRIVE_KEYS[code]) keys.add(code);
}

function onKeyUp(event: KeyboardEvent): void {
  keys.delete(event.code);
}

// ---------------------------------------------------------------------------
// Frame loop
// ---------------------------------------------------------------------------

function frame(now: number): void {
  requestAnimationFrame(frame);
  if (!world) return;
  const dt = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000));
  lastFrame = now;
  elapsed += dt;

  if (screen === 'menu' || !race) {
    world.renderPreview(dt, elapsed);
    return;
  }

  if (screen === 'paused') {
    world.renderRace(race, 0, elapsed, true);
    return;
  }

  if (screen === 'results') {
    world.renderRace(race, dt, elapsed, false);
    return;
  }

  race.setInput(currentInput());
  race.update(dt);
  const events = race.drainEvents();
  handleSimulationEvents(events, race);

  if (race.phase === 'racing' && screen === 'countdown') {
    setScreen('racing');
  }

  const ended = race.phase === 'finished' || race.phase === 'retired';
  hud?.update(race, dt, elapsed, false);
  world.renderRace(race, dt, elapsed, false);
  if (ended) {
    showResults(race);
    return;
  }
  if (audio) audio.update(buildAudioState(race));
}

// ---------------------------------------------------------------------------
// Wiring
// ---------------------------------------------------------------------------

function buildPauseGraphicsOptions(): void {
  const container = byId('pause-graphics-options');
  container.innerHTML = GRAPHICS_ORDER.map((id) => {
    const preset = GRAPHICS_PRESETS[id];
    return `<button class="opt-btn opt-compact" type="button" data-graphics="${id}" aria-pressed="false"><b>${preset.label}</b><small>${preset.short}</small></button>`;
  }).join('');
  container.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>(
      'button[data-graphics]',
    );
    const value = button?.dataset.graphics as GraphicsQuality | undefined;
    if (value) changeGraphicsDuringPause(value);
  });
}

function showFatal(error: unknown): void {
  const fatal = byId('fatal');
  const message = error instanceof Error ? error.message : String(error);
  fatal.innerHTML = `
    <div class="fatal-card">
      <p class="eyebrow">SYSTEM FAILURE</p>
      <h2>THE CAR WON'T START<span>.</span></h2>
      <p>W1 needs WebGL to draw the circuit. Enable hardware acceleration or try a recent desktop browser.</p>
      <pre>${message.replace(/[<>&]/g, '')}</pre>
      <a class="repo-btn" href="${REPO_URL}" target="_blank" rel="noopener noreferrer">${icons.github}<span>View source</span></a>
    </div>
  `;
  fatal.classList.remove('is-hidden');
}

async function boot(): Promise<void> {
  try {
    const { promise, resolve } = Promise.withResolvers<void>();
    const timer = window.setTimeout(resolve, 700);
    await Promise.race([
      document.fonts.ready.then(() => {
        window.clearTimeout(timer);
      }),
      promise,
    ]);
  } catch {
    // Fonts failing should not block the game.
  }

  app.innerHTML = buildShellHtml();
  buildPauseGraphicsOptions();
  telemetry = new TelemetryDashboard(byId('telemetry'));

  try {
    world = new GameWorld(byId('stage'));
  } catch (error) {
    console.error('W1: failed to initialize WebGL renderer.', error);
    showFatal(error);
    return;
  }

  audio = new AudioEngine();
  audio.setMuted(prefs.muted);

  menu = new MenuView(byId('menu'), {
    onTrack: (id: TrackId) => {
      if (id === config.trackId) return;
      updateConfig({ trackId: id }, true);
    },
    onMode: (mode: RaceMode) => updateConfig({ mode }, false),
    onDifficulty: (difficulty: Difficulty) => updateConfig({ difficulty }, false),
    onWeather: (weather: Weather) => {
      if (weather === config.weather) return;
      updateConfig({ weather }, true);
    },
    onGearbox: (gearbox: GearboxMode) => updateConfig({ gearbox }, false),
    onTyre: (tyre: TyreCompound) => {
      if (config.weather === 'rain') return;
      updateConfig({ tyre }, false);
    },
    onLaps: (laps: LapOption) => updateConfig({ laps }, false),
    onGraphics: (graphics: GraphicsQuality) => {
      if (graphics === config.graphics) return;
      updateConfig({ graphics }, true);
    },
    onStart: () => startNewRace(),
  });

  hud = new HudView(byId('hud'), byId('toast-stack'));
  mobile = new MobileControls(byId('touch-controls'), {
    tiltSteering: prefs.tiltSteering,
    tiltInvert: prefs.tiltInvert,
    onTiltPreferences: (tiltSteering, tiltInvert) => {
      prefs.tiltSteering = tiltSteering;
      prefs.tiltInvert = tiltInvert;
      savePreferences(prefs);
    },
    onShiftUp: () => {
      if (race && screen === 'racing') race.requestShift('up');
    },
    onShiftDown: () => {
      if (race && screen === 'racing') race.requestShift('down');
    },
    onCamera: () => {
      if (race && screen === 'racing') cycleCamera();
    },
    onRecover: handleRecover,
  });

  byId('sound-toggle').addEventListener('click', toggleMute);
  byId('hud-sound-btn').addEventListener('click', toggleMute);
  byId('hud-pause-btn').addEventListener('click', pauseRace);
  byId('resume-btn').addEventListener('click', resumeRace);
  byId('pause-telemetry-btn').addEventListener('click', openTelemetryDashboard);
  byId('restart-btn').addEventListener('click', restartCurrentRace);
  byId('quit-btn').addEventListener('click', goToGarage);
  byId('race-again-btn').addEventListener('click', advanceResults);
  byId('results-telemetry-btn').addEventListener('click', openTelemetryDashboard);
  byId('garage-btn').addEventListener('click', goToGarage);

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', () => {
    keys.clear();
    mobile?.reset();
    if (screen === 'racing' || screen === 'countdown') pauseRace();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      keys.clear();
      mobile?.reset();
      if (screen === 'racing' || screen === 'countdown') pauseRace();
    }
  });

  world.showPreview(config.trackId, config.weather, config.graphics);
  menu.update(config);
  syncSoundUi();
  setScreen('menu');
  lastFrame = performance.now();
  requestAnimationFrame(frame);
}

void boot();
