import { estimateDoseDetailed } from './doseModel.js';
import { renderDoseChart } from './doseChart.js';
import { t, getLang, setLang, LANGS } from './i18n.js';

function multilineToHtml(text) {
  return text
    .split('\n')
    .map(line => `<p>${line.replace(/</g, '&lt;')}</p>`)
    .join('');
}

function renderLangSwitcher() {
  const currentLang = getLang();
  return `
    <div id="langSwitcher" class="lang-switcher">
      ${LANGS.map(l => `<button type="button" class="lang-btn${l.code === currentLang ? ' active' : ''}" data-lang="${l.code}">${l.label}</button>`).join('')}
    </div>
  `;
}

function renderInfoBox() {
  return `
    <div id="infoBoxOverlay" class="info-box-overlay" hidden>
      <div id="infoBox" class="info-box" role="dialog" aria-modal="true" aria-labelledby="infoBoxTitle">
        <button type="button" id="infoBoxClose" class="info-box-close" title="${t('infoCloseTitle')}">✕</button>
        <h2 id="infoBoxTitle">Cosmic Odyssey - Flights</h2>
        <details open>
          <summary>${t('infoAboutTitle')}</summary>
          ${multilineToHtml(t('infoAboutText'))}
        </details>
        <details>
          <summary>${t('infoWhatTitle')}</summary>
          ${multilineToHtml(t('infoWhatText'))}
        </details>
        <details>
          <summary>${t('infoHowTitle')}</summary>
          ${multilineToHtml(t('infoHowText'))}
        </details>
        <details>
          <summary>${t('infoAuthorsTitle')}</summary>
          ${multilineToHtml(t('infoAuthorsText'))}
        </details>
        <p id="buildInfo" class="build-info"></p>
      </div>
    </div>
  `;
}

// --- Konstanty pro převod mezi stopami/metry a výškou globe.gl ---
// globe.gl používá jako jednotku výšky zlomek poloměru Země
const FT_TO_M = 0.3048;
const EARTH_RADIUS_M = 6371000;
// Letové výšky jsou ve skutečném měřítku na globu minimální,
// proto je pro vizualizaci zvětšíme, aby byla trasa vidět
const ALT_VISUAL_SCALE = 40;

function ftToGlobeAlt(ft) {
  return (ft * FT_TO_M) / EARTH_RADIUS_M * ALT_VISUAL_SCALE;
}

// --- Skupiny letišť podle regionu dynamicky z CSV ---
function groupAirportsByRegion(airports) {
    const groups = {};
    for (const airport of airports) {
      const region = airport.region || t('otherRegion');
      if (!groups[region]) groups[region] = [];
      groups[region].push(airport);
    }
    return groups;
  }
  // Úprava načítání letišť: načti i region
  function fetchAirports() {
    return fetch('/static/airports.csv')
        .then(response => response.text())
        .then(parseAirportsCSV);
  }

document.addEventListener('DOMContentLoaded', async () => {
  document.documentElement.lang = getLang();
  document.querySelector('#app').innerHTML = `
    <div id="globeContainer"></div>
    <div id="sidePanel">
      <div class="panel-title-row">
        <h2 class="panel-title">Cosmic Odyssey</h2>
        <div class="panel-title-controls">
          ${renderLangSwitcher()}
          <button type="button" id="infoButton" class="info-button" title="${t('infoButtonTitle')}">ℹ️</button>
        </div>
      </div>
      <button id="randomRouteBtn" class="random-route-btn">${t('randomAirportBtn')}</button>
      <div class="panel-section">
        <label>${t('routeLabel')}</label>
        <div id="routePointsList" style="margin-top:0.6em;"></div>
      </div>
      <div class="panel-section">
        <label for="flightLevel">${t('flightLevelLabel')}: <span id="flightLevelValue">10000</span> m</label>
        <input type="range" id="flightLevel" min="1000" max="16000" step="500" value="10000">
      </div>
      <div class="panel-section">
        <label>${t('flightDateLabel')}</label>
        <input type="hidden" id="flightDate" value="2025-01-01">
        <div id="flightDateWidget" class="flight-date-widget">
          <div class="cal-header">
            <button type="button" class="cal-nav" id="calPrevYear" aria-label="${t('calPrevYearAria')}">«</button>
            <button type="button" class="cal-nav" id="calPrev" aria-label="${t('calPrevMonthAria')}">‹</button>
            <div class="cal-title" id="calTitle"></div>
            <button type="button" class="cal-nav" id="calNext" aria-label="${t('calNextMonthAria')}">›</button>
            <button type="button" class="cal-nav" id="calNextYear" aria-label="${t('calNextYearAria')}">»</button>
          </div>
          <div class="cal-weekdays">
            ${t('weekdays').map(d => `<span>${d}</span>`).join('')}
          </div>
          <div class="cal-days" id="calDays"></div>
          <div class="cal-year-shortcuts" id="calYearShortcuts"></div>
        </div>
      </div>
      <div class="calculate-row">
        <button id="calculateBtn" class="calculate-btn">${t('calculateBtn')}</button>
        <div class="model-switch" id="modelSwitch" role="group" aria-label="${t('modelLabel')}" title="${t('modelLabel')}" hidden>
          <button type="button" class="lang-btn" data-model="cari7">CARI-7</button>
          <button type="button" class="lang-btn" data-model="pycari">pycari</button>
        </div>
      </div>
      <div id="doseResult"></div>
      <div id="historyPanel" class="history-panel"></div>
      <pre id="flightProfileDebug" style="display:none;"></pre>
      <div class="panel-logo">
        <img src="/static/logo.png" alt="${t('logoAlt')}" />
      </div>
    </div>
    ${renderInfoBox()}
  `;

  // --- Volba výpočetního modelu (pycari nebo CARI-7), pamatuje se v prohlížeči ---
  // Výchozí je pycari (stejné výsledky jako CARI-7, výpočet trvá zlomek sekundy);
  // když ho backend nemá, použije se CARI-7.
  const MODEL_NAMES = { cari7: 'CARI-7', pycari: 'pycari' };
  const MODEL_STORAGE_KEY = 'odysseyDoseModel';
  let doseModel = 'pycari';
  try { doseModel = localStorage.getItem(MODEL_STORAGE_KEY) || 'pycari'; } catch(e) {}
  function renderModelSwitch() {
    document.querySelectorAll('#modelSwitch [data-model]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.model === doseModel);
    });
  }
  document.querySelectorAll('#modelSwitch [data-model]').forEach(btn => {
    btn.addEventListener('click', () => {
      doseModel = btn.dataset.model;
      try { localStorage.setItem(MODEL_STORAGE_KEY, doseModel); } catch(e) {}
      renderModelSwitch();
    });
  });
  // Přepínač se ukáže, jen když backend nabízí víc než jeden model.
  // Výpočet na tuto odpověď čeká, aby se neposlal model, který backend nemá.
  const modelsReady = fetch('/api/models')
    .then(r => r.ok ? r.json() : null)
    .then(data => {
      const models = (data && data.models) || ['cari7'];
      if (!models.includes(doseModel)) doseModel = models[0];
      document.getElementById('modelSwitch').hidden = models.length < 2;
      renderModelSwitch();
    })
    .catch(() => { doseModel = 'cari7'; });
  renderModelSwitch();

  // --- Přepínač jazyka ---
  document.querySelectorAll('#langSwitcher .lang-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      setLang(btn.dataset.lang);
      location.reload();
    });
  });

  // --- Infobox "O aplikaci" ---
  const infoBoxOverlay = document.getElementById('infoBoxOverlay');
  const openInfoBox = () => { infoBoxOverlay.hidden = false; };
  const closeInfoBox = () => { infoBoxOverlay.hidden = true; };
  document.getElementById('infoButton').addEventListener('click', openInfoBox);

  // --- Verze sestavení (commit a datum) v infoboxu ---
  fetch('/api/version')
    .then(r => r.ok ? r.json() : null)
    .then(v => {
      if (!v) return;
      const known = x => x && x !== 'unknown';
      const parts = [];
      if (known(v.commit)) parts.push(`${t('buildCommitLabel')}: ${v.commit.slice(0, 7)}`);
      if (known(v.build_date)) {
        const d = new Date(v.build_date);
        const dateStr = isNaN(d) ? v.build_date : d.toLocaleString(getLang(), { dateStyle: 'medium', timeStyle: 'short' });
        parts.push(`${t('buildDateLabel')}: ${dateStr}`);
      }
      document.getElementById('buildInfo').textContent = parts.join(' · ');
    })
    .catch(() => {});
  document.getElementById('infoBoxClose').addEventListener('click', closeInfoBox);
  infoBoxOverlay.addEventListener('click', (e) => {
    if (e.target === infoBoxOverlay) closeInfoBox();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !infoBoxOverlay.hidden) closeInfoBox();
  });

  // --- Inicializace globe.gl ---
  const globeContainer = document.getElementById('globeContainer');
  // Denní textura z NASA Blue Marble (5400x2700) hostovaná lokálně
  const globe = Globe()(globeContainer)
    .globeImageUrl('/static/textures/earth-day.jpg')
    .bumpImageUrl('//unpkg.com/three-globe/example/img/earth-topology.png')
    .backgroundImageUrl('//unpkg.com/three-globe/example/img/night-sky.png')
    .atmosphereColor('#9cc6ff')
    .atmosphereAltitude(0.2)
    .showGraticules(false)
    .width(globeContainer.clientWidth)
    .height(globeContainer.clientHeight);

  // Velikost bodů a popisků se mění s přiblížením kamery, aby byly čitelné z dálky i zblízka
  let zoomScale = 1;
  function updateZoomScale(altitude) {
    const s = Math.min(3, Math.max(0.5, altitude / 0.9));
    if (Math.abs(s - zoomScale) / zoomScale < 0.08) return;
    zoomScale = s;
    globe.pointRadius(globe.pointRadius());
  }

  // Vrstva bodů trasy (odlet, mezipřistání, přílet)
  globe
    .pointsData([])
    .pointLat('lat')
    .pointLng('lon')
    .pointColor('color')
    .pointAltitude('alt')
    .pointRadius(d => d.radius * zoomScale)
    .pointResolution(16)
    .pointsMerge(false)
    .pointLabel(d => d.tooltip || '');

  // Popisky jako HTML prvky: čitelné při každém přiblížení a s diakritikou
  // (písmo vestavěných WebGL popisků globe.gl česká písmena neobsahuje)
  globe
    .htmlElementsData([])
    .htmlLat('lat')
    .htmlLng('lon')
    .htmlAltitude(0.01)
    .htmlTransitionDuration(0)
    .htmlElement(d => {
      const el = document.createElement('div');
      el.className = `globe-label ${d.kind}`;
      if (d.airportIdx !== undefined) {
        // Letiště mimo trasu: tečka a kód IATA, kliknutím se nastaví jako cíl
        el.innerHTML = '<span class="dot"></span><span class="code"></span>';
        el.querySelector('.code').textContent = d.label;
        el.title = `${d.name} – ${t('airportClickHint')}`;
        el.addEventListener('click', () => selectAirportAsArrival(d.airportIdx));
      } else {
        el.textContent = d.label;
      }
      d.el = el;
      updateLabelVisibility();
      return el;
    });

  // Skrýt popisky na odvrácené straně Země (HTML prvky glóbus nezakrývá)
  function updateLabelVisibility() {
    const pov = globe.pointOfView();
    const toRad = x => x * Math.PI / 180;
    const horizon = 1 / (1 + pov.altitude); // cos úhlu k obzoru při pohledu z výšky altitude
    for (const d of globe.htmlElementsData()) {
      if (!d.el) continue;
      const cosAngle = Math.sin(toRad(pov.lat)) * Math.sin(toRad(d.lat)) +
        Math.cos(toRad(pov.lat)) * Math.cos(toRad(d.lat)) * Math.cos(toRad(d.lon - pov.lng));
      d.el.style.visibility = cosAngle > horizon + 0.02 ? 'visible' : 'hidden';
    }
  }

  globe.onZoom(({ altitude }) => { updateZoomScale(altitude); updateLabelVisibility(); });

  // Pulzující kruhy kolem odletu a příletu
  globe
    .ringsData([])
    .ringLat('lat')
    .ringLng('lon')
    .ringColor(d => t => `rgba(${d.rgb}, ${Math.max(0, 1 - t)})`)
    .ringMaxRadius(2.2)
    .ringPropagationSpeed(1.6)
    .ringRepeatPeriod(1400);

  // Vrstva trajektorie: stín na zemi, plná čára trasy a animovaná „kometa“ ve směru letu
  globe
    .pathsData([])
    .pathPoints('coords')
    .pathPointLat(p => p[0])
    .pathPointLng(p => p[1])
    .pathPointAlt(p => p[2])
    .pathColor('color')
    .pathStroke('stroke')
    .pathResolution(1)
    .pathTransitionDuration(0)
    .pathDashLength('dashLength')
    .pathDashGap('dashGap')
    .pathDashInitialGap('dashInitialGap')
    .pathDashAnimateTime('dashAnimateTime');

  // --- Graf průběhu dávkového příkonu (tlačítko vlevo dole, jen po výpočtu modelem pycari) ---
  const chartBtn = document.createElement('button');
  chartBtn.type = 'button';
  chartBtn.id = 'doseChartBtn';
  chartBtn.className = 'dose-chart-btn';
  chartBtn.hidden = true;
  chartBtn.textContent = `📈 ${t('chartButton')}`;
  chartBtn.setAttribute('aria-expanded', 'false');
  const chartPanel = document.createElement('div');
  chartPanel.id = 'doseChartPanel';
  chartPanel.className = 'dose-chart-panel';
  chartPanel.hidden = true;
  chartPanel.innerHTML = `<div class="dose-chart-head">
      <div><div class="dose-chart-title">${t('chartTitle')}</div><div class="dose-chart-sub" id="doseChartSub"></div></div>
      <button type="button" class="dose-chart-close" aria-label="${t('chartClose')}">×</button>
    </div><div class="dose-chart-body" id="doseChartBody"></div>`;
  globeContainer.appendChild(chartPanel);
  globeContainer.appendChild(chartBtn);
  let chartSeries = null;
  function setChartOpen(open) {
    chartPanel.hidden = !open;
    chartBtn.setAttribute('aria-expanded', String(open));
    chartBtn.classList.toggle('active', open);
    if (!open && !chartSeries) chartBtn.hidden = true;
    if (open && chartSeries) renderDoseChart(document.getElementById('doseChartBody'), chartSeries);
  }
  // Otevřený graf zůstává otevřený: při změně trasy a během výpočtu se jen ztlumí,
  // po výpočtu se překreslí novými daty.
  function setChartStale(stale) {
    chartPanel.classList.toggle('stale', stale);
  }
  function setChartSeries(series, subtitle) {
    chartSeries = series;
    setChartStale(false);
    chartBtn.hidden = !series && chartPanel.hidden;
    document.getElementById('doseChartSub').textContent = subtitle;
    const body = document.getElementById('doseChartBody');
    if (!series) {
      body.innerHTML = `<div class="dose-chart-empty">${t('chartOnlyPycari')}</div>`;
      return;
    }
    if (!chartPanel.hidden) renderDoseChart(body, series);
  }
  chartBtn.addEventListener('click', () => setChartOpen(chartPanel.hidden));
  chartPanel.querySelector('.dose-chart-close').addEventListener('click', () => setChartOpen(false));

  // Přizpůsobení velikosti okna
  window.addEventListener('resize', () => {
    globe.width(globeContainer.clientWidth);
    globe.height(globeContainer.clientHeight);
  });

  // Jemné doladění ovládání kamery
  const controls = globe.controls();
  controls.enableDamping = true;
  controls.dampingFactor = 0.1;
  controls.rotateSpeed = 0.5;
  controls.zoomSpeed = 0.8;

  const airports = await fetchAirports();
  const airportGroups = groupAirportsByRegion(airports);

  function showDoseLoading() {
    doseResult.innerHTML = `<div class="dose-main"><span class="loader"></span> ${t('calculating')}</div>`;
  }

  // Funkce pro povolení/zakázání vstupů během výpočtu
  function setInputsDisabled(disabled) {
    flightLevelInput.disabled = disabled;
    flightDateInput.disabled = disabled;
    if (flightDateWidget) flightDateWidget.classList.toggle('disabled', disabled);
    document.querySelectorAll('.route-airport-select').forEach(el => el.disabled = disabled);
    document.querySelectorAll('.add-btn, .remove-btn, .flag-btn').forEach(el => el.disabled = disabled);
    const randomBtn = document.getElementById('randomRouteBtn');
    if (randomBtn) randomBtn.disabled = disabled;
    const calcBtn = document.getElementById('calculateBtn');
    if (calcBtn) calcBtn.disabled = disabled;
    document.querySelectorAll('#modelSwitch [data-model]').forEach(el => el.disabled = disabled);
  }

  // --- Nový stav: seznam bodů trasy (minimálně 2) ---
  // Výchozí trasa: Praha → Atény (podle kódu IATA, pořadí v CSV se může změnit)
  const findAirport = code => airports.findIndex(a => a.name.includes(`(${code})`));
  let routePoints = [findAirport('PRG'), findAirport('ATH')];
  if (routePoints.some(i => i < 0)) routePoints = [0, 1];
  // Vlastní (ručně vybrané) body, indexované podle pozice v routePoints
  // Mapa: index pozice -> { lat, lon }
  const customPoints = {};

  function renderRoutePointsList() {
    const listDiv = document.getElementById('routePointsList');
    listDiv.innerHTML = '';
    // Vytvořit horizontální řadu
    const row = document.createElement('div');
    row.className = 'route-points-row';

    for (let i = 0; i < routePoints.length; i++) {
      // Wrapper pro dropdown a tlačítka (flex)
      const pointBox = document.createElement('div');
      pointBox.className = 'route-point-box';
      pointBox.style.display = 'flex';
      pointBox.style.alignItems = 'center';
      pointBox.style.gap = '0.2em';

      // Dropdown letišť
      const select = document.createElement('select');
      select.className = 'route-airport-select';
      for (const region of Object.keys(airportGroups)) {
        const optgroup = document.createElement('optgroup');
        optgroup.label = region;
        for (const airport of airportGroups[region]) {
          const opt = document.createElement('option');
          opt.value = airports.indexOf(airport);
          opt.textContent = airport.name;
          optgroup.appendChild(opt);
        }
        if (optgroup.children.length > 0) select.appendChild(optgroup);
      }
      select.value = routePoints[i];
      select.onchange = (e) => {
        // Pokud byl na této pozici vlastní bod, odstraň ho
        if (routePoints[i] < 0 && customPoints[i]) {
          delete customPoints[i];
        }
        routePoints[i] = parseInt(e.target.value, 10);
        handlePointsChanged();
        renderRoutePointsList();
      };

      pointBox.appendChild(select);

      // Vlaječka (vlastní bod) za každým dropdownem
      const flagBtn = document.createElement('button');
      flagBtn.className = 'flag-btn';
      flagBtn.title = t('pickCustomPointTitle');
      flagBtn.innerText = '🏳️';
      flagBtn.onclick = () => {
        enablePickPoint(({lat, lon}) => {
          customPoints[i] = { lat, lon };
          routePoints[i] = -1000 - i; // Speciální index pro vlastní bod
          handlePointsChanged();
          renderRoutePointsList();
        });
      };
      pointBox.appendChild(flagBtn);

      // Křížek (odstranit) jen u přestupních bodů (ne první/poslední)
      if (routePoints.length > 2 && i > 0 && i < routePoints.length - 1) {
        const removeBtn = document.createElement('button');
        removeBtn.className = 'remove-btn';
        removeBtn.title = t('removeWaypointTitle');
        removeBtn.innerText = '✕';
        removeBtn.onclick = () => {
          routePoints.splice(i, 1);
          // Přeindexovat customPoints po odebrání
          reindexCustomPointsAfterRemove(i);
          handlePointsChanged();
          renderRoutePointsList();
        };
        pointBox.appendChild(removeBtn);
      }

      row.appendChild(pointBox);

      // Tlačítko + mezi každými dvěma body (kromě posledního)
      if (i < routePoints.length - 1) {
        const addBtn = document.createElement('button');
        addBtn.className = 'add-btn';
        addBtn.title = t('addWaypointTitle');
        addBtn.innerText = '+';
        addBtn.onclick = () => {
          // Nový bod bude kopie předchozího (nebo první letiště)
          routePoints.splice(i + 1, 0, routePoints[i]);
          // Přeindexovat customPoints po vložení
          reindexCustomPointsAfterInsert(i + 1);
          handlePointsChanged();
          renderRoutePointsList();
        };
        row.appendChild(addBtn);
      }
    }
    listDiv.appendChild(row);
    renderRouteMarkers();
  }

  // Pomocné funkce pro udržení konzistence customPoints při změně seznamu
  function reindexCustomPointsAfterInsert(insertedAt) {
    const newMap = {};
    for (const k of Object.keys(customPoints)) {
      const idx = parseInt(k, 10);
      newMap[idx >= insertedAt ? idx + 1 : idx] = customPoints[k];
    }
    for (const k of Object.keys(customPoints)) delete customPoints[k];
    Object.assign(customPoints, newMap);
  }
  function reindexCustomPointsAfterRemove(removedAt) {
    const newMap = {};
    for (const k of Object.keys(customPoints)) {
      const idx = parseInt(k, 10);
      if (idx === removedAt) continue;
      newMap[idx > removedAt ? idx - 1 : idx] = customPoints[k];
    }
    for (const k of Object.keys(customPoints)) delete customPoints[k];
    Object.assign(customPoints, newMap);
  }

  // --- Panel: seznam bodů trasy ---
  renderRoutePointsList();

  // --- Globální proměnná pro flightProfile ---
  let currentFlightProfile = [];

  // --- Pomocná funkce: vygeneruje body pro segment (start, konec stoupání, začátek klesání, cíl) včetně času ---
  function getSegmentProfile(start, startTime, end, flightLevel) {
  // Pomocné převody
  function toRad(deg) { return deg * Math.PI / 180; }
  function toDeg(rad) { return rad * 180 / Math.PI; }
  // Sférická vzdálenost (ortodroma)
  const R = 6371000;
  const lat1 = toRad(start.lat);
  const lon1 = toRad(start.lon);
  const lat2 = toRad(end.lat);
  const lon2 = toRad(end.lon);
  const d = 2 * Math.asin(Math.sqrt(
    Math.sin((lat2-lat1)/2)**2 + Math.cos(lat1)*Math.cos(lat2)*Math.sin((lon2-lon1)/2)**2
  ));
  const groundDistance = R * d;
  // Délka stoupání/klesání podle úhlu 30°
  const maxClimbDist = flightLevel / Math.tan(Math.PI / 40); // v metrech
  let climbDist = Math.min(maxClimbDist, groundDistance/2);
  let cruiseDist = groundDistance - 2*climbDist;
  // Frakce na ortodromě
  const climbFrac = climbDist / groundDistance;
  const descentFrac = (groundDistance - climbDist) / groundDistance;
  // Sférická interpolace
  function interpolateLatLon(lat1, lon1, lat2, lon2, f) {
    lat1 = toRad(lat1); lon1 = toRad(lon1);
    lat2 = toRad(lat2); lon2 = toRad(lon2);
    const d = 2 * Math.asin(Math.sqrt(
      Math.sin((lat2-lat1)/2)**2 + Math.cos(lat1)*Math.cos(lat2)*Math.sin((lon2-lon1)/2)**2
    ));
    if (d === 0) return {lat: toDeg(lat1), lon: toDeg(lon1)};
    const A = Math.sin((1-f)*d)/Math.sin(d);
    const B = Math.sin(f*d)/Math.sin(d);
    const x = A*Math.cos(lat1)*Math.cos(lon1) + B*Math.cos(lat2)*Math.cos(lon2);
    const y = A*Math.cos(lat1)*Math.sin(lon1) + B*Math.cos(lat2)*Math.sin(lon2);
    const z = A*Math.sin(lat1) + B*Math.sin(lat2);
    const lat = Math.atan2(z, Math.sqrt(x*x + y*y));
    const lon = Math.atan2(y, x);
    return {lat: toDeg(lat), lon: toDeg(lon)};
  }
  // Výpočet časů
  const speed = 850; // km/h
  const climbTime = (climbDist/1000) / (speed/3) * 60; // min
  console.log('climbTime', climbTime);
  const cruiseTime = (cruiseDist/1000) / speed * 60;
  const descentTime = (climbDist/1000) / (speed/3) * 60;
  // Body na ortodromě
  const startClimb = { lat: start.lat, lon: start.lon, alt: 0, time_min: startTime };
  const endClimb = interpolateLatLon(start.lat, start.lon, end.lat, end.lon, climbFrac);
  endClimb.alt = flightLevel;
  endClimb.time_min = startTime + climbTime;
  const startDescent = interpolateLatLon(start.lat, start.lon, end.lat, end.lon, descentFrac);
  startDescent.alt = flightLevel;
  startDescent.time_min = startTime + climbTime + cruiseTime;
  const endDescent = { lat: end.lat, lon: end.lon, alt: 0, time_min: startTime + climbTime + cruiseTime + descentTime };
  return [startClimb, endClimb, startDescent, endDescent];
}

  // Pomocná funkce: vrátí {lat, lon} pro bod v routePoints (letiště nebo vlastní bod)
  function getRoutePoint(i) {
    const idx = routePoints[i];
    if (idx >= 0) {
      return airports[idx];
    } else if (customPoints[i]) {
      return { lat: customPoints[i].lat, lon: customPoints[i].lon };
    }
    return undefined;
  }

  // --- Generování flightProfile na jednom místě ---
  function generateFlightProfile() {
    if (routePoints.length < 2) return [];
    let flightProfile = [];
    let totalTime = 0;
    const fl_ft = flightLevel * 3.28084;
    for (let i = 0; i < routePoints.length - 1; i++) {
      const start = getRoutePoint(i);
      const end = getRoutePoint(i+1);
      if (!start || !end) continue;
      const seg = getSegmentProfile(start, totalTime, end, flightLevel);
      // Převod alt na alt_ft a přidání do flightProfile
      if (i === 0) flightProfile.push({ lat: seg[0].lat, lon: seg[0].lon, alt_ft: seg[0].alt * 3.28084, time_min: seg[0].time_min });
      flightProfile.push({ lat: seg[1].lat, lon: seg[1].lon, alt_ft: seg[1].alt * 3.28084, time_min: seg[1].time_min });
      flightProfile.push({ lat: seg[2].lat, lon: seg[2].lon, alt_ft: seg[2].alt * 3.28084, time_min: seg[2].time_min });
      flightProfile.push({ lat: seg[3].lat, lon: seg[3].lon, alt_ft: seg[3].alt * 3.28084, time_min: seg[3].time_min });
      totalTime = seg[3].time_min;
    }
    return flightProfile;
  }

  // Odstranění debug panelu s výpisem trasy
  const debugEl = document.getElementById('flightProfileDebug');
  if (debugEl) debugEl.remove();

  function showFlightProfileDebug(profile) {
    // Již nic nezobrazovat
  }

  let lastCalculationTimeout = null;

  // --- Historie výpočtů ---
  let calculationHistory = (() => {
    try { return JSON.parse(localStorage.getItem('calcHistory') || '[]'); } catch(e) { return []; }
  })();

  function getShortName(name) {
    const m = name && name.match(/\((\w{2,4})\)/);
    return m ? m[1] : (name ? name.slice(0, 4) : '?');
  }

  function saveToHistory(dose, date, model) {
    const fromIdx = routePoints[0];
    const toIdx = routePoints[routePoints.length - 1];
    const fromName = fromIdx >= 0 ? (airports[fromIdx]?.name || '') : t('shortPointLabel');
    const toName = toIdx >= 0 ? (airports[toIdx]?.name || '') : t('shortPointLabel');
    const entry = {
      dose,
      from: getShortName(fromName),
      to: getShortName(toName),
      date: toISODate(date),
      flightLevel,
      model,
      routePoints: [...routePoints],
      customPoints: JSON.parse(JSON.stringify(customPoints))
    };
    calculationHistory.push(entry);
    if (calculationHistory.length > 10) calculationHistory.shift();
    try { localStorage.setItem('calcHistory', JSON.stringify(calculationHistory)); } catch(e) {}
  }

  function renderHistory() {
    const panel = document.getElementById('historyPanel');
    if (!panel) return;
    if (calculationHistory.length === 0) { panel.innerHTML = ''; return; }
    const maxDose = Math.max(...calculationHistory.map(e => e.dose), 0.01);
    const cols = calculationHistory.map((e, i) => {
      const barH = Math.round((e.dose / maxDose) * 100);
      const d = parseISODate(e.date);
      const yymm = `${String(d.getFullYear()).slice(2)}/${String(d.getMonth()+1).padStart(2,'0')}`;
      const flStr = Math.round(e.flightLevel / 100) * 100;
      return `<div class="hcol${i===calculationHistory.length-1?' hcol-active':''}" data-idx="${i}">
        <div class="hbar-wrap"><div class="hbar" style="height:${barH}%"></div></div>
        <div class="hval hdose">${e.dose.toFixed(1)}</div>
        <div class="hval">${e.from}</div>
        <div class="hval">${e.to}</div>
        <div class="hval">${yymm}</div>
        <div class="hval">${flStr}</div>
      </div>`;
    }).join('');
    panel.innerHTML = `<div class="history-outer">
      <div class="history-row-labels">
        <div class="hrl-bar-space"></div>
        <div class="hrl">${t('historyDoseLabel')}</div>
        <div class="hrl">${t('historyFromLabel')}</div>
        <div class="hrl">${t('historyToLabel')}</div>
        <div class="hrl">${t('historyDateLabel')}</div>
        <div class="hrl">${t('historyFlLabel')}</div>
      </div>
      <div class="history-cols">${cols}</div>
    </div>`;
    panel.querySelectorAll('.hcol').forEach(col => {
      col.addEventListener('click', () => {
        const idx = parseInt(col.dataset.idx, 10);
        restoreFromHistory(calculationHistory[idx]);
      });
    });
  }

  async function restoreFromHistory(entry) {
    routePoints = [...entry.routePoints];
    for (const k of Object.keys(customPoints)) delete customPoints[k];
    Object.assign(customPoints, JSON.parse(JSON.stringify(entry.customPoints)));
    flightLevel = entry.flightLevel;
    flightLevelInput.value = flightLevel;
    flightLevelValue.textContent = flightLevel;
    const d = parseISODate(entry.date);
    selectedDate = d;
    viewYear = d.getFullYear();
    viewMonth = d.getMonth();
    flightDateInput.value = entry.date;
    renderCalendar();
    renderRoutePointsList();
    handlePointsChanged();
    await runCalculation();
  }

function pickRandomAirports() {
  if (!airports || airports.length < 2) return [0, 1];
  let idx1 = 0; // První letiště vždy první v seznamu
  let idx2;
  do {
    idx2 = Math.floor(Math.random() * airports.length);
  } while (idx2 === idx1);
  return [idx1, idx2];
}

async function resetRouteToRandomAirports() {
  for (const k of Object.keys(customPoints)) delete customPoints[k];
  routePoints = pickRandomAirports();
  renderRoutePointsList();
  handlePointsChanged();
  await runCalculation();
}

function resetInactivityTimeout() {
  if (lastCalculationTimeout) clearTimeout(lastCalculationTimeout);
  lastCalculationTimeout = setTimeout(() => {
    resetRouteToRandomAirports();
  }, 2*60* 1000); // 2 minuty
}

// --- Výpočet dávky (voláno tlačítkem Spočítat nebo po resetu) ---
async function runCalculation() {
  currentFlightProfile = generateFlightProfile();
  showFlightProfileDebug(currentFlightProfile);
  if (!currentFlightProfile || currentFlightProfile.length < 2) return;
  showDoseLoading();
  setInputsDisabled(true);
  setChartStale(true);
  await modelsReady;
  let curDate = new Date(document.getElementById('flightDate').value);
  const usedModel = doseModel;
  const { dose, series } = await estimateDoseDetailed(currentFlightProfile, curDate, usedModel);
  setInputsDisabled(false);
  let totalTime = currentFlightProfile[currentFlightProfile.length - 1].time_min;
  let hours = Math.floor(totalTime / 60);
  let minutes = Math.round(totalTime % 60);
  let timeStr = hours > 0 ? `${hours} h ${minutes} min` : `${minutes} min`;
  const distanceKm = computeTotalDistanceKm();
  const distanceStr = `${Math.round(distanceKm)} km`;
  doseResult.innerHTML = `<div class="dose-main">${t('doseResultPrefix')}: ${dose.toFixed(1)} &#181;Sv</div><div>${t('modelLabel')}: ${MODEL_NAMES[usedModel]}</div><div>${t('flightTimePrefix')}: ${timeStr}</div><div>${t('distancePrefix')}: ${distanceStr}</div>`;
  const routeName = [0, routePoints.length - 1].map(i => getShortName(
    routePoints[i] >= 0 ? (airports[routePoints[i]]?.name || '') : t('shortPointLabel'))).join(' → ');
  setChartSeries(series, `${routeName} · ${toISODate(curDate)} · ${flightLevel} m · ${t('doseTotal')} ${dose.toFixed(1)} µSv`);
  saveToHistory(dose, curDate, usedModel);
  renderHistory();
  resetInactivityTimeout();
}

  // --- Výpočet celkové přeletěné vzdálenosti (ortodroma mezi sousedními body) ---
  function computeTotalDistanceKm() {
    if (routePoints.length < 2) return 0;
    const R = 6371; // km
    let total = 0;
    for (let i = 0; i < routePoints.length - 1; i++) {
      const a = getRoutePoint(i);
      const b = getRoutePoint(i + 1);
      if (!a || !b) continue;
      const lat1 = a.lat * Math.PI / 180;
      const lat2 = b.lat * Math.PI / 180;
      const dLat = (b.lat - a.lat) * Math.PI / 180;
      const dLon = (b.lon - a.lon) * Math.PI / 180;
      const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
      total += 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
    }
    return total;
  }

  // --- Aktualizace vrstvy letové trasy v globe.gl ---
  function updatePolyline() {
    if (!currentFlightProfile || currentFlightProfile.length < 2) {
      globe.pathsData([]);
      return;
    }
    const coords = [];
    for (const p of currentFlightProfile) {
      if (typeof p.lat === 'number' && typeof p.lon === 'number' && !isNaN(p.lat) && !isNaN(p.lon)) {
        coords.push([p.lat, p.lon, ftToGlobeAlt(p.alt_ft)]);
      }
    }
    if (coords.length < 2) {
      globe.pathsData([]);
      return;
    }
    // Průmět trasy na povrch zvýrazní výšku letu
    const ground = coords.map(([lat, lon]) => [lat, lon, 0.0015]);
    const solid = { dashLength: 1, dashGap: 0, dashInitialGap: 0, dashAnimateTime: 0 };
    globe.pathsData([
      { ...solid, coords: ground, color: 'rgba(10, 20, 40, 0.75)', stroke: 1.4 },
      { ...solid, coords, color: ['rgba(255, 120, 80, 0.55)', 'rgba(240, 192, 64, 0.55)', 'rgba(74, 168, 255, 0.55)'], stroke: 1.6 },
      { coords, color: 'rgba(255, 236, 170, 0.95)', stroke: 3.2,
        dashLength: 0.12, dashGap: 0.88, dashInitialGap: 0, dashAnimateTime: 5000 },
    ]);
  }

  let flightLevel = 10000;
  const flightLevelInput = document.getElementById('flightLevel');
  const flightLevelValue = document.getElementById('flightLevelValue');
  flightLevelInput.addEventListener('input', () => {
    flightLevel = parseInt(flightLevelInput.value, 10);
    flightLevelValue.textContent = flightLevel;
    // Výpočet se nespouští zde
  });
  flightLevelInput.addEventListener('change', () => {
    flightLevel = parseInt(flightLevelInput.value, 10);
    flightLevelValue.textContent = flightLevel;
    handlePointsChanged();
  });

  // --- Vlastní kalendář v panelu (místo nativního date inputu) ---
  const flightDateInput = document.getElementById('flightDate');
  const flightDateWidget = document.getElementById('flightDateWidget');
  const calTitle = document.getElementById('calTitle');
  const calDays = document.getElementById('calDays');
  const calPrev = document.getElementById('calPrev');
  const calNext = document.getElementById('calNext');
  const calPrevYear = document.getElementById('calPrevYear');
  const calNextYear = document.getElementById('calNextYear');
  const calYearShortcuts = document.getElementById('calYearShortcuts');

  // Zkratky na 1.1. vybraných letů
  const YEAR_SHORTCUTS = [2001, 2009, 2014, 2020, 2026];

  const CAL_MIN = new Date(2000, 0, 1);
  const CAL_MAX = new Date(2026, 11, 31);
  const CAL_MONTH_NAMES = t('monthNames');

  function parseISODate(str) {
    const [y, m, d] = str.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  function toISODate(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  function sameDay(a, b) {
    return a.getFullYear() === b.getFullYear()
      && a.getMonth() === b.getMonth()
      && a.getDate() === b.getDate();
  }

  let selectedDate = parseISODate(flightDateInput.value || '2025-01-01');
  let viewYear = selectedDate.getFullYear();
  let viewMonth = selectedDate.getMonth();

  // Vykreslení tlačítek-zkratek pod kalendářem (1.1. vybraných letů)
  function renderYearShortcuts() {
    calYearShortcuts.innerHTML = '';
    for (const y of YEAR_SHORTCUTS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cal-year-btn';
      btn.textContent = String(y);
      const target = new Date(y, 0, 1);
      // Zakázat zkratky mimo povolený rozsah kalendáře
      if (target < CAL_MIN || target > CAL_MAX) {
        btn.disabled = true;
      }
      if (sameDay(target, selectedDate)) {
        btn.classList.add('cal-year-btn-selected');
      }
      btn.addEventListener('click', () => {
        selectedDate = target;
        viewYear = y;
        viewMonth = 0;
        flightDateInput.value = toISODate(target);
        renderCalendar();
        handlePointsChanged();
      });
      calYearShortcuts.appendChild(btn);
    }
  }

  function renderCalendar() {
    calTitle.textContent = `${CAL_MONTH_NAMES[viewMonth]} ${viewYear}`;
    calDays.innerHTML = '';
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    // Týden začíná pondělím (JS: 0 = neděle)
    let startDay = firstOfMonth.getDay() - 1;
    if (startDay < 0) startDay = 6;
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    for (let i = 0; i < 42; i++) {
      const dayNum = i - startDay + 1;
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'cal-day';
      if (dayNum < 1 || dayNum > daysInMonth) {
        cell.classList.add('cal-day-empty');
        cell.disabled = true;
        cell.textContent = '';
      } else {
        const cellDate = new Date(viewYear, viewMonth, dayNum);
        cell.textContent = String(dayNum);
        if (cellDate < CAL_MIN || cellDate > CAL_MAX) {
          cell.classList.add('cal-day-outside');
          cell.disabled = true;
        }
        if (sameDay(cellDate, selectedDate)) {
          cell.classList.add('cal-day-selected');
        }
        cell.addEventListener('click', () => {
          selectedDate = cellDate;
          flightDateInput.value = toISODate(cellDate);
          renderCalendar();
          handlePointsChanged();
        });
      }
      calDays.appendChild(cell);
    }
    // Zakázat navigaci mimo povolený rozsah
    const lastDayPrev = new Date(viewYear, viewMonth, 0);
    calPrev.disabled = lastDayPrev < CAL_MIN;
    const firstDayNext = new Date(viewYear, viewMonth + 1, 1);
    calNext.disabled = firstDayNext > CAL_MAX;
    // Skok o rok dozadu/dopředu: zakázat, pokud už není ani jeden měsíc v povoleném rozsahu
    const lastDayPrevYear = new Date(viewYear - 1, viewMonth + 1, 0);
    calPrevYear.disabled = lastDayPrevYear < CAL_MIN;
    const firstDayNextYear = new Date(viewYear + 1, viewMonth, 1);
    calNextYear.disabled = firstDayNextYear > CAL_MAX;
    // Aktualizovat zvýraznění aktivní zkratky podle vybraného data
    renderYearShortcuts();
  }

  // Omezení zobrazeného měsíce do povoleného rozsahu
  function clampViewToRange() {
    const firstOfView = new Date(viewYear, viewMonth, 1);
    const lastOfView = new Date(viewYear, viewMonth + 1, 0);
    if (lastOfView < CAL_MIN) {
      viewYear = CAL_MIN.getFullYear();
      viewMonth = CAL_MIN.getMonth();
    } else if (firstOfView > CAL_MAX) {
      viewYear = CAL_MAX.getFullYear();
      viewMonth = CAL_MAX.getMonth();
    }
  }

  calPrev.addEventListener('click', () => {
    if (viewMonth === 0) { viewMonth = 11; viewYear -= 1; }
    else { viewMonth -= 1; }
    renderCalendar();
  });
  calNext.addEventListener('click', () => {
    if (viewMonth === 11) { viewMonth = 0; viewYear += 1; }
    else { viewMonth += 1; }
    renderCalendar();
  });
  calPrevYear.addEventListener('click', () => {
    viewYear -= 1;
    clampViewToRange();
    renderCalendar();
  });
  calNextYear.addEventListener('click', () => {
    viewYear += 1;
    clampViewToRange();
    renderCalendar();
  });

  renderCalendar();

  // --- Vizuální aktualizace trasy (bez výpočtu dávky) ---
  function handlePointsChanged() {
    currentFlightProfile = generateFlightProfile();
    showFlightProfileDebug(currentFlightProfile);
    renderRouteMarkers();
    updatePolyline();
    resetView();
    doseResult.innerHTML = `<span class="dose-hint">${t('pressCalculateHint')}</span>`;
    setChartStale(true); // průběh patří k předchozí trase
  }

  // Výchozí pozice pro zobrazení celé zeměkoule
  const globeLon = 14.26; // Praha, ale není podstatné, při velké výšce je vidět celá Země
  const globeLat = 50.100833;

  function resetView() {
    // Pokud existuje vykreslená trasa, plynule na ni přeletět
    if (currentFlightProfile && currentFlightProfile.length >= 2) {
      flyToRoute();
      return;
    }
    // Dynamicky posunout střed kamery podle šířky pravého panelu
    const panel = document.getElementById('sidePanel');
    const panelWidth = panel ? panel.offsetWidth : 0;
    const winWidth = window.innerWidth;
    // Poměr panelu vůči oknu (0..1)
    const panelFrac = Math.min(panelWidth / winWidth, 0.5); // max 50% ochrana
    // Výchozí střed (Praha)
    let centerLon = globeLon;
    let centerLat = globeLat;
    // Při pohledu z velké výšky posuneme střed doleva úměrně šířce panelu
    centerLon -= 180 * panelFrac;
    globe.pointOfView({ lat: centerLat, lng: centerLon, altitude: 2.5 }, 2500);
  }

  // Plynulý přelet na vykreslenou trasu
  function flyToRoute() {
    if (!currentFlightProfile || currentFlightProfile.length < 2) return;
    // Bounding box trasy (zvládne i přechod přes antimeridián)
    let minLat = Infinity, maxLat = -Infinity;
    const lons = [];
    for (const p of currentFlightProfile) {
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
      lons.push(p.lon);
    }
    // Výpočet těžiště lon jako průměr vektorů na jednotkové kružnici
    let sx = 0, sy = 0;
    for (const lon of lons) {
      const r = lon * Math.PI / 180;
      sx += Math.cos(r);
      sy += Math.sin(r);
    }
    const centerLon = Math.atan2(sy / lons.length, sx / lons.length) * 180 / Math.PI;
    const centerLat = (minLat + maxLat) / 2;
    // Maximální úhlový rozsah trasy
    let maxDelta = 0;
    for (const lon of lons) {
      let d = lon - centerLon;
      while (d > 180) d -= 360;
      while (d < -180) d += 360;
      maxDelta = Math.max(maxDelta, Math.abs(d));
    }
    const latDelta = (maxLat - minLat);
    const span = Math.max(latDelta, maxDelta * 2);
    // Empirický vztah mezi rozsahem a výškou kamery
    const altitude = Math.max(0.6, Math.min(2.5, span / 50 + 0.6));
    globe.pointOfView({ lat: centerLat, lng: centerLon, altitude }, 2500);
  }

  document.getElementById('randomRouteBtn').addEventListener('click', () => {
    resetRouteToRandomAirports();
  });

  // Po načtení rovnou nastav výchozí pohled
  resetView();

  // Funkce pro výběr vlastního bodu kliknutím na globus
  // Používá jednorázový onGlobeClick handler globe.gl
  function enablePickPoint(callback) {
    const prevCursor = globeContainer.style.cursor;
    globeContainer.style.cursor = 'crosshair';
    globe.onGlobeClick(({ lat, lng }) => {
      // Odregistrovat handler
      globe.onGlobeClick(null);
      globeContainer.style.cursor = prevCursor;
      callback({ lat, lon: lng });
    });
  }

  // Tlačítko Spočítat
  document.getElementById('calculateBtn').addEventListener('click', () => {
    runCalculation();
  });

  // Počáteční vykreslení trasy a výpočet
  handlePointsChanged();
  renderHistory();
  runCalculation();

  // Kliknutí na letiště na glóbu: nastaví ho jako cíl trasy
  function selectAirportAsArrival(idx) {
    const calcBtn = document.getElementById('calculateBtn');
    if (calcBtn && calcBtn.disabled) return; // probíhá výpočet
    const last = routePoints.length - 1;
    if (routePoints[last] === idx || routePoints[last - 1] === idx) return;
    delete customPoints[last];
    routePoints[last] = idx;
    handlePointsChanged();
    renderRoutePointsList();
  }

  function iataCode(name) {
    const m = /\(([A-Z0-9]{3,4})\)/.exec(name || '');
    return m ? m[1] : (name || '');
  }

  function renderRouteMarkers() {
    const points = [];
    const labels = [];
    const rings = [];
    const onRoute = new Set(routePoints.filter(idx => idx >= 0));
    // Všechna letiště, která nejsou na trase: tečka s kódem IATA, kliknutím cíl
    airports.forEach((a, idx) => {
      if (onRoute.has(idx)) return;
      labels.push({ lat: a.lat, lon: a.lon, label: iataCode(a.name), kind: 'airport', airportIdx: idx, name: a.name });
    });
    for (let i = 0; i < routePoints.length; i++) {
      let label = '';
      let color = '#ff5050';
      if (i === routePoints.length - 1) color = '#4aa8ff';
      else if (i > 0) color = '#f0a040';
      let lat, lon;
      if (routePoints[i] < 0 && customPoints[i]) {
        label = t('customPointLabel');
        lat = customPoints[i].lat;
        lon = customPoints[i].lon;
      } else {
        const airport = airports[routePoints[i]];
        if (!airport) continue; // Ochrana: letiště není definováno
        label = airport.name;
        lat = airport.lat;
        lon = airport.lon;
      }
      points.push({ lat, lon, color, radius: 0.28, alt: 0.006, tooltip: label });
      labels.push({ lat, lon, label, kind: i === 0 ? 'route departure' : (i === routePoints.length - 1 ? 'route arrival' : 'route') });
      if (i === 0) rings.push({ lat, lon, rgb: '255, 80, 80' });
      else if (i === routePoints.length - 1) rings.push({ lat, lon, rgb: '74, 168, 255' });
    }
    globe.pointsData(points);
    globe.htmlElementsData(labels);
    globe.ringsData(rings);
  }

  // Vždy po změně trasy volat renderRouteMarkers
  // V renderRoutePointsList a handlePointsChanged přidej volání renderRouteMarkers na konec
});
// --- Pomocná funkce pro parsování CSV letišť ---
function parseAirportsCSV(csv) {
  const lines = csv.split(/\r?\n/).filter(l => l.trim().length > 0);
  const header = lines[0].split(',').map(h => h.trim());
  return lines.slice(1).map(line => {
    const cols = line.split(',').map(c => c.trim());
    const airport = {};
    for (let i = 0; i < header.length; i++) {
      airport[header[i]] = cols[i];
    }
    // Převod číselných hodnot
    if (airport.lat) airport.lat = parseFloat(airport.lat);
    if (airport.lon) airport.lon = parseFloat(airport.lon);
    if (airport.alt) airport.alt = parseFloat(airport.alt);
    return airport;
  });
}
/*
Doplnit do style.css:
.loader {
  display: inline-block;
  width: 1em;
  height: 1em;
  border: 2px solid #ffe066;
  border-top: 2px solid transparent;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
  margin-right: 0.5em;
}
@keyframes spin {
  100% { transform: rotate(360deg); }
}
*/

// --- Kontrola přihlášení a zobrazení login formuláře ---
async function checkAuthAndShowApp() {
  const resp = await fetch('/api/is_authenticated');
  const isAuth = await resp.json();
  if (isAuth === true) {
    document.getElementById('app').style.display = '';
    document.getElementById('loginPanel').style.display = 'none';
  } else {
    document.getElementById('app').style.display = 'none';
    document.getElementById('loginPanel').style.display = '';
  }
}

document.addEventListener('DOMContentLoaded', () => {
  // V kiosk módu přeskočit login
  const isKiosk = window.location.pathname === '/kiosk';
  if (isKiosk) {
    document.getElementById('app').style.display = '';
    return;
  }
  // Přidat login panel do DOMu
  const loginHtml = `
    <div id="loginPanel" style="display:none;">
      <h2>${t('loginTitle')}</h2>
      <form id="loginForm">
        <input type="password" id="loginPassword" placeholder="${t('loginPasswordPlaceholder')}" autocomplete="current-password">
        <button type="submit">${t('loginButton')}</button>
        <div id="loginError"></div>
      </form>
    </div>
  `;
  document.body.insertAdjacentHTML('afterbegin', loginHtml);
  checkAuthAndShowApp();

  document.getElementById('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const password = document.getElementById('loginPassword').value;
    const resp = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password })
    });
    const data = await resp.json();
    if (data.success) {
      document.getElementById('loginError').textContent = '';
      checkAuthAndShowApp();
      location.reload(); // pro jistotu reload, aby se načetly cookies
    } else {
      document.getElementById('loginError').textContent = data.error || t('loginErrorDefault');
    }
  });
});
