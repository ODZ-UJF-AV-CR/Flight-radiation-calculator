import { estimateDoseDetailed } from './doseModel.js';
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
      </div>
    </div>
  `;
}

// --- Skupiny letišť podle regionu dynamicky z CSV ---
function groupAirportsByRegion(airports) {
    const groups = {};
    for (const airport of airports) {
      const region = airport.region || 'Jiné';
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
  window.CESIUM_BASE_URL = '/static/Cesium/';
  document.querySelector('#app').innerHTML = `
    <div id="cesiumContainer"></div>
    <div id="sidePanel">
      <div class="side-panel-header">
        <h2 style="margin:0; color:#ffe066; font-size:1.5em; font-weight:bold; letter-spacing:1px;">Cosmic Odyssey - Flights</h2>
        <div class="side-panel-header-controls">
          ${renderLangSwitcher()}
          <button type="button" id="infoButton" class="info-button" title="${t('infoButtonTitle')}">ℹ️</button>
        </div>
      </div>
      <div id="routePointsList"></div>
      <div style="margin: 1em 0;">
        <label for="flightLevel">${t('flightLevelLabel')}: <span id="flightLevelValue">10000</span> m</label><br>
        <input type="range" id="flightLevel" min="1000" max="16000" step="500" value="10000">
      </div>
      <div id="flightDateRow" style="margin: 1em 0; display: flex; align-items: center; gap: 0.7em; cursor: pointer;">
        <label for="flightDate" style="margin:0; cursor: pointer;">${t('flightDateLabel')}:</label>
        <input type="date" id="flightDate" min="2000-01-01" max="2025-02-01" value="2025-01-01" style="cursor: pointer;">
      </div>
      <button id="resetView">${t('resetView')}</button>
      <div id="doseResult" style="margin-top: 2em; font-weight: bold, color: #ffe066;"></div>
      <pre id="flightProfileDebug" style="margin-top:1em; max-height:200px; overflow:auto; background:#222; color:#ffe066; font-size:0.9em; padding:0.5em; border-radius:4px;"></pre>
    </div>
    ${renderInfoBox()}
  `;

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
  document.getElementById('infoBoxClose').addEventListener('click', closeInfoBox);
  infoBoxOverlay.addEventListener('click', (e) => {
    if (e.target === infoBoxOverlay) closeInfoBox();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !infoBoxOverlay.hidden) closeInfoBox();
  });
  const resp = await fetch('/ion_token');
  if (!resp.ok) throw new Error('Nelze získat Cesium ion token');
  const data = await resp.json();
  const apiKey = data.ion_token;

  Cesium.Ion.defaultAccessToken = apiKey;

  const viewer = new Viewer('cesiumContainer', {
    animation: false,
    timeline: false,
    baseLayerPicker: false,
    fullscreenButton: false,
    geocoder: false,
    homeButton: false,
    infoBox: false,
    sceneModePicker: false,
    selectionIndicator: false,
    navigationHelpButton: true,
    navigationInstructionsInitiallyVisible: true,
    vrButton: false,
    projectionPicker: false
  });

  const airports = await fetchAirports();
  const airportGroups = groupAirportsByRegion(airports);

  function showDoseLoading() {
    doseResult.innerHTML = `<span class="loader"></span> ${t('calculating')}`;
  }

  // Funkce pro povolení/zakázání vstupů během výpočtu
  function setInputsDisabled(disabled) {
    flightLevelInput.disabled = disabled;
    flightDateInput.disabled = disabled; // Zablokovat volbu data letu během výpočtu
    // Zakázat všechny dropdowny a tlačítka v seznamu bodů
    document.querySelectorAll('.route-airport-select').forEach(el => el.disabled = disabled);
    document.querySelectorAll('.add-btn, .remove-btn, .flag-btn').forEach(el => el.disabled = disabled);
    // Tlačítko restartovat pohled zůstává vždy povolené
    document.getElementById('resetView').disabled = false;
  }

  // --- Nový stav: seznam bodů trasy (minimálně 2) ---
  let routePoints = [0, 1]; // výchozí: první dvě letiště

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
        // Pokud byl na této pozici vlastní bod (marker), odstraň ho z mapy
        if (routePoints[i] < 0 && window['marker'+i]) {
          viewer.entities.remove(window['marker'+i]);
          delete window['marker'+i];
        }
        routePoints[i] = parseInt(e.target.value, 10);
        handlePointsChanged();
        renderRoutePointsList();
      };
      // --- Přidáno: prodloužení timeoutu při otevření dropdownu ---
      select.addEventListener('focus', () => {
        scheduleCalculation(30000)
      });
      
      pointBox.appendChild(select);

      // Vlaječka (vlastní bod) za každým dropdownem
      const flagBtn = document.createElement('button');
      flagBtn.className = 'flag-btn';
      flagBtn.title = t('pickCustomPointTitle');
      flagBtn.innerText = '🏳️';
      flagBtn.onclick = () => {
        enablePickPoint(({lat, lon}) => {
          if (window['marker'+i]) viewer.entities.remove(window['marker'+i]);
          window['marker'+i] = viewer.entities.add({
            position: Cartesian3.fromDegrees(lon, lat, 0),
            point: { pixelSize: 12, color: Color.YELLOW },
            label: { text: t('customPointLabel'), font: '16px sans-serif', pixelOffset: new Cartesian2(0, -20) }
          });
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
          handlePointsChanged();
          renderRoutePointsList();
        };
        row.appendChild(addBtn);
      }
    }
    listDiv.appendChild(row);
    renderRouteMarkers();
  }

  // --- Panel: seznam bodů trasy ---
  const sidePanel = document.getElementById('sidePanel');
  // Zvětšení pravého panelu na 480px
  sidePanel.style.width = '480px';
  const routeListDiv = document.createElement('div');
  routeListDiv.id = 'routePointsList';
  routeListDiv.style.margin = '1em 0';
  sidePanel.insertBefore(routeListDiv, sidePanel.children[sidePanel.children.length - 3]);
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
    } else if (window['marker'+i]) {
      const pos = window['marker'+i].position.getValue(viewer.clock.currentTime);
      if (pos) {
        const carto = Cartographic.fromCartesian(pos);
        return {
          lat: CesiumMath.toDegrees(carto.latitude),
          lon: CesiumMath.toDegrees(carto.longitude)
        };
      }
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

function pickRandomAirports() {
  if (!airports || airports.length < 2) return [0, 1];
  let idx1 = 0; // První letiště vždy první v seznamu
  let idx2;
  do {
    idx2 = Math.floor(Math.random() * airports.length);
  } while (idx2 === idx1);
  return [idx1, idx2];
}

function resetRouteToRandomAirports() {
  // Odstranit všechny vlastní body z mapy
  for (let i = 0; i < routePoints.length; i++) {
    if (routePoints[i] < 0 && window['marker'+i]) {
      viewer.entities.remove(window['marker'+i]);
      delete window['marker'+i];
    }
  }
  routePoints = pickRandomAirports();
  renderRoutePointsList();
  handlePointsChanged();
  resetView(); // Po restartu aktualizovat pohled na trasu
}

function resetInactivityTimeout() {
  if (lastCalculationTimeout) clearTimeout(lastCalculationTimeout);
  lastCalculationTimeout = setTimeout(() => {
    resetRouteToRandomAirports();
  }, 2*60* 1000); // 5 minut
}

// --- Hlavní handler změny bodů ---
async function onPointsChanged() {
  // 1. Vygeneruj a ulož flightProfile
  currentFlightProfile = generateFlightProfile();
  showFlightProfileDebug(currentFlightProfile);
  if (!currentFlightProfile || currentFlightProfile.length < 2) return;
  // 2. Výpočet dávky
  showDoseLoading();
  setInputsDisabled(true);
  renderRouteMarkers();
  updatePolyline();
  let curDate = new Date(document.getElementById('flightDate').value);
  const dose = await estimateDoseDetailed(currentFlightProfile, curDate);
  setInputsDisabled(false);
  // Výstup: Odhad dávky: XXuSv\nOdhadovaná doba letu: YY min
  let totalTime = 0;
  if (currentFlightProfile && currentFlightProfile.length > 0) {
    totalTime = currentFlightProfile[currentFlightProfile.length - 1].time_min;
  }
  // Převod na hodiny a minuty
  let hours = Math.floor(totalTime / 60);
  let minutes = Math.round(totalTime % 60);
  let timeStr = hours > 0 ? `${hours} ${t('hoursShort')} ${minutes} ${t('minutesShort')}` : `${minutes} ${t('minutesShort')}`;
  doseResult.innerHTML  = `${t('doseResultPrefix')}: ${dose.toFixed(1)} &#181;Sv <br> ${t('flightTimePrefix')}: ${timeStr}`;
  // 3. Vykreslení trasy
  resetInactivityTimeout(); // Timeout se resetuje až po dokončení výpočtu
}

  // --- updatePolyline používá pouze currentFlightProfile ---
  function updatePolyline() {
    if (polylineEntity) viewer.entities.remove(polylineEntity);
    if (!currentFlightProfile || currentFlightProfile.length < 2) return;
    let positions = [];
    for (let i = 0; i < currentFlightProfile.length; i++) {
      const p = currentFlightProfile[i];
      if (typeof p.lat === 'number' && typeof p.lon === 'number' && !isNaN(p.lat) && !isNaN(p.lon)) {
        positions.push(Cartesian3.fromDegrees(p.lon, p.lat, p.alt_ft / 3.28084));
      }
    }
    if (positions.length < 2) return;
    polylineEntity = viewer.entities.add({
      polyline: {
        positions,
        width: 4,
        material: Color.YELLOW,
        clampToGround: false
      }
    });
  }

  let polylineEntity = null;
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
    handlePointsChanged(); // Výpočet až po puštění slideru
  });

  // --- Otevření výběru datumu při kliknutí kamkoliv na řádek ---
  const flightDateRow = document.getElementById('flightDateRow');
  const flightDateInput = document.getElementById('flightDate');
  if (flightDateRow && flightDateInput) {
    flightDateRow.addEventListener('click', (e) => {
      // Zabránit dvojímu otevření při kliknutí přímo na input
      if (e.target !== flightDateInput) {
        flightDateInput.focus();
        flightDateInput.click();
        // Pokus o otevření panelu kalendáře i na dotykových zařízeních
        if (typeof flightDateInput.showPicker === 'function') {
          flightDateInput.showPicker();
        }
      }
    });
    // Zachovat i původní chování pro změnu datumu
    flightDateInput.addEventListener('input', () => {
      handlePointsChanged();
    });
    // --- Nově: vždy otevřít picker při kliknutí na input ---
    flightDateInput.addEventListener('click', (e) => {
      if (typeof flightDateInput.showPicker === 'function') {
        flightDateInput.showPicker();
      }
    });
    // --- Nově: otevřít picker i při focusu (pro dotyková zařízení) ---
    flightDateInput.addEventListener('focus', (e) => {
      if (typeof flightDateInput.showPicker === 'function') {
        flightDateInput.showPicker();
      }
    });
  }

  // --- Debounce pro změny v UI (dropdown, slider, vlastní bod) ---
  let debounceTimeout = null;
  let isCalculating = false;

  function scheduleCalculation(timeoutMs = 2000) {
    if (debounceTimeout) clearTimeout(debounceTimeout);
    // Ihned po změně trasy zobrazit animaci jako při výpočtu dávky
    doseResult.innerHTML = '<span class="loader"></span>';
    currentFlightProfile = generateFlightProfile();
    showFlightProfileDebug(currentFlightProfile);
    renderRouteMarkers();
    updatePolyline();
    resetView(); // Přidáno: po začátku výpočtu restartovat pohled
    debounceTimeout = setTimeout(() => {
      setInputsDisabled(true); // Zakázat ovládání těsně před výpočtem
      isCalculating = true;
      onPointsChanged().finally(() => {
        setInputsDisabled(false);
        isCalculating = false;
      });
    }, timeoutMs);
  }

  // --- Úprava handlerů pro všechny UI vstupy ---
  function handlePointsChanged() {
    scheduleCalculation(2000);
  }

  // Dropdowny a slider už volají handlePointsChanged, není třeba měnit jejich onChange/onInput
  // Funkce enablePickPoint musí také volat handlePointsChanged až po výběru bodu
  // (již je zajištěno ve flagBtn.onclick)

  // Výchozí pozice pro zobrazení celé zeměkoule
  const globeLon = 14.26; // Praha, ale není podstatné, při velké výšce je vidět celá Země
  const globeLat = 50.100833;
  const globeHeight = 20000000; // větší výška pro celý glóbus

  function resetView() {
    // Pokud existuje polylineEntity (trasa), plynule na ni přeletět
    if (polylineEntity) {
      flyToPolyline();
      return;
    }
    // Dynamicky posunout střed kamery podle šířky pravého panelu
    const panel = document.getElementById('sidePanel');
    const panelWidth = panel ? panel.offsetWidth : 0;
    const winWidth = window.innerWidth;
    // Poměr panelu vůči oknu (0..1)
    const panelFrac = Math.min(panelWidth / winWidth, 0.5); // max 50% ochrana
    // Výchozí střed (Praha)
    let centerLon = 14.26;
    let centerLat = 50.100833;
    const globeHeight = 20000000;
    // Při velké výšce je 360° ~ šířka okna, takže posun v deg = 180° * panelFrac
    // (při 50% panelu posuneme o 90°)
    centerLon -= 180 * panelFrac;
    viewer.camera.flyTo({
      destination: Cartesian3.fromDegrees(centerLon, centerLat, globeHeight),
      orientation: {
        heading: 0.0,
        pitch: -1.5,
        roll: 0.0
      },
      duration: 2.5
    });
  }

  document.getElementById('resetView').addEventListener('click', resetView);

  // Po načtení rovnou nastav výchozí pohled
  resetView();

  // Funkce pro výběr vlastního bodu kliknutím na globus
  function enablePickPoint(callback) {
    const handler = new ScreenSpaceEventHandler(viewer.scene.canvas);
    handler.setInputAction(function(click) {
      const cartesian = viewer.scene.pickPosition(click.position);
      if (cartesian) {
        const carto = Cartographic.fromCartesian(cartesian);
        const lon = CesiumMath.toDegrees(carto.longitude);
        const lat = CesiumMath.toDegrees(carto.latitude);
        callback({lat, lon});
      }
      handler.destroy();
    }, ScreenSpaceEventType.LEFT_CLICK);
  }

  // Funkce pro plynulý přelet na trasu
  function flyToPolyline() {
    if (polylineEntity) {
      viewer.flyTo(polylineEntity, {
        offset: new HeadingPitchRange(0, -1.2, 0),
        duration: 2.5 // plynulý přechod (v sekundách)
      });
    }
  }

  // Počáteční vykreslení spojnice
  handlePointsChanged();

  function renderRouteMarkers() {
    // Odstranit všechny předchozí markery
    if (window.routeMarkers && Array.isArray(window.routeMarkers)) {
      for (const m of window.routeMarkers) {
        if (m) viewer.entities.remove(m);
      }
    }
    window.routeMarkers = [];
    // Vykreslit nové markery podle routePoints
    for (let i = 0; i < routePoints.length; i++) {
      let label = '';
      let color = Color.RED;
      if (i === routePoints.length - 1) color = Color.BLUE;
      else if (i > 0) color = Color.ORANGE;
      let pos;
      if (routePoints[i] < 0 && window['marker'+i]) {
        label = t('customPointLabel');
        pos = window['marker'+i].position.getValue(viewer.clock.currentTime);
        if (!pos) continue; // Ochrana: vlastní bod nemá pozici
      } else {
        const airport = airports[routePoints[i]];
        if (!airport) continue; // Ochrana: letiště není definováno
        label = airport.name;
        pos = Cartesian3.fromDegrees(airport.lon, airport.lat, 0);
      }
      const marker = viewer.entities.add({
        position: pos,
        point: { pixelSize: 12, color },
        label: { text: label, font: '16px sans-serif', pixelOffset: new Cartesian2(0, -20) }
      });
      window.routeMarkers.push(marker);
    }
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

// --- Cesium symboly z globalního objektu (při načítání z CDN) ---
const Viewer = window.Cesium.Viewer;
const Cartesian3 = window.Cesium.Cartesian3;
const Color = window.Cesium.Color;
const Cartographic = window.Cesium.Cartographic;
const CesiumMath = window.Cesium.Math;
const ScreenSpaceEventHandler = window.Cesium.ScreenSpaceEventHandler;
const ScreenSpaceEventType = window.Cesium.ScreenSpaceEventType;
const HeadingPitchRange = window.Cesium.HeadingPitchRange;
const Cartesian2 = window.Cesium.Cartesian2;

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
  // Přidat login panel do DOMu
  const loginHtml = `
    <div id="loginPanel" style="display:none; max-width:400px; margin:2em auto; padding:2em; background:#222; border-radius:8px; box-shadow:0 2px 8px #0008;">
      <h2 style="color:#ffe066;">${t('loginTitle')}</h2>
      <form id="loginForm">
        <input type="password" id="loginPassword" placeholder="${t('loginPasswordPlaceholder')}" style="width:100%;padding:0.5em;margin-bottom:1em;" autocomplete="current-password">
        <button type="submit" style="width:100%;padding:0.7em;">${t('loginButton')}</button>
        <div id="loginError" style="color:#ff6666;margin-top:1em;"></div>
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
