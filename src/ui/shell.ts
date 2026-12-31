import { REPO_URL } from '../game/config';
import { icons } from './icons';

export function buildShellHtml(): string {
  return /* html */ `
    <div id="stage" class="stage"></div>
    <div class="ambient-vignette" aria-hidden="true"></div>
    <div class="ambient-grain" aria-hidden="true"></div>

    <header class="topbar">
      <div class="brand" aria-label="W1 Apex Series">
        <span class="brand-mark">W<i>1</i></span>
        <span class="brand-rule"></span>
        <span class="brand-copy"><b>APEX SERIES</b><small>BY BANGUDEVCLUB</small></span>
      </div>
      <div class="topbar-season">
        <span class="live-dot"></span>
        <span>SEASON 01</span>
        <span class="topbar-sep">/</span>
        <span>BROWSER GRAND PRIX</span>
      </div>
      <div class="topbar-actions">
        <button class="icon-btn" id="sound-toggle" type="button" aria-label="Mute sound" title="Mute sound">
          <span class="sound-on">${icons.volumeOn}</span>
          <span class="sound-off">${icons.volumeOff}</span>
        </button>
        <a class="repo-btn" href="${REPO_URL}" target="_blank" rel="noopener noreferrer" aria-label="W1 on GitHub — opens in a new tab">
          ${icons.github}
          <span>View source</span>
          <span class="repo-arrow">${icons.external}</span>
        </a>
      </div>
    </header>

    <main id="menu" class="menu" aria-label="Race setup">
      <section class="hero">
        <div class="hero-top">
          <p class="eyebrow"><span class="eyebrow-chip">OPEN SOURCE</span> THREE.JS × BUN</p>
          <h1 class="hero-title">CHASE<br />THE <em>APEX</em><span class="title-dot">.</span></h1>
          <p class="hero-copy">
            A browser-built Formula 1 simulator. Pick your circuit, read the weather,
            manage fuel, tyres and damage — then hunt the limit against nineteen rivals.
          </p>
        </div>

        <div class="hero-bottom">
          <div class="hero-track-block">
            <div class="hero-track-id">
              <span class="hero-country" id="hero-country">BRA</span>
              <div>
                <b id="hero-track">Interlagos</b>
                <small id="hero-city">São Paulo · Brazil</small>
              </div>
            </div>
            <p class="hero-tagline" id="hero-tagline">Rollercoaster in the green hills</p>
          </div>
          <div class="hero-stats" aria-label="Circuit statistics">
            <div><small>LENGTH</small><b id="hero-length">4.117 km</b></div>
            <div><small>TURNS</small><b id="hero-turns">15</b></div>
            <div><small>LAPS</small><b id="hero-laps">3</b></div>
            <div><small>GRIP</small><b id="hero-grip">100%</b></div>
          </div>
          <div class="hero-controls">
            <span><kbd>W</kbd><kbd>S</kbd> THROTTLE / BRAKE</span>
            <span><kbd>A</kbd><kbd>D</kbd> STEER</span>
            <span><kbd>SPACE</kbd> HANDBRAKE</span>
          </div>
          <div class="hero-touch-hint">
            <span><b>TOUCH</b> On-screen steering &amp; pedals</span>
            <span><b>TILT</b> Sensors drive 7 steering levels</span>
          </div>
        </div>
      </section>

      <aside class="setup-panel" aria-label="Race setup">
        <div class="setup-head">
          <div><span class="setup-title">RACE SETUP</span><small>W1 // ROUND 01</small></div>
          <span class="setup-head-badge">20 CARS · 1 WINNER</span>
        </div>
        <div class="setup-scroll">
          <section class="setup-section">
            <div class="section-label"><span>01</span> CIRCUIT</div>
            <div class="track-grid" id="track-options" role="group" aria-label="Circuit"></div>
          </section>

          <section class="setup-section">
            <div class="section-label"><span>02</span> MODE</div>
            <div class="seg-grid cols-2" id="mode-options" role="group" aria-label="Race mode"></div>
            <p class="section-hint" id="mode-hint"></p>
          </section>

          <section class="setup-section">
            <div class="section-label"><span>03</span> DIFFICULTY</div>
            <div class="seg-grid cols-4" id="difficulty-options" role="group" aria-label="Difficulty"></div>
            <p class="section-hint" id="difficulty-hint"></p>
          </section>

          <section class="setup-section">
            <div class="section-label"><span>04</span> CONDITIONS</div>
            <div class="seg-grid cols-2" id="weather-options" role="group" aria-label="Weather"></div>
            <div class="split-grid">
              <div>
                <div class="mini-label">GEARBOX</div>
                <div class="seg-grid cols-2" id="gearbox-options" role="group" aria-label="Gearbox"></div>
              </div>
              <div>
                <div id="laps-block">
                  <div class="mini-label">RACE DISTANCE</div>
                  <div class="seg-grid cols-3" id="laps-options" role="group" aria-label="Race distance"></div>
                </div>
                <div id="gp-plan" class="gp-plan is-hidden">
                  <div class="mini-label">GRAND PRIX WEEKEND</div>
                  <div class="gp-steps">
                    <span><b>Q</b><small>3 practice laps</small></span>
                    <span><b>S</b><small>5-lap sprint</small></span>
                    <span><b>F</b><small>10-lap feature</small></span>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section class="setup-section">
            <div class="section-label">
              <span>05</span> TYRES
              <small id="tyre-note">DRY COMPOUND</small>
            </div>
            <div class="seg-grid cols-3" id="tyre-options" role="group" aria-label="Tyre compound"></div>
            <div class="tyre-lock is-hidden" id="tyre-lock">
              <span class="tyre-lock-dot"></span>
              <div><b>FULL WET</b><small>Mandatory in rain. Maximum water clearance, less dry grip.</small></div>
            </div>
          </section>

          <section class="setup-section">
            <div class="section-label"><span>06</span> GRAPHICS</div>
            <div class="seg-grid cols-4" id="graphics-options" role="group" aria-label="Graphics quality"></div>
            <p class="section-hint" id="graphics-hint"></p>
          </section>
        </div>

        <div class="setup-footer">
          <button class="start-btn" id="start-race" type="button">
            <span class="start-label">
              <small>LIGHTS OUT IN YOUR TIME</small>
              <b>START RACE</b>
            </span>
            <span class="start-arrow">${icons.arrowRight}</span>
          </button>
          <div class="setup-footnote">
            <span id="setup-summary">Interlagos · Pro · Sunny · Auto · 3 laps</span>
            <span class="setup-input-mode" id="setup-input-mode">TOUCH STEERING</span>
            <span class="enter-hint"><kbd>ENTER</kbd></span>
          </div>
        </div>
      </aside>
    </main>

    <section id="hud" class="hud is-hidden" aria-hidden="true"></section>
    <div id="touch-controls" class="touch-controls" role="group" aria-label="Touch driving controls"></div>

    <div id="pause" class="overlay is-hidden" role="dialog" aria-modal="true" aria-labelledby="pause-title">
      <div class="overlay-backdrop"></div>
      <div class="overlay-card pause-card">
        <div class="overlay-head">
          <div>
            <p class="eyebrow">SESSION PAUSED</p>
            <h2 id="pause-title">TAKE A BREATHER<span>.</span></h2>
            <p class="overlay-sub" id="pause-sub">Interlagos · Lap 1 / 3</p>
          </div>
          <div class="pause-position">
            <small>POSITION</small>
            <b id="pause-pos">P4</b>
          </div>
        </div>
        <div class="pause-body">
          <div class="pause-mini-stats" id="pause-stats"></div>
          <div class="pause-side">
            <div class="pause-graphics">
              <div class="mini-label">GRAPHICS QUALITY</div>
              <div class="seg-grid cols-4" id="pause-graphics-options" role="group" aria-label="Graphics quality"></div>
            </div>
            <div class="pause-sensor" id="pause-sensor">
              <div class="mini-label">SENSOR STEERING</div>
              <div class="pause-sensor-row">
                <button class="sensor-btn" id="pause-tilt-toggle" type="button" aria-pressed="false">Tilt steering · ON</button>
                <button class="sensor-btn" id="pause-tilt-recenter" type="button">Recenter tilt</button>
                <button class="sensor-btn" id="pause-tilt-invert" type="button" aria-pressed="false">Invert tilt · OFF</button>
              </div>
              <p class="pause-sensor-note" id="pause-sensor-note"></p>
            </div>
            <div class="overlay-actions">
              <button class="btn btn-primary" id="resume-btn" type="button">
                <span>${icons.play} Resume race</span><kbd>ESC</kbd>
              </button>
              <button class="btn" id="pause-telemetry-btn" type="button">
                <span>${icons.chart} Telemetry dashboard</span><span class="btn-badge">20 DRIVERS</span>
              </button>
              <button class="btn" id="restart-btn" type="button">Restart race</button>
              <button class="btn btn-ghost" id="quit-btn" type="button">Back to garage</button>
              <a class="repo-btn repo-btn-compact" href="${REPO_URL}" target="_blank" rel="noopener noreferrer">
                ${icons.github}<span>Source on GitHub</span>${icons.external}
              </a>
            </div>
          </div>
        </div>
        <div class="pause-keys">
          <span><kbd>W</kbd>/<kbd>↑</kbd> Throttle</span>
          <span><kbd>S</kbd>/<kbd>↓</kbd> Brake</span>
          <span><kbd>A</kbd><kbd>D</kbd>/<kbd>←</kbd><kbd>→</kbd> Steer</span>
          <span><kbd>SPACE</kbd> Handbrake</span>
          <span><kbd>E</kbd>/<kbd>Q</kbd> Shift up / down</span>
          <span><kbd>C</kbd> Camera</span>
          <span><kbd>R</kbd> Recover car</span>
        </div>
      </div>
    </div>

    <div id="results" class="overlay overlay-results is-hidden" role="dialog" aria-modal="true" aria-labelledby="results-title">
      <div class="overlay-backdrop"></div>
      <div class="overlay-card results-card">
        <div class="results-head">
          <div>
            <p class="eyebrow" id="results-eyebrow">CHEQUERED FLAG · INTERLAGOS</p>
            <h2 id="results-title">VICTORY<span>.</span></h2>
            <p class="overlay-sub" id="results-sub"></p>
          </div>
          <div class="results-badge" id="results-badge">
            <small>FINISH</small>
            <b id="results-pos">P1</b>
          </div>
        </div>
        <div class="results-body">
          <div class="results-table-wrap">
            <table class="results-table">
              <thead>
                <tr>
                  <th>POS</th>
                  <th>DRIVER</th>
                  <th>BEST LAP</th>
                  <th>TIME</th>
                  <th>GAP</th>
                </tr>
              </thead>
              <tbody id="results-body"></tbody>
            </table>
          </div>
          <aside class="results-side">
            <div class="fastest-card" id="fastest-card"></div>
            <div class="results-stats" id="results-stats"></div>
            <div class="overlay-actions">
              <button class="btn btn-primary" id="race-again-btn" type="button">
                <span id="results-primary-label">${icons.flag} Race again</span><kbd>ENTER</kbd>
              </button>
              <button class="btn" id="results-telemetry-btn" type="button">
                <span>${icons.chart} Telemetry dashboard</span><span class="btn-badge">20 DRIVERS</span>
              </button>
              <button class="btn" id="garage-btn" type="button">Back to garage</button>
              <a class="repo-btn repo-btn-compact" href="${REPO_URL}" target="_blank" rel="noopener noreferrer">
                ${icons.github}<span>Source on GitHub</span>${icons.external}
              </a>
            </div>
          </aside>
        </div>
      </div>
    </div>

    <div id="telemetry" class="overlay telemetry-overlay is-hidden" role="dialog" aria-modal="true" aria-labelledby="telemetry-title" aria-hidden="true"></div>

    <div id="rotate-hint" class="rotate-hint" role="status">
      <div class="rotate-glyph" aria-hidden="true">
        <svg viewBox="0 0 64 64" width="54" height="54">
          <rect x="21" y="7" width="22" height="50" rx="5" fill="none" stroke="currentColor" stroke-width="2.4"/>
          <path d="M9 31a23 23 0 0 1 6.5-16M55 31a23 23 0 0 1-6.5 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>
          <path d="M5 27l4 4 4-4M59 35l-4-4-4 4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </div>
      <p class="eyebrow">LANDSCAPE REQUIRED</p>
      <b>ROTATE YOUR DEVICE</b>
      <small>W1's touch layout and driving controls are built for landscape screens.</small>
    </div>

    <div id="toast-stack" class="toast-stack" aria-live="polite" aria-atomic="false"></div>
    <div id="fatal" class="fatal is-hidden" role="alert"></div>
  `;
}
