// Graf průběhu dávkového příkonu podél trajektorie (jen pro model pycari, který průběh vrací).
// Dva grafy pod sebou se společnou časovou osou: dávkový příkon (µSv/h) a výška letu (m).
// Každý graf má vlastní osu y (žádný graf se dvěma osami), najetím myší se ukáže hodnota.
import { t } from './i18n.js';

const FT_TO_M = 0.3048;
const SVG_NS = 'http://www.w3.org/2000/svg';

function el(name, attrs = {}, parent) {
  const e = document.createElementNS(SVG_NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}

// „Hezké“ hodnoty pro dělení osy
function niceTicks(max, count = 4) {
  if (!(max > 0)) return [0];
  const raw = max / count;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw);
  const ticks = [];
  for (let v = 0; v <= max + step * 1e-9; v += step) ticks.push(+v.toFixed(10));
  if (ticks[ticks.length - 1] < max) ticks.push(+(ticks[ticks.length - 1] + step).toFixed(10));
  return ticks;
}

function timeTicks(maxMin) {
  const steps = [15, 30, 60, 120, 180, 240, 360];
  const step = steps.find(s => maxMin / s <= 7) || 720;
  const ticks = [];
  for (let v = 0; v <= maxMin; v += step) ticks.push(v);
  return ticks;
}

function fmtTime(min) {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return `${h}:${String(m).padStart(2, '0')}`;
}

function fmtNum(v, digits) {
  return v.toLocaleString(document.documentElement.lang || 'cs', {
    minimumFractionDigits: digits, maximumFractionDigits: digits,
  });
}

/**
 * Vykreslí graf do kontejneru.
 * @param {HTMLElement} container
 * @param {{time_min: number[], rate: number[], alt_ft: number[], cum_dose: number[]}} s
 */
export function renderDoseChart(container, s) {
  container.innerHTML = '';
  const n = s.time_min.length;
  if (n < 2) return;
  const altM = s.alt_ft.map(f => f * FT_TO_M);
  const tMax = s.time_min[n - 1];

  const W = 560, H = 300;
  const m = { left: 48, right: 14, top: 14 };
  const rateH = 170, gap = 34, altH = 52;
  const plotW = W - m.left - m.right;
  const rateTop = m.top, rateBottom = rateTop + rateH;
  const altTop = rateBottom + gap, altBottom = altTop + altH;

  const rateTicks = niceTicks(Math.max(...s.rate), 4);
  const rateMax = rateTicks[rateTicks.length - 1];
  const altTicks = niceTicks(Math.max(...altM), 2);
  const altMax = altTicks[altTicks.length - 1] || 1;

  const x = v => m.left + (v / tMax) * plotW;
  const yRate = v => rateBottom - (v / rateMax) * rateH;
  const yAlt = v => altBottom - (v / altMax) * altH;

  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'dose-chart-svg', role: 'img',
    'aria-label': t('chartAriaLabel') }, container);

  // Mřížka a osy y
  for (const v of rateTicks) {
    el('line', { x1: m.left, x2: W - m.right, y1: yRate(v), y2: yRate(v), class: v === 0 ? 'axis' : 'grid' }, svg);
    el('text', { x: m.left - 6, y: yRate(v) + 3.5, class: 'tick', 'text-anchor': 'end' }, svg).textContent = fmtNum(v, rateMax < 2 ? 1 : 0);
  }
  for (const v of altTicks) {
    el('line', { x1: m.left, x2: W - m.right, y1: yAlt(v), y2: yAlt(v), class: v === 0 ? 'axis' : 'grid' }, svg);
    el('text', { x: m.left - 6, y: yAlt(v) + 3.5, class: 'tick', 'text-anchor': 'end' }, svg).textContent = fmtNum(v / 1000, 0);
  }
  // Časová osa (pod oběma grafy) a popisky os
  for (const v of timeTicks(tMax)) {
    el('line', { x1: x(v), x2: x(v), y1: altBottom, y2: altBottom + 4, class: 'axis' }, svg);
    el('text', { x: x(v), y: altBottom + 16, class: 'tick', 'text-anchor': 'middle' }, svg).textContent = fmtTime(v);
  }
  el('text', { x: m.left, y: altTop - 6, class: 'axis-title' }, svg).textContent = t('chartAltitudeTitle');
  el('text', { x: W - m.right, y: altBottom + 16, class: 'tick', 'text-anchor': 'end', dy: 12 }, svg).textContent = t('chartTimeAxis');

  // Výška: tlumená plocha
  const altPts = s.time_min.map((v, i) => `${x(v).toFixed(1)},${yAlt(altM[i]).toFixed(1)}`);
  el('polygon', { points: `${x(0)},${yAlt(0)} ${altPts.join(' ')} ${x(tMax)},${yAlt(0)}`, class: 'alt-area' }, svg);

  // Dávkový příkon: jemná plocha pod čarou + čára 2 px
  const ratePts = s.time_min.map((v, i) => `${x(v).toFixed(1)},${yRate(s.rate[i]).toFixed(1)}`);
  el('polygon', { points: `${x(0)},${yRate(0)} ${ratePts.join(' ')} ${x(tMax)},${yRate(0)}`, class: 'rate-area' }, svg);
  el('polyline', { points: ratePts.join(' '), class: 'rate-line' }, svg);

  // Maximum: jediný přímý popisek v grafu
  let iMax = 0;
  s.rate.forEach((v, i) => { if (v > s.rate[iMax]) iMax = i; });
  const maxLabel = el('text', { x: x(s.time_min[iMax]), y: yRate(s.rate[iMax]) - 8, class: 'max-label', 'text-anchor': 'middle' }, svg);
  maxLabel.textContent = `max ${fmtNum(s.rate[iMax], 2)} µSv/h`;
  const mx = x(s.time_min[iMax]);
  if (mx < m.left + 50) maxLabel.setAttribute('text-anchor', 'start');
  if (mx > W - m.right - 50) maxLabel.setAttribute('text-anchor', 'end');

  // Hover: svislá čára přes oba grafy, body na křivkách a tooltip
  const hover = el('g', { class: 'hover', style: 'display:none' }, svg);
  const vline = el('line', { y1: rateTop, y2: altBottom, class: 'crosshair' }, hover);
  const dotRate = el('circle', { r: 4.5, class: 'dot-rate' }, hover);
  const dotAlt = el('circle', { r: 4, class: 'dot-alt' }, hover);
  const tip = document.createElement('div');
  tip.className = 'dose-chart-tooltip';
  tip.hidden = true;
  container.appendChild(tip);

  const hit = el('rect', { x: m.left, y: rateTop, width: plotW, height: altBottom - rateTop, fill: 'transparent' }, svg);
  const show = (evt) => {
    const r = svg.getBoundingClientRect();
    const px = (evt.clientX - r.left) * (W / r.width);
    const tm = Math.min(tMax, Math.max(0, (px - m.left) / plotW * tMax));
    let i = 0;
    let best = Infinity;
    s.time_min.forEach((v, k) => { const d = Math.abs(v - tm); if (d < best) { best = d; i = k; } });
    const cx = x(s.time_min[i]);
    hover.style.display = '';
    vline.setAttribute('x1', cx); vline.setAttribute('x2', cx);
    dotRate.setAttribute('cx', cx); dotRate.setAttribute('cy', yRate(s.rate[i]));
    dotAlt.setAttribute('cx', cx); dotAlt.setAttribute('cy', yAlt(altM[i]));
    tip.hidden = false;
    tip.innerHTML = `<div class="tt-time">${fmtTime(s.time_min[i])} ${t('chartSinceDeparture')}</div>
      <div><b>${fmtNum(s.rate[i], 2)}</b> µSv/h</div>
      <div class="tt-dim">${t('chartAltitude')}: ${fmtNum(Math.round(altM[i]), 0)} m</div>
      <div class="tt-dim">${t('chartCumulative')}: ${fmtNum(s.cum_dose[i], 1)} µSv</div>`;
    const left = cx / W * r.width;
    tip.style.left = `${left}px`;
    tip.classList.toggle('flip', left > r.width * 0.6);
  };
  hit.addEventListener('pointermove', show);
  hit.addEventListener('pointerdown', show);
  hit.addEventListener('pointerleave', () => { hover.style.display = 'none'; tip.hidden = true; });
}
