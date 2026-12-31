import {
  calibrateTilt,
  normalizeAngle,
  quantizeTilt,
  TILT_LEVELS_PER_SIDE,
  TILT_STEER_LEVELS,
  tiltLevelToSteer,
  tiltTurnDegrees,
  type TiltCalibration,
  type TiltSample,
} from '../game/steering';

export interface MobileInput {
  throttle: number;
  brake: number;
  steer: number;
  handbrake: boolean;
}

export interface MobileControlsOptions {
  tiltSteering: boolean;
  tiltInvert: boolean;
  onTiltPreferences: (tiltSteering: boolean, tiltInvert: boolean) => void;
  onShiftUp: () => void;
  onShiftDown: () => void;
  onCamera: () => void;
  onRecover: () => void;
}

type HoldAction = 'left' | 'right' | 'throttle' | 'brake' | 'handbrake';
type SensorPhase = 'keyboard' | 'unsupported' | 'needs-permission' | 'probing' | 'ready';
type TapAction = 'shift-up' | 'shift-down' | 'camera' | 'recover';

interface PointerState {
  button: HTMLButtonElement;
  hold: HoldAction | null;
}

const HOLD_ACTIONS: readonly HoldAction[] = ['left', 'right', 'throttle', 'brake', 'handbrake'];
const SENSOR_PROBE_MS = 1800;
const SENSOR_STALE_MS = 1000;

const leftArrow =
  '<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path d="M14.5 5 7.5 12l7 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const rightArrow =
  '<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path d="M9.5 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function isHoldAction(value: string | undefined): value is HoldAction {
  return value !== undefined && (HOLD_ACTIONS as readonly string[]).includes(value);
}

function currentScreenAngle(): number {
  const orientation = window.screen?.orientation;
  if (orientation && typeof orientation.angle === 'number') return orientation.angle;
  const legacy = (window as Window & { orientation?: number }).orientation;
  return typeof legacy === 'number' ? legacy : 0;
}

export function isTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.matchMedia('(pointer: coarse)').matches) return true;
  if (navigator.maxTouchPoints <= 0) return false;
  if (!window.matchMedia('(any-pointer: coarse)').matches) return false;
  // Touchscreen laptops keep a fine primary pointer; use the mobile layout on
  // phone/tablet-sized viewports or mobile platforms (including iPad + trackpad).
  if (window.matchMedia('(max-width: 1366px)').matches) return true;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}

export class MobileControls {
  private readonly root: HTMLElement;
  private readonly options: MobileControlsOptions;
  private readonly touchDevice: boolean;
  private readonly holdButtons = new Map<HoldAction, HTMLButtonElement>();
  private readonly held: Record<HoldAction, number> = {
    left: 0,
    right: 0,
    throttle: 0,
    brake: 0,
    handbrake: 0,
  };
  private readonly pointers = new Map<number, PointerState>();
  private readonly gaugeSegments: HTMLElement[] = [];

  private tiltEnableButton: HTMLButtonElement | null = null;
  private tiltLevelLabel: HTMLElement | null = null;
  private setupMode: HTMLElement | null = null;
  private pauseToggle: HTMLButtonElement | null = null;
  private pauseRecenter: HTMLButtonElement | null = null;
  private pauseInvert: HTMLButtonElement | null = null;
  private pauseNote: HTMLElement | null = null;

  private phase: SensorPhase = 'keyboard';
  private tiltEnabled: boolean;
  private tiltInvert: boolean;
  private calibration: TiltCalibration | null = null;
  private latestSample: TiltSample | null = null;
  private lastEventAt = Number.NEGATIVE_INFINITY;
  private level = 0;
  private tiltSteer = 0;
  private probeTimer = 0;

  constructor(root: HTMLElement, options: MobileControlsOptions) {
    this.root = root;
    this.options = options;
    this.tiltEnabled = options.tiltSteering;
    this.tiltInvert = options.tiltInvert;
    this.touchDevice = isTouchDevice();

    this.buildMarkup();
    this.cacheElements();
    this.bindTouch();
    this.bindTiltUi();

    if (this.touchDevice) {
      this.detectSensors();
      window.addEventListener('orientationchange', this.handleOrientationChange);
      window.screen?.orientation?.addEventListener('change', this.handleOrientationChange);
    } else {
      this.phase = 'keyboard';
    }
    this.renderUi();
  }

  private buildMarkup(): void {
    const gauge = Array.from({ length: TILT_STEER_LEVELS }, (_, index) => {
      const center = index === TILT_LEVELS_PER_SIDE ? ' class="is-center"' : '';
      return `<i${center}></i>`;
    }).join('');

    this.root.innerHTML = /* html */ `
      <div class="touch-steer-cluster">
        <button class="touch-tilt-enable" type="button" data-tilt-action="toggle">
          <span>TILT STEERING</span><small>${TILT_STEER_LEVELS} LEVELS</small>
        </button>
        <div class="touch-steer-row">
          <button class="touch-drive-btn touch-steer-btn" type="button" data-hold="left" aria-label="Steer left" aria-pressed="false">
            ${leftArrow}<small>LEFT</small>
          </button>
          <button class="touch-drive-btn touch-steer-btn" type="button" data-hold="right" aria-label="Steer right" aria-pressed="false">
            ${rightArrow}<small>RIGHT</small>
          </button>
        </div>
        <div class="touch-tilt-panel">
          <div class="touch-tilt-head"><span>TILT STEER</span><b id="touch-tilt-level">CENTER</b></div>
          <div class="touch-tilt-gauge" id="touch-tilt-gauge" aria-hidden="true">${gauge}</div>
          <div class="touch-tilt-actions">
            <button type="button" data-tilt-action="recenter">RECENTER</button>
            <button type="button" data-tilt-action="touch">USE TOUCH</button>
          </div>
        </div>
      </div>
      <div class="touch-aux">
        <button class="touch-aux-btn touch-shift-btn" type="button" data-tap="shift-down" aria-label="Shift down">−</button>
        <button class="touch-aux-btn touch-shift-btn" type="button" data-tap="shift-up" aria-label="Shift up">+</button>
        <button class="touch-aux-btn" type="button" data-tap="camera" aria-label="Cycle camera">CAM</button>
        <button class="touch-aux-btn" type="button" data-tap="recover" aria-label="Recover car">REC</button>
        <button class="touch-aux-btn" type="button" data-hold="handbrake" aria-label="Handbrake" aria-pressed="false">HB</button>
      </div>
      <div class="touch-pedals">
        <button class="touch-drive-btn touch-pedal touch-brake" type="button" data-hold="brake" aria-label="Brake" aria-pressed="false">
          <b>BRAKE</b><small>STOP</small>
        </button>
        <button class="touch-drive-btn touch-pedal touch-throttle" type="button" data-hold="throttle" aria-label="Throttle" aria-pressed="false">
          <b>GAS</b><small>THROTTLE</small>
        </button>
      </div>
    `;
  }

  private cacheElements(): void {
    this.root.querySelectorAll<HTMLButtonElement>('button[data-hold]').forEach((button) => {
      const hold = button.dataset.hold;
      if (isHoldAction(hold)) this.holdButtons.set(hold, button);
    });
    this.tiltEnableButton = this.root.querySelector<HTMLButtonElement>(
      '.touch-tilt-enable[data-tilt-action="toggle"]',
    );
    this.tiltLevelLabel = this.root.querySelector<HTMLElement>('#touch-tilt-level');
    this.gaugeSegments.push(...this.root.querySelectorAll<HTMLElement>('#touch-tilt-gauge i'));

    this.setupMode = document.getElementById('setup-input-mode');
    this.pauseToggle = document.getElementById('pause-tilt-toggle') as HTMLButtonElement | null;
    this.pauseRecenter = document.getElementById('pause-tilt-recenter') as HTMLButtonElement | null;
    this.pauseInvert = document.getElementById('pause-tilt-invert') as HTMLButtonElement | null;
    this.pauseNote = document.getElementById('pause-sensor-note');
  }

  private bindTouch(): void {
    this.root.addEventListener('pointerdown', this.handlePointerDown);
    this.root.addEventListener('contextmenu', (event) => event.preventDefault());
    window.addEventListener('pointerup', this.handlePointerEnd);
    window.addEventListener('pointercancel', this.handlePointerEnd);
    this.root.addEventListener('lostpointercapture', this.handlePointerEnd);
  }

  private bindTiltUi(): void {
    this.root.addEventListener('click', (event) => {
      const target =
        event.target instanceof Element
          ? event.target.closest<HTMLButtonElement>('button[data-tilt-action]')
          : null;
      if (target) this.handleTiltAction(target.dataset.tiltAction);
    });

    this.pauseToggle?.addEventListener('click', () => {
      if (this.phase === 'ready') this.setTiltEnabled(!this.tiltEnabled);
      else if (this.phase === 'needs-permission') void this.requestSensorPermission();
    });
    this.pauseRecenter?.addEventListener('click', () => this.recenterFromLatest());
    this.pauseInvert?.addEventListener('click', () => {
      if (this.phase !== 'ready') return;
      this.tiltInvert = !this.tiltInvert;
      this.options.onTiltPreferences(this.tiltEnabled, this.tiltInvert);
      this.recenterFromLatest();
      this.renderUi();
    });
  }

  private readonly handlePointerDown = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const target =
      event.target instanceof Element
        ? event.target.closest<HTMLButtonElement>('button[data-hold], button[data-tap]')
        : null;
    if (!target || target.disabled) return;
    event.preventDefault();
    try {
      target.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is best-effort; window-level listeners still release holds.
    }

    const hold = target.dataset.hold;
    if (isHoldAction(hold)) {
      this.pointers.set(event.pointerId, { button: target, hold });
      this.held[hold] += 1;
      this.syncHoldButton(hold);
      return;
    }

    this.pointers.set(event.pointerId, { button: target, hold: null });
    target.classList.add('is-pressed');
    this.runTapAction(target.dataset.tap);
  };

  private readonly handlePointerEnd = (event: PointerEvent): void => {
    this.releasePointer(event.pointerId);
  };

  private releasePointer(pointerId: number): void {
    const pending = this.pointers.get(pointerId);
    if (!pending) return;
    this.pointers.delete(pointerId);
    if (pending.hold) {
      this.held[pending.hold] = Math.max(0, this.held[pending.hold] - 1);
      this.syncHoldButton(pending.hold);
    } else {
      pending.button.classList.remove('is-pressed');
    }
  }

  private syncHoldButton(action: HoldAction): void {
    const button = this.holdButtons.get(action);
    if (!button) return;
    const pressed = this.held[action] > 0;
    button.classList.toggle('is-pressed', pressed);
    button.setAttribute('aria-pressed', pressed ? 'true' : 'false');
  }

  private runTapAction(action: string | undefined): void {
    const tap = action as TapAction | undefined;
    if (tap === 'shift-up') this.options.onShiftUp();
    else if (tap === 'shift-down') this.options.onShiftDown();
    else if (tap === 'camera') this.options.onCamera();
    else if (tap === 'recover') this.options.onRecover();
  }

  // -------------------------------------------------------------------------
  // Sensor detection & tilt steering
  // -------------------------------------------------------------------------

  private detectSensors(): void {
    if (typeof window.DeviceOrientationEvent === 'undefined') {
      this.phase = 'unsupported';
      return;
    }
    const ctor = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof ctor.requestPermission === 'function') {
      this.phase = 'needs-permission';
      return;
    }
    this.startProbe();
  }

  /** Call from a user gesture (Start Race / Enable tilt) on browsers that gate sensors. */
  async requestSensorPermission(): Promise<void> {
    if (!this.touchDevice || this.phase !== 'needs-permission') return;
    const ctor = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    const request = ctor?.requestPermission;
    if (typeof request !== 'function') {
      this.startProbe();
      return;
    }
    this.phase = 'probing';
    this.renderUi();
    try {
      const result = await request.call(ctor);
      if (result === 'granted') {
        this.startProbe();
      } else {
        this.phase = 'unsupported';
        this.renderUi();
      }
    } catch {
      this.phase = 'unsupported';
      this.renderUi();
    }
  }

  private startProbe(): void {
    this.stopProbe();
    this.phase = 'probing';
    window.addEventListener('deviceorientation', this.handleOrientation);
    this.probeTimer = window.setTimeout(() => {
      this.probeTimer = 0;
      if (this.phase === 'probing') {
        window.removeEventListener('deviceorientation', this.handleOrientation);
        this.phase = 'unsupported';
        this.renderUi();
      }
    }, SENSOR_PROBE_MS);
    this.renderUi();
  }

  private stopProbe(): void {
    if (this.probeTimer !== 0) {
      window.clearTimeout(this.probeTimer);
      this.probeTimer = 0;
    }
    window.removeEventListener('deviceorientation', this.handleOrientation);
  }

  private readonly handleOrientation = (event: DeviceOrientationEvent): void => {
    const beta = event.beta;
    const gamma = event.gamma;
    if (
      typeof beta !== 'number' ||
      !Number.isFinite(beta) ||
      typeof gamma !== 'number' ||
      !Number.isFinite(gamma)
    ) {
      return;
    }

    const sample: TiltSample = { beta, gamma, angle: normalizeAngle(currentScreenAngle()) };
    this.latestSample = sample;
    this.lastEventAt = performance.now();

    if (this.phase === 'probing') {
      if (this.probeTimer !== 0) {
        window.clearTimeout(this.probeTimer);
        this.probeTimer = 0;
      }
      this.phase = 'ready';
      this.calibration = calibrateTilt(sample);
      this.level = 0;
      this.tiltSteer = 0;
      this.renderUi();
      return;
    }

    if (this.phase !== 'ready') return;
    if (!this.calibration || this.calibration.angle !== sample.angle) {
      this.calibration = calibrateTilt(sample);
      this.level = 0;
      this.tiltSteer = 0;
      this.renderLevelUi();
      return;
    }

    const turn = tiltTurnDegrees(sample, this.calibration, this.tiltInvert);
    const nextLevel = quantizeTilt(turn, this.level);
    if (nextLevel !== this.level) {
      this.level = nextLevel;
      this.tiltSteer = tiltLevelToSteer(nextLevel);
      this.renderLevelUi();
    }
  };

  private readonly handleOrientationChange = (): void => {
    if (this.phase !== 'ready') return;
    this.calibration = null;
    this.level = 0;
    this.tiltSteer = 0;
    this.renderLevelUi();
  };

  private handleTiltAction(action: string | undefined): void {
    if (action === 'recenter') {
      this.recenterFromLatest();
      return;
    }
    if (action === 'touch') {
      this.setTiltEnabled(false);
      return;
    }
    if (action === 'toggle') {
      if (this.phase === 'ready') this.setTiltEnabled(!this.tiltEnabled);
      else if (this.phase === 'needs-permission') void this.requestSensorPermission();
    }
  }

  private setTiltEnabled(enabled: boolean): void {
    if (enabled && this.phase !== 'ready') {
      if (this.phase === 'needs-permission') void this.requestSensorPermission();
      return;
    }
    if (this.tiltEnabled === enabled) {
      this.renderUi();
      return;
    }
    this.tiltEnabled = enabled;
    this.options.onTiltPreferences(this.tiltEnabled, this.tiltInvert);
    this.recenterFromLatest();
    this.renderUi();
  }

  private recenterFromLatest(): void {
    if (this.latestSample) this.calibration = calibrateTilt(this.latestSample);
    this.level = 0;
    this.tiltSteer = 0;
    this.renderLevelUi();
  }

  private isTiltActive(): boolean {
    return this.phase === 'ready' && this.tiltEnabled;
  }

  // -------------------------------------------------------------------------
  // Public input surface
  // -------------------------------------------------------------------------

  setManual(manual: boolean): void {
    this.root.classList.toggle('is-manual', manual);
  }

  reset(): void {
    for (const pointer of this.pointers.values()) pointer.button.classList.remove('is-pressed');
    this.pointers.clear();
    for (const action of HOLD_ACTIONS) {
      this.held[action] = 0;
      this.syncHoldButton(action);
    }
    this.recenterFromLatest();
  }

  getInput(): MobileInput {
    const left = this.held.left > 0;
    const right = this.held.right > 0;
    let steer = 0;
    if (left || right) {
      steer = (left ? 1 : 0) - (right ? 1 : 0);
    } else if (this.isTiltActive()) {
      if (performance.now() - this.lastEventAt > SENSOR_STALE_MS) {
        if (this.level !== 0 || this.tiltSteer !== 0) {
          this.level = 0;
          this.tiltSteer = 0;
          this.renderLevelUi();
        }
      } else {
        steer = this.tiltSteer;
      }
    }
    return {
      throttle: this.held.throttle > 0 ? 1 : 0,
      brake: this.held.brake > 0 ? 1 : 0,
      steer,
      handbrake: this.held.handbrake > 0,
    };
  }

  // -------------------------------------------------------------------------
  // Rendering
  // -------------------------------------------------------------------------

  private renderUi(): void {
    this.root.classList.toggle('is-sensor-ready', this.phase === 'ready');
    this.root.classList.toggle('is-tilt', this.isTiltActive());
    this.tiltEnableButton?.classList.toggle(
      'is-hidden',
      !(this.phase === 'ready' && !this.tiltEnabled),
    );
    this.renderLevelUi();
    this.renderStatusUi();
  }

  private renderLevelUi(): void {
    if (this.tiltLevelLabel) {
      const text =
        this.level === 0
          ? 'CENTER'
          : this.level > 0
            ? `LEFT ${this.level}/${TILT_LEVELS_PER_SIDE}`
            : `RIGHT ${-this.level}/${TILT_LEVELS_PER_SIDE}`;
      this.tiltLevelLabel.textContent = text;
    }
    for (let index = 0; index < this.gaugeSegments.length; index++) {
      const segment = this.gaugeSegments[index];
      if (!segment) continue;
      const offset = index - TILT_LEVELS_PER_SIDE;
      let on = offset === 0;
      if (offset < 0) on = this.level > 0 && -offset <= this.level;
      else if (offset > 0) on = this.level < 0 && offset <= -this.level;
      segment.classList.toggle('is-on', on);
    }
  }

  private renderStatusUi(): void {
    let modeText = 'KEYBOARD';
    if (this.touchDevice) {
      if (this.phase === 'unsupported') modeText = 'TOUCH STEER · BUTTONS';
      else if (this.phase === 'needs-permission') modeText = 'TILT SENSOR · ENABLE AT START';
      else if (this.phase === 'probing') modeText = 'CHECKING TILT SENSOR…';
      else if (this.phase === 'ready') {
        modeText = this.tiltEnabled
          ? `TILT STEER · ${TILT_STEER_LEVELS} LEVELS`
          : 'TOUCH STEER · TILT READY';
      }
    }
    if (this.setupMode) this.setupMode.textContent = modeText;

    const active = this.isTiltActive();
    if (this.pauseToggle) {
      this.pauseToggle.disabled = this.phase !== 'ready' && this.phase !== 'needs-permission';
      this.pauseToggle.setAttribute('aria-pressed', active ? 'true' : 'false');
      this.pauseToggle.textContent =
        this.phase === 'needs-permission'
          ? 'Enable tilt steering'
          : active
            ? 'Tilt steering · ON'
            : 'Tilt steering · OFF';
    }
    if (this.pauseRecenter) this.pauseRecenter.disabled = !active;
    if (this.pauseInvert) {
      this.pauseInvert.disabled = this.phase !== 'ready';
      this.pauseInvert.setAttribute('aria-pressed', this.tiltInvert ? 'true' : 'false');
      this.pauseInvert.textContent = this.tiltInvert ? 'Invert tilt · ON' : 'Invert tilt · OFF';
    }
    if (this.pauseNote) this.pauseNote.textContent = this.statusNote();
  }

  private statusNote(): string {
    if (this.phase === 'ready') {
      return this.isTiltActive()
        ? `Sensor active · ${TILT_STEER_LEVELS} tilt levels (${TILT_LEVELS_PER_SIDE} each side). Recenter to match your grip.`
        : `Sensor ready · touch steering active. Enable tilt for ${TILT_STEER_LEVELS} granular levels.`;
    }
    if (this.phase === 'probing') return 'Checking for a motion sensor…';
    if (this.phase === 'needs-permission') {
      return 'Motion sensor detected · allow motion access when you start the race.';
    }
    if (this.phase === 'unsupported') {
      return 'Motion sensor unavailable · use the on-screen steering buttons.';
    }
    return 'Keyboard controls active.';
  }
}
