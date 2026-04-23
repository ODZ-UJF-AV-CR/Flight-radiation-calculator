import { estimateDoseDetailed } from './doseModel.js';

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
  window.CESIUM_BASE_URL = '/static/Cesium/';
  document.querySelector('#app').innerHTML = `
    <div id="cesiumContainer"></div>
    <div id="sidePanel">
      <h2 class="panel-title">Cosmic Odyssey</h2>
      <div class="panel-section">
        <label>Trasa</label>
        <div id="routePointsList" style="margin-top:0.6em;"></div>
      </div>
      <div class="panel-section">
        <label for="flightLevel">Letová hladina: <span id="flightLevelValue">10000</span> m</label>
        <input type="range" id="flightLevel" min="1000" max="16000" step="500" value="10000">
      </div>
      <div class="panel-section">
        <label>Datum letu</label>
        <input type="hidden" id="flightDate" value="2025-01-01">
        <div id="flightDateWidget" class="flight-date-widget">
          <div class="cal-header">
            <button type="button" class="cal-nav" id="calPrevYear" aria-label="Předchozí rok">«</button>
            <button type="button" class="cal-nav" id="calPrev" aria-label="Předchozí měsíc">‹</button>
            <div class="cal-title" id="calTitle"></div>
            <button type="button" class="cal-nav" id="calNext" aria-label="Další měsíc">›</button>
            <button type="button" class="cal-nav" id="calNextYear" aria-label="Další rok">»</button>
          </div>
          <div class="cal-weekdays">
            <span>Po</span><span>Út</span><span>St</span><span>Čt</span><span>Pá</span><span>So</span><span>Ne</span>
          </div>
          <div class="cal-days" id="calDays"></div>
        </div>
      </div>
      <div id="doseResult"></div>
      <button id="resetView">Restartovat pohled</button>
      <pre id="flightProfileDebug" style="display:none;"></pre>
      <div class="panel-logo">
        <img src="/static/logo.png" alt="Logo" />
      </div>
    </div>
  `;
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
    doseResult.innerHTML = '<span class="loader"></span> Výpočet dávky...';
  }

  // Funkce pro povolení/zakázání vstupů během výpočtu
  function setInputsDisabled(disabled) {
    flightLevelInput.disabled = disabled;
    flightDateInput.disabled = disabled; // Zablokovat volbu data letu během výpočtu
    // Vizuálně zablokovat i vlastní kalendář
    if (flightDateWidget) flightDateWidget.classList.toggle('disabled', disabled);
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
      flagBtn.title = 'Vybrat vlastní bod';
      flagBtn.innerText = '🏳️';
      flagBtn.onclick = () => {
        enablePickPoint(({lat, lon}) => {
          if (window['marker'+i]) viewer.entities.remove(window['marker'+i]);
          window['marker'+i] = viewer.entities.add({
            position: Cartesian3.fromDegrees(lon, lat, 0),
            point: { pixelSize: 12, color: Color.YELLOW },
            label: { text: `Vlastní bod`, font: '16px sans-serif', pixelOffset: new Cartesian2(0, -20) }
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
        removeBtn.title = 'Odebrat tento bod';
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
        addBtn.title = 'Přidat přestupní bod';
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
  let timeStr = hours > 0 ? `${hours} h ${minutes} min` : `${minutes} min`;
  doseResult.innerHTML  = `Odhad dávky: ${dose.toFixed(1)} &#181;Sv <br> Odhadovaná doba letu: ${timeStr}`;
  // 3. Vykreslení trasy
  resetInactivityTimeout(); // Timeout se resetuje až po dokončení výpočtu
}

  // --- updatePolyline používá pouze currentFlightProfile ---
  let arrowEntities = [];
  const arrowCanvas = createArrowCanvas(64, 'rgba(240, 192, 64, 0.85)');

  function removeArrows() {
    for (const e of arrowEntities) viewer.entities.remove(e);
    arrowEntities = [];
  }

  // Interpolace bodu na segmentu polyline podle uražené vzdálenosti
  function interpolateAlongPositions(positions, fraction) {
    // Spočítat celkovou délku
    let lengths = [];
    let totalLen = 0;
    for (let i = 1; i < positions.length; i++) {
      const d = Cartesian3.distance(positions[i - 1], positions[i]);
      lengths.push(d);
      totalLen += d;
    }
    let targetDist = fraction * totalLen;
    let accumulated = 0;
    for (let i = 0; i < lengths.length; i++) {
      if (accumulated + lengths[i] >= targetDist) {
        const segFrac = (targetDist - accumulated) / lengths[i];
        return Cartesian3.lerp(positions[i], positions[i + 1], segFrac, new Cartesian3());
      }
      accumulated += lengths[i];
    }
    return positions[positions.length - 1];
  }

  function addDirectionArrows(positions) {
    removeArrows();
    if (positions.length < 2) return;
    // Celková délka trasy
    let totalLen = 0;
    for (let i = 1; i < positions.length; i++) {
      totalLen += Cartesian3.distance(positions[i - 1], positions[i]);
    }
    // Šipky přibližně každých 300 km, minimálně 2
    const arrowSpacing = 300000; // metrů
    let numArrows = Math.max(2, Math.floor(totalLen / arrowSpacing));
    if (numArrows > 30) numArrows = 30; // limit
    for (let a = 1; a <= numArrows; a++) {
      const frac = a / (numArrows + 1);
      const pos = interpolateAlongPositions(positions, frac);
      // Směr: malý posun dopředu pro heading
      const fracNext = Math.min(frac + 0.005, 1.0);
      const posNext = interpolateAlongPositions(positions, fracNext);
      // Heading z cartesian
      const carto = Cartographic.fromCartesian(pos);
      const cartoNext = Cartographic.fromCartesian(posNext);
      const dLon = cartoNext.longitude - carto.longitude;
      const lat1 = carto.latitude;
      const lat2 = cartoNext.latitude;
      const y = Math.sin(dLon) * Math.cos(lat2);
      const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
      const heading = Math.atan2(y, x); // radiány, 0 = sever
      const entity = viewer.entities.add({
        position: pos,
        billboard: {
          image: arrowCanvas,
          width: 22,
          height: 22,
          rotation: -heading, // Cesium billboard rotation je proti směru hodinových ručiček
          alignedAxis: Cartesian3.ZERO,
          verticalOrigin: VerticalOrigin.CENTER,
          horizontalOrigin: HorizontalOrigin.CENTER,
          scaleByDistance: new NearFarScalar(5e5, 1.2, 8e6, 0.5),
          disableDepthTestDistance: Number.POSITIVE_INFINITY
        }
      });
      arrowEntities.push(entity);
    }
  }

  function updatePolyline() {
    if (polylineEntity) viewer.entities.remove(polylineEntity);
    removeArrows();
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
        material: Color.YELLOW.withAlpha(0.7),
        clampToGround: false
      }
    });
    addDirectionArrows(positions);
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

  // --- Vlastní kalendář v panelu (místo nativního date inputu) ---
  const flightDateInput = document.getElementById('flightDate');
  const flightDateWidget = document.getElementById('flightDateWidget');
  const calTitle = document.getElementById('calTitle');
  const calDays = document.getElementById('calDays');
  const calPrev = document.getElementById('calPrev');
  const calNext = document.getElementById('calNext');
  const calPrevYear = document.getElementById('calPrevYear');
  const calNextYear = document.getElementById('calNextYear');

  const CAL_MIN = new Date(2000, 0, 1);
  const CAL_MAX = new Date(2025, 1, 1);
  const CAL_MONTH_NAMES = [
    'Leden', 'Únor', 'Březen', 'Duben', 'Květen', 'Červen',
    'Červenec', 'Srpen', 'Září', 'Říjen', 'Listopad', 'Prosinec'
  ];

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
        label = 'Vlastní bod';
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
const PolylineArrowMaterialProperty = window.Cesium.PolylineArrowMaterialProperty;
const NearFarScalar = window.Cesium.NearFarScalar;
const VerticalOrigin = window.Cesium.VerticalOrigin;
const HorizontalOrigin = window.Cesium.HorizontalOrigin;

// --- Generování šipkového obrázku pro billboard ---
function createArrowCanvas(size, color) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.38;
  // Šipka směřující nahoru (heading 0 = sever)
  ctx.translate(cx, cy);
  ctx.beginPath();
  ctx.moveTo(0, -r);           // špička
  ctx.lineTo(r * 0.55, r * 0.5);
  ctx.lineTo(0, r * 0.15);
  ctx.lineTo(-r * 0.55, r * 0.5);
  ctx.closePath();
  ctx.fillStyle = color || 'rgba(240, 192, 64, 0.85)';
  ctx.fill();
  return canvas;
}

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
      <h2>Přihlášení</h2>
      <form id="loginForm">
        <input type="password" id="loginPassword" placeholder="Zadejte heslo" autocomplete="current-password">
        <button type="submit">Přihlásit</button>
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
      document.getElementById('loginError').textContent = data.error || 'Chyba přihlášení';
    }
  });
});
