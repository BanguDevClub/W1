import { AI_LEVELS } from '../game/config';
import { formatClock, formatLapTime, formatSectorTime } from '../game/format';
import type { DriverMetrics } from '../game/race';
import { icons } from './icons';
import {
  computeBarFractions,
  filterDriverMetrics,
  getTelemetryMetric,
  sortDriverMetrics,
  sortDriverMetricsByMetric,
  TELEMETRY_METRICS,
  TELEMETRY_SCOPE_LABELS,
  TELEMETRY_SCOPE_ORDER,
  TELEMETRY_SORT_LABELS,
  TELEMETRY_SORT_ORDER,
  type TelemetryMetricId,
  type TelemetryScope,
  type TelemetrySortId,
  totalBestSectorTime,
} from './telemetryModel';

export interface TelemetryDashboardData {
  sessionLabel: string;
  trackName: string;
  weatherLabel: string;
  totalLaps: number;
  raceTime: number;
  isFinal: boolean;
  drivers: DriverMetrics[];
}

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => HTML_ESCAPES[character] ?? character);
}

function queryElement<T extends Element>(root: Element, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`W1 telemetry: missing ${selector}`);
  return element;
}

function driverStatusLabel(metrics: DriverMetrics, isFinal: boolean): string {
  if (metrics.retired) return 'RETIRED';
  if (isFinal) return metrics.position !== null ? 'CLASSIFIED' : 'NO CLASSIFICATION';
  if (metrics.finished) return 'FINISHED';
  return 'ON TRACK';
}

export class TelemetryDashboard {
  private readonly root: HTMLElement;
  private readonly subtitle: HTMLElement;
  private readonly count: HTMLElement;
  private readonly searchInput: HTMLInputElement;
  private readonly teamSelect: HTMLSelectElement;
  private readonly sortSelect: HTMLSelectElement;
  private readonly scopes: HTMLElement;
  private readonly metrics: HTMLElement;
  private readonly metricNote: HTMLElement;
  private readonly kpi: HTMLElement;
  private readonly compareSub: HTMLElement;
  private readonly legend: HTMLElement;
  private readonly bars: HTMLElement;
  private readonly trendSub: HTMLElement;
  private readonly trendNote: HTMLElement;
  private readonly lineWrap: HTMLElement;
  private readonly lineSvg: SVGSVGElement;
  private readonly chartTip: HTMLElement;
  private readonly trendFoot: HTMLElement;
  private readonly tableSub: HTMLElement;
  private readonly tableWrap: HTMLElement;
  private readonly tableBody: HTMLElement;

  private data: TelemetryDashboardData | null = null;
  private selectedDriverId: string | null = null;
  private metric: TelemetryMetricId = 'bestLap';
  private sort: TelemetrySortId = 'position';
  private scope: TelemetryScope = 'all';
  private search = '';
  private team = 'all';
  private openState = false;
  private previouslyFocused: HTMLElement | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    this.root.innerHTML = /* html */ `
      <div class="overlay-backdrop" data-telemetry-close></div>
      <div class="overlay-card telemetry-card">
        <header class="telemetry-head">
          <div class="telemetry-head-copy">
            <p class="eyebrow"><span class="eyebrow-chip">TELEMETRY</span> CAR + RACE ANALYTICS</p>
            <h2 id="telemetry-title">RACE ANALYTICS<span>.</span></h2>
            <p class="overlay-sub" id="telemetry-sub"></p>
          </div>
          <div class="telemetry-head-side">
            <span class="telemetry-count" id="telemetry-count"></span>
            <button class="icon-btn telemetry-close" id="telemetry-close" type="button" aria-label="Close telemetry dashboard" title="Close (Esc)" data-telemetry-close>
              ${icons.close}
            </button>
          </div>
        </header>

        <div class="telemetry-toolbar">
          <label class="telemetry-field telemetry-search">
            <span>SEARCH DRIVER</span>
            <input id="telemetry-search" type="search" placeholder="Name, code, team or number" autocomplete="off" />
          </label>
          <label class="telemetry-field">
            <span>TEAM</span>
            <select id="telemetry-team"></select>
          </label>
          <label class="telemetry-field">
            <span>SORT TABLE BY</span>
            <select id="telemetry-sort"></select>
          </label>
          <div class="telemetry-field telemetry-scope-field">
            <span>FILTER</span>
            <div class="telemetry-scopes" id="telemetry-scopes" role="group" aria-label="Driver filter"></div>
          </div>
        </div>

        <div class="telemetry-metric-row">
          <div class="telemetry-metrics" id="telemetry-metrics" role="group" aria-label="Chart metric"></div>
          <span class="telemetry-metric-note" id="telemetry-metric-note"></span>
        </div>

        <section class="telemetry-kpi" id="telemetry-kpi" aria-live="polite"></section>

        <div class="telemetry-charts">
          <section class="telemetry-panel telemetry-compare-panel">
            <div class="telemetry-panel-head">
              <div>
                <b>FIELD COMPARISON</b>
                <small id="telemetry-compare-sub"></small>
              </div>
              <div class="telemetry-legend" id="telemetry-legend"></div>
            </div>
            <div class="telemetry-bars" id="telemetry-bars" role="group" aria-label="Field comparison chart"></div>
          </section>

          <section class="telemetry-panel telemetry-trend-panel">
            <div class="telemetry-panel-head">
              <div>
                <b>LAP-TIME TREND</b>
                <small id="telemetry-trend-sub"></small>
              </div>
              <span class="telemetry-trend-note" id="telemetry-trend-note"></span>
            </div>
            <div class="telemetry-line-wrap" id="telemetry-line-wrap">
              <svg class="telemetry-line" id="telemetry-line" viewBox="0 0 560 210" role="img" aria-label="Lap-time trend chart"></svg>
              <div class="telemetry-chart-tip" id="telemetry-chart-tip" aria-hidden="true"></div>
            </div>
            <p class="telemetry-trend-foot" id="telemetry-trend-foot"></p>
          </section>
        </div>

        <section class="telemetry-panel telemetry-table-panel">
          <div class="telemetry-panel-head">
            <div>
              <b>ALL DRIVERS</b>
              <small id="telemetry-table-sub"></small>
            </div>
            <span class="telemetry-hint">Click a row or bar to inspect that driver's trend</span>
          </div>
          <div class="telemetry-table-wrap">
            <table class="telemetry-table">
              <thead>
                <tr>
                  <th><button type="button" class="telemetry-th-sort" data-sort="position">POS</button></th>
                  <th>DRIVER</th>
                  <th><button type="button" class="telemetry-th-sort" data-sort="lapsCompleted">LAPS</button></th>
                  <th><button type="button" class="telemetry-th-sort" data-sort="bestLap">BEST LAP</button></th>
                  <th>LAST LAP</th>
                  <th><button type="button" class="telemetry-th-sort" data-sort="averageSpeedKmh">AVG KM/H</button></th>
                  <th><button type="button" class="telemetry-th-sort" data-sort="topSpeedKmh">TOP KM/H</button></th>
                  <th>S1</th>
                  <th>S2</th>
                  <th>S3</th>
                  <th><button type="button" class="telemetry-th-sort" data-sort="cornerTime">CORNERS</button></th>
                  <th><button type="button" class="telemetry-th-sort" data-sort="straightTime">STRAIGHTS</button></th>
                </tr>
              </thead>
              <tbody id="telemetry-table-body"></tbody>
            </table>
          </div>
        </section>
      </div>
    `;

    this.subtitle = queryElement(this.root, '#telemetry-sub');
    this.count = queryElement(this.root, '#telemetry-count');
    this.searchInput = queryElement<HTMLInputElement>(this.root, '#telemetry-search');
    this.teamSelect = queryElement<HTMLSelectElement>(this.root, '#telemetry-team');
    this.sortSelect = queryElement<HTMLSelectElement>(this.root, '#telemetry-sort');
    this.scopes = queryElement(this.root, '#telemetry-scopes');
    this.metrics = queryElement(this.root, '#telemetry-metrics');
    this.metricNote = queryElement(this.root, '#telemetry-metric-note');
    this.kpi = queryElement(this.root, '#telemetry-kpi');
    this.compareSub = queryElement(this.root, '#telemetry-compare-sub');
    this.legend = queryElement(this.root, '#telemetry-legend');
    this.bars = queryElement(this.root, '#telemetry-bars');
    this.trendSub = queryElement(this.root, '#telemetry-trend-sub');
    this.trendNote = queryElement(this.root, '#telemetry-trend-note');
    this.lineWrap = queryElement(this.root, '#telemetry-line-wrap');
    this.lineSvg = queryElement<SVGSVGElement>(this.root, '#telemetry-line');
    this.chartTip = queryElement(this.root, '#telemetry-chart-tip');
    this.trendFoot = queryElement(this.root, '#telemetry-trend-foot');
    this.tableSub = queryElement(this.root, '#telemetry-table-sub');
    this.tableWrap = queryElement(this.root, '.telemetry-table-wrap');
    this.tableBody = queryElement(this.root, '#telemetry-table-body');

    this.sortSelect.innerHTML = TELEMETRY_SORT_ORDER.map(
      (id) => `<option value="${id}">${escapeHtml(TELEMETRY_SORT_LABELS[id])}</option>`,
    ).join('');
    this.scopes.innerHTML = TELEMETRY_SCOPE_ORDER.map(
      (id) =>
        `<button class="telemetry-scope-btn" type="button" data-scope="${id}" aria-pressed="false">${escapeHtml(TELEMETRY_SCOPE_LABELS[id])}</button>`,
    ).join('');
    this.metrics.innerHTML = TELEMETRY_METRICS.map(
      (metric) =>
        `<button class="telemetry-metric-btn" type="button" data-metric="${metric.id}" aria-pressed="false">${escapeHtml(metric.label)}</button>`,
    ).join('');

    this.root.addEventListener('click', this.handleClick);
    this.root.addEventListener('input', this.handleInput);
    this.root.addEventListener('change', this.handleChange);
    this.lineWrap.addEventListener('pointermove', this.handleLinePointer);
    this.lineWrap.addEventListener('pointerleave', this.hideChartTip);
  }

  get isOpen(): boolean {
    return this.openState;
  }

  open(data: TelemetryDashboardData): void {
    this.data = data;
    this.selectedDriverId =
      data.drivers.find((metrics) => metrics.isPlayer)?.driver.id ??
      data.drivers[0]?.driver.id ??
      null;
    this.search = '';
    this.team = 'all';
    this.scope = 'all';
    this.sort = 'position';
    this.metric = 'bestLap';
    this.searchInput.value = '';
    this.populateTeamOptions(data.drivers);
    this.subtitle.textContent = `${data.trackName.toUpperCase()} · ${data.sessionLabel} · ${data.totalLaps} LAPS · ${formatLapTime(data.raceTime)} · ${data.weatherLabel.toUpperCase()}`;
    this.count.textContent = `${data.drivers.length} DRIVERS`;
    this.previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.openState = true;
    this.root.classList.remove('is-hidden');
    this.root.setAttribute('aria-hidden', 'false');
    this.render();
    requestAnimationFrame(() => {
      this.root
        .querySelector<HTMLButtonElement>('#telemetry-close')
        ?.focus({ preventScroll: true });
    });
  }

  close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.hideChartTip();
    this.root.classList.add('is-hidden');
    this.root.setAttribute('aria-hidden', 'true');
    const previous = this.previouslyFocused;
    this.previouslyFocused = null;
    if (previous?.isConnected) previous.focus({ preventScroll: true });
  }

  private populateTeamOptions(drivers: readonly DriverMetrics[]): void {
    const teams = Array.from(new Set(drivers.map((metrics) => metrics.driver.team))).sort((a, b) =>
      a.localeCompare(b),
    );
    this.teamSelect.replaceChildren();
    const allOption = document.createElement('option');
    allOption.value = 'all';
    allOption.textContent = 'All teams';
    this.teamSelect.appendChild(allOption);
    for (const team of teams) {
      const option = document.createElement('option');
      option.value = team;
      option.textContent = team;
      this.teamSelect.appendChild(option);
    }
    this.teamSelect.value = 'all';
  }

  private render(): void {
    const data = this.data;
    if (!data) return;
    this.renderControls();
    const filtered = filterDriverMetrics(data.drivers, {
      search: this.search,
      team: this.team,
      scope: this.scope,
    });
    if (
      filtered.length > 0 &&
      !filtered.some((metrics) => metrics.driver.id === this.selectedDriverId)
    ) {
      this.selectedDriverId = filtered[0]?.driver.id ?? null;
    }
    const selected =
      data.drivers.find((metrics) => metrics.driver.id === this.selectedDriverId) ?? null;
    this.renderKpis(selected, data);
    this.renderBars(filtered, selected);
    this.renderTrend(selected);
    this.renderTable(filtered, selected, data);
  }

  private renderControls(): void {
    this.sortSelect.value = this.sort;
    this.teamSelect.value = this.team;
    this.scopes.querySelectorAll<HTMLButtonElement>('[data-scope]').forEach((button) => {
      const active = button.dataset.scope === this.scope;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    this.metrics.querySelectorAll<HTMLButtonElement>('[data-metric]').forEach((button) => {
      const active = button.dataset.metric === this.metric;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    this.root
      .querySelectorAll<HTMLButtonElement>('[data-sort].telemetry-th-sort')
      .forEach((button) => {
        const active = button.dataset.sort === this.sort;
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    const metric = getTelemetryMetric(this.metric);
    this.metricNote.textContent = `${metric.label} · ${metric.lowerIsBetter ? 'lower is better' : 'higher is better'}`;
    if (metric.id === 'sectors') {
      this.legend.innerHTML = `
        <span><i class="telemetry-seg-dot s1"></i>S1</span>
        <span><i class="telemetry-seg-dot s2"></i>S2</span>
        <span><i class="telemetry-seg-dot s3"></i>S3</span>
      `;
    } else {
      this.legend.innerHTML = `<span class="telemetry-legend-note">${escapeHtml(metric.lowerIsBetter ? 'Faster = longer bar' : 'Higher = longer bar')}</span>`;
    }
  }

  private renderKpis(selected: DriverMetrics | null, data: TelemetryDashboardData): void {
    if (!selected) {
      this.kpi.innerHTML =
        '<div class="telemetry-empty">No driver selected. Adjust the filters to inspect a car.</div>';
      return;
    }
    const status = driverStatusLabel(selected, data.isFinal);
    const positionText =
      selected.position !== null ? `P${selected.position}` : selected.retired ? 'DNF' : '—';
    const aiLevel =
      selected.aiLevel !== null ? ` · ${AI_LEVELS[selected.aiLevel].label.toUpperCase()} AI` : '';
    const tiles: readonly [string, string][] = [
      ['BEST LAP', formatLapTime(selected.bestLap)],
      ['AVG SPEED', `${Math.round(selected.averageSpeedKmh)} <i>KM/H</i>`],
      ['TOP SPEED', `${Math.round(selected.topSpeedKmh)} <i>KM/H</i>`],
      ['LAPS', `${selected.lapsCompleted} <i>/ ${data.totalLaps}</i>`],
      ['DISTANCE', `${selected.distanceKm.toFixed(2)} <i>KM</i>`],
      ['BEST S1', formatSectorTime(selected.bestSectors[0])],
      ['BEST S2', formatSectorTime(selected.bestSectors[1])],
      ['BEST S3', formatSectorTime(selected.bestSectors[2])],
      ['CORNERS', formatClock(selected.cornerTime)],
      ['STRAIGHTS', formatClock(selected.straightTime)],
    ];
    const playerBadge =
      selected.isPlayer && selected.driver.name.toLowerCase() !== 'you' ? '<em>YOU</em>' : '';
    this.kpi.innerHTML = `
      <div class="telemetry-driver-id">
        <i class="telemetry-driver-bar" style="background:${escapeHtml(selected.driver.primary)}"></i>
        <div class="telemetry-driver-copy">
          <small>SELECTED DRIVER · ${escapeHtml(status)}</small>
          <b>${escapeHtml(selected.driver.name)}${playerBadge}</b>
          <span>${escapeHtml(selected.driver.team)} · #${selected.driver.number}${aiLevel}</span>
        </div>
        <div class="telemetry-driver-pos">
          <small>${selected.position !== null ? 'POSITION' : 'STATUS'}</small>
          <b>${positionText}</b>
        </div>
      </div>
      <div class="telemetry-kpi-grid">
        ${tiles
          .map(([label, value]) => `<div><small>${label}</small><b>${value}</b></div>`)
          .join('')}
      </div>
    `;
  }

  private renderBars(filtered: readonly DriverMetrics[], selected: DriverMetrics | null): void {
    const scrollTop = this.bars.scrollTop;
    if (filtered.length === 0) {
      this.compareSub.textContent = '0 drivers shown';
      this.bars.innerHTML =
        '<div class="telemetry-empty">No drivers match the active filters.</div>';
      return;
    }
    const metric = getTelemetryMetric(this.metric);
    const rows = sortDriverMetricsByMetric(filtered, metric.id);
    const values = rows.map((metrics) =>
      metric.id === 'sectors' ? totalBestSectorTime(metrics) : metric.value(metrics),
    );
    const fractions = computeBarFractions(values, metric.lowerIsBetter);
    this.compareSub.textContent = `${rows.length} shown · ranked by ${metric.label.toLowerCase()}`;
    this.bars.innerHTML = rows
      .map((metrics, index) => {
        const selectedClass = metrics.driver.id === selected?.driver.id ? ' is-selected' : '';
        const value = values[index] ?? null;
        const fraction = fractions[index] ?? 0;
        let bar = '';
        if (metric.id === 'sectors' && value !== null && value > 0) {
          const segments = metrics.bestSectors
            .map((split, sectorIndex) => {
              const width = ((split ?? 0) / value) * 100;
              return `<i class="telemetry-bar-seg s${sectorIndex + 1}" style="width:${width.toFixed(2)}%"></i>`;
            })
            .join('');
          bar = `<i class="telemetry-bar-stack" style="width:${(fraction * 100).toFixed(2)}%">${segments}</i>`;
        } else if (metric.id !== 'sectors') {
          bar = `<i class="telemetry-bar-fill" style="width:${(fraction * 100).toFixed(2)}%;background:${escapeHtml(metrics.driver.primary)}"></i>`;
        }
        const title =
          metric.id === 'sectors'
            ? `${metrics.driver.name} · S1 ${formatSectorTime(metrics.bestSectors[0])} · S2 ${formatSectorTime(metrics.bestSectors[1])} · S3 ${formatSectorTime(metrics.bestSectors[2])}`
            : `${metrics.driver.name} · ${metric.label}: ${metric.format(metrics)}`;
        const position = metrics.position !== null ? `P${metrics.position}` : '—';
        return `
          <button type="button" class="telemetry-bar-row${selectedClass}" data-driver-id="${escapeHtml(metrics.driver.id)}" aria-pressed="${metrics.driver.id === selected?.driver.id ? 'true' : 'false'}" title="${escapeHtml(title)}">
            <span class="telemetry-bar-pos">${position}</span>
            <span class="telemetry-bar-driver"><i style="background:${escapeHtml(metrics.driver.primary)}"></i><b>${escapeHtml(metrics.driver.code)}</b></span>
            <span class="telemetry-bar-track">${bar}</span>
            <span class="telemetry-bar-value">${escapeHtml(metric.format(metrics))}</span>
          </button>
        `;
      })
      .join('');
    this.bars.scrollTop = scrollTop;
  }

  private renderTrend(selected: DriverMetrics | null): void {
    const laps = selected?.lapTimes ?? [];
    this.hideChartTip();
    if (!selected || laps.length === 0) {
      this.trendSub.textContent = selected ? `${selected.driver.code} · no completed laps` : '';
      this.trendNote.textContent = '';
      this.lineSvg.innerHTML = `<text x="280" y="108" text-anchor="middle" class="telemetry-chart-empty">${selected ? 'No completed laps yet' : 'No driver selected'}</text>`;
      this.lineSvg.setAttribute(
        'aria-label',
        selected
          ? `${selected.driver.name} lap-time trend: no completed laps`
          : 'No driver selected',
      );
      this.trendFoot.textContent = selected
        ? `${selected.driver.name} has not completed a timed lap yet.`
        : 'Adjust the filters to pick a driver.';
      return;
    }
    const best = Math.min(...laps);
    const bestIndex = laps.indexOf(best);
    const average = laps.reduce((sum, time) => sum + time, 0) / laps.length;
    const spread = Math.max(...laps) - best;
    this.trendSub.textContent = `${selected.driver.code} · ${laps.length} completed ${laps.length === 1 ? 'lap' : 'laps'}`;
    this.trendNote.textContent = `BEST ${formatLapTime(best)}`;
    this.trendFoot.textContent = `Best L${bestIndex + 1} ${formatLapTime(best)} · Average ${formatLapTime(average)} · Spread ${spread.toFixed(3)}s`;
    this.lineSvg.setAttribute(
      'aria-label',
      `${selected.driver.name} lap-time trend: best ${formatLapTime(best)}, average ${formatLapTime(average)}, ${laps.length} laps`,
    );
    this.lineSvg.innerHTML = this.buildLapChart(laps, bestIndex);
  }

  private buildLapChart(laps: readonly number[], bestIndex: number): string {
    const width = 560;
    const height = 210;
    const pad = { left: 64, right: 20, top: 20, bottom: 28 };
    const innerWidth = width - pad.left - pad.right;
    const innerHeight = height - pad.top - pad.bottom;
    const minimum = Math.min(...laps);
    const maximum = Math.max(...laps);
    const flat = maximum - minimum < 0.001;
    const margin = flat ? Math.max(0.5, minimum * 0.01) : (maximum - minimum) * 0.18;
    const yMin = Math.max(0, minimum - margin);
    const yMax = maximum + margin;
    const xFor = (index: number): number =>
      laps.length === 1
        ? pad.left + innerWidth / 2
        : pad.left + (index / (laps.length - 1)) * innerWidth;
    const yFor = (time: number): number =>
      pad.top + ((yMax - time) / Math.max(yMax - yMin, 0.001)) * innerHeight;

    const grid: string[] = [];
    for (let i = 0; i < 4; i++) {
      const ratio = i / 3;
      const y = pad.top + innerHeight * ratio;
      const value = yMax - (yMax - yMin) * ratio;
      grid.push(
        `<line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${width - pad.right}" y2="${y.toFixed(1)}" class="telemetry-grid-line" />`,
        `<text x="${pad.left - 8}" y="${(y + 3).toFixed(1)}" text-anchor="end" class="telemetry-axis-label">${formatLapTime(value)}</text>`,
      );
    }

    const points = laps.map((time, index) => ({
      x: xFor(index),
      y: yFor(time),
      time,
      index,
    }));
    const polyline = points.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ');
    const area =
      points.length > 1
        ? `<polygon class="telemetry-trend-area" points="${pad.left},${(pad.top + innerHeight).toFixed(1)} ${polyline} ${(width - pad.right).toFixed(1)},${(pad.top + innerHeight).toFixed(1)}" />`
        : '';
    const xLabels = points
      .map(
        (point) =>
          `<text x="${point.x.toFixed(1)}" y="${height - 8}" text-anchor="middle" class="telemetry-axis-label">L${point.index + 1}</text>`,
      )
      .join('');
    const dots = points
      .map((point) => {
        const isBest = point.index === bestIndex;
        return `<circle class="telemetry-line-point${isBest ? ' is-best' : ''}" cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="${isBest ? 5 : 4}" data-lap-point data-lap="${point.index + 1}" data-time="${point.time}" tabindex="0" role="img" aria-label="Lap ${point.index + 1}: ${formatLapTime(point.time)}" />`;
      })
      .join('');

    return `
      ${grid.join('')}
      ${area}
      ${points.length > 1 ? `<polyline class="telemetry-trend-line" points="${polyline}" />` : ''}
      ${dots}
      ${xLabels}
    `;
  }

  private renderTable(
    filtered: readonly DriverMetrics[],
    selected: DriverMetrics | null,
    data: TelemetryDashboardData,
  ): void {
    const rows = sortDriverMetrics(filtered, this.sort);
    const scrollTop = this.tableWrap.scrollTop;
    const scrollLeft = this.tableWrap.scrollLeft;
    this.tableSub.textContent = `${rows.length} of ${data.drivers.length} shown · sorted by ${TELEMETRY_SORT_LABELS[this.sort].toLowerCase()}`;
    if (rows.length === 0) {
      this.tableBody.innerHTML =
        '<tr><td colspan="12" class="telemetry-empty-cell">No drivers match the active filters.</td></tr>';
      return;
    }
    this.tableBody.innerHTML = rows
      .map((metrics) => {
        const classes = ['telemetry-row'];
        if (metrics.driver.id === selected?.driver.id) classes.push('is-selected');
        if (metrics.isPlayer) classes.push('is-player');
        if (metrics.retired) classes.push('is-retired');
        const position =
          metrics.position !== null ? String(metrics.position).padStart(2, '0') : '—';
        const playerBadge =
          metrics.isPlayer && metrics.driver.name.toLowerCase() !== 'you' ? '<em>YOU</em>' : '';
        return `
          <tr class="${classes.join(' ')}" data-driver-id="${escapeHtml(metrics.driver.id)}">
            <td class="telemetry-cell-pos">${position}</td>
            <td class="telemetry-cell-driver">
              <button type="button" class="telemetry-driver-link" data-driver-id="${escapeHtml(metrics.driver.id)}" aria-pressed="${metrics.driver.id === selected?.driver.id ? 'true' : 'false'}">
                <i style="background:${escapeHtml(metrics.driver.primary)}"></i>
                <span><b>${escapeHtml(metrics.driver.name)}${playerBadge}</b><small>${escapeHtml(metrics.driver.team)} · #${metrics.driver.number}</small></span>
              </button>
            </td>
            <td>${metrics.lapsCompleted}</td>
            <td>${formatLapTime(metrics.bestLap)}</td>
            <td>${formatLapTime(metrics.lastLap)}</td>
            <td>${Math.round(metrics.averageSpeedKmh)}</td>
            <td>${Math.round(metrics.topSpeedKmh)}</td>
            <td>${formatSectorTime(metrics.bestSectors[0])}</td>
            <td>${formatSectorTime(metrics.bestSectors[1])}</td>
            <td>${formatSectorTime(metrics.bestSectors[2])}</td>
            <td>${formatClock(metrics.cornerTime)}</td>
            <td>${formatClock(metrics.straightTime)}</td>
          </tr>
        `;
      })
      .join('');
    this.tableWrap.scrollTop = scrollTop;
    this.tableWrap.scrollLeft = scrollLeft;
  }

  private readonly handleClick = (event: Event): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest('[data-telemetry-close]')) {
      this.close();
      return;
    }
    const scopeButton = target.closest<HTMLButtonElement>('[data-scope]');
    if (scopeButton?.dataset.scope) {
      this.scope = scopeButton.dataset.scope as TelemetryScope;
      this.render();
      return;
    }
    const metricButton = target.closest<HTMLButtonElement>('[data-metric]');
    if (metricButton?.dataset.metric) {
      this.metric = metricButton.dataset.metric as TelemetryMetricId;
      this.render();
      return;
    }
    const sortButton = target.closest<HTMLButtonElement>('[data-sort].telemetry-th-sort');
    if (sortButton?.dataset.sort) {
      this.sort = sortButton.dataset.sort as TelemetrySortId;
      this.render();
      return;
    }
    const driverTarget = target.closest<HTMLElement>('[data-driver-id]');
    if (driverTarget?.dataset.driverId) {
      this.selectedDriverId = driverTarget.dataset.driverId;
      this.render();
    }
  };

  private readonly handleInput = (event: Event): void => {
    if (event.target === this.searchInput) {
      this.search = this.searchInput.value;
      this.render();
    }
  };

  private readonly handleChange = (event: Event): void => {
    if (event.target === this.teamSelect) {
      this.team = this.teamSelect.value;
      this.render();
    } else if (event.target === this.sortSelect) {
      this.sort = this.sortSelect.value as TelemetrySortId;
      this.render();
    }
  };

  private readonly handleLinePointer = (event: PointerEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) {
      this.hideChartTip();
      return;
    }
    const point = target.closest<SVGElement>('[data-lap-point]');
    if (!point) {
      this.hideChartTip();
      return;
    }
    const lap = point.getAttribute('data-lap') ?? '';
    const time = Number(point.getAttribute('data-time'));
    const rect = this.lineWrap.getBoundingClientRect();
    const tipWidth = 118;
    const tipHeight = 50;
    const left = Math.min(
      Math.max(event.clientX - rect.left + 12, 8),
      Math.max(8, rect.width - tipWidth),
    );
    const top = Math.min(
      Math.max(event.clientY - rect.top - tipHeight - 8, 8),
      Math.max(8, rect.height - tipHeight),
    );
    this.chartTip.innerHTML = `<b>LAP ${escapeHtml(lap)}</b><span>${formatLapTime(time)}</span>`;
    this.chartTip.style.left = `${left}px`;
    this.chartTip.style.top = `${top}px`;
    this.chartTip.classList.add('is-on');
    this.chartTip.setAttribute('aria-hidden', 'false');
  };

  private readonly hideChartTip = (): void => {
    this.chartTip.classList.remove('is-on');
    this.chartTip.setAttribute('aria-hidden', 'true');
  };
}
