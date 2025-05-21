import './style.css'
import 'cesium/Build/Cesium/Widgets/widgets.css';
import { Viewer, Cartesian3, Entity, Color, Cartesian2, ScreenSpaceEventHandler, ScreenSpaceEventType, Cartographic, Math as CesiumMath, HeadingPitchRange } from 'cesium';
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
    return fetch('/airports.csv')
      .then(res => res.text())
      .then(text => {
        const lines = text.trim().split('\n');
        const header = lines[0].split(',');
        return lines.slice(1).map(line => {
          const cols = line.split(',');
          const airport = {};
          header.forEach((h, i) => airport[h.trim()] = i < cols.length ? cols[i].trim() : '');
          airport.lat = parseFloat(airport.lat);
          airport.lon = parseFloat(airport.lon);
          return airport;
        });
      });
  }

document.addEventListener('DOMContentLoaded', async () => {
  window.CESIUM_BASE_URL = '/Cesium/';
  document.querySelector('#app').innerHTML = `
    <div id="cesiumContainer"></div>
    <div id="sidePanel">
      <div class="dropdown-row">
        <label>Letiště 1:<select id="airport1"></select></label>
        <button id="pick1" class="flag-btn" title="Vybrat vlastní bod 1">🏳️</button>
      </div>
      <div class="dropdown-row">
        <label>Letiště 2:<select id="airport2"></select></label>
        <button id="pick2" class="flag-btn" title="Vybrat vlastní bod 2">🏳️</button>
      </div>
      <div style="margin: 1em 0;">
        <label for="flightLevel">Letová hladina: <span id="flightLevelValue">10000</span> m</label><br>
        <input type="range" id="flightLevel" min="1000" max="12000" step="500" value="10000">
      </div>
      <button id="resetView">Restartovat Pohled</button>
      <div id="doseResult" style="margin-top: 2em; font-weight: bold; color: #ffe066;"></div>
    </div>
  `;
  const viewer = new Viewer('cesiumContainer', {
    animation: false, // skryje panel s rychlostí
    timeline: false,  // skryje časovou osu
  });

  const airports = await fetchAirports();
  const select1 = document.getElementById('airport1');
  const select2 = document.getElementById('airport2');
  const airportGroups = groupAirportsByRegion(airports);
  function fillSelectWithGroups(select) {
    select.innerHTML = '';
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
  }
  fillSelectWithGroups(select1);
  fillSelectWithGroups(select2);

  let marker1 = null;
  let marker2 = null;

  function showMarker(idx, which) {
    const airport = airports[idx];
    if (!airport) return;
    const pos = Cartesian3.fromDegrees(airport.lon, airport.lat, 0);
    const marker = viewer.entities.add({
      position: pos,
      point: { pixelSize: 12, color: which === 1 ? Color.RED : Color.BLUE },
      label: { text: airport.name, font: '16px sans-serif', pixelOffset: new Cartesian2(0, -20) }
    });
    return marker;
  }

  function showDoseLoading() {
    doseResult.innerHTML = '<span class="loader"></span> Výpočet dávky...';
  }

  // Funkce pro povolení/zakázání vstupů během výpočtu
  function setInputsDisabled(disabled) {
    select1.disabled = disabled;
    select2.disabled = disabled;
    flightLevelInput.disabled = disabled;
    document.getElementById('pick1').disabled = disabled;
    document.getElementById('pick2').disabled = disabled;
  }

  async function onPointsChanged(start, end, flightLevel) {
    // Výpočet vzdálenosti v km (stejný vzorec jako v updatePolyline)
    function toRad(deg) { return deg * Math.PI / 180; }
    const R = 6371; // km
    const dLat = toRad(end.lat - start.lat);
    const dLon = toRad(end.lon - start.lon);
    const lat1 = toRad(start.lat);
    const lat2 = toRad(end.lat);
    const a = Math.sin(dLat/2) * Math.sin(dLat/2) + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon/2) * Math.sin(dLon/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    const distance = R * c;

    // Výpočet maximální délky stoupání/klesání podle úhlu 30°
    const maxClimbDist = flightLevel / Math.tan(Math.PI / 6); // tan(30°) ≈ 0.577
    let climbDist = Math.min(maxClimbDist, distance*1000/2); // distance v km, climbDist v m
    let cruiseDist = distance*1000 - 2*climbDist;

    // Délky fází v metrech (použijeme pouze jednou, žádné další deklarace níže)
    // Odstranění případných předchozích deklarací
    // Výpočet bodů podél trasy na nejkratší spojnici (ortodroma)
    function interpolateLatLon(lat1, lon1, lat2, lon2, f) {
      // Převod na radiány
      lat1 = toRad(lat1); lon1 = toRad(lon1);
      lat2 = toRad(lat2); lon2 = toRad(lon2);
      // Úhlová vzdálenost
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
    function toDeg(rad) { return rad * 180 / Math.PI; }
    // Oprava: pro výpočet bodů endClimb a startDescent použít správné frakce podél celé ortodromy
    const totalLen = climbDist + cruiseDist + climbDist;
    const climbFracOrtho = climbDist / totalLen;
    const descentFracOrtho = (climbDist + cruiseDist) / totalLen;
    const startClimb = { lat: start.lat, lon: start.lon };
    const endClimb = interpolateLatLon(start.lat, start.lon, end.lat, end.lon, climbFracOrtho);
    const startDescent = interpolateLatLon(start.lat, start.lon, end.lat, end.lon, descentFracOrtho);
    const endDescent = { lat: end.lat, lon: end.lon };
    // Průměrná rychlost letu (km/h)
    const speed = 900;
    // Časy v minutách
    const climbTime = (climbDist/1000) / speed * 60;
    const cruiseTime = (cruiseDist/1000) / speed * 60;
    const descentTime = (climbDist/1000) / speed * 60;
    // Sestavení flightProfile jako pole bodů s výškou ve stopách a časem v minutách
    // Výšky: stoupání 0→hladina, cruise = hladina, klesání hladina→0
    // flightLevel je v metrech, převod na stopy: 1 m = 3.28084 ft
    const fl_ft = flightLevel * 3.28084;
    const flightProfile = [
      { lat: startClimb.lat, lon: startClimb.lon, alt_ft: 0, time_min: 0 },
      { lat: endClimb.lat, lon: endClimb.lon, alt_ft: fl_ft, time_min: climbTime },
      { lat: startDescent.lat, lon: startDescent.lon, alt_ft: fl_ft, time_min: climbTime + cruiseTime },
      { lat: endDescent.lat, lon: endDescent.lon, alt_ft: 0, time_min: climbTime + cruiseTime + descentTime }
    ];
    showDoseLoading();
    setInputsDisabled(true);
    const dose = await estimateDoseDetailed(flightProfile);
    setInputsDisabled(false);
    doseResult.textContent = `Odhad dávky (detailní model): ${dose.toFixed(1)} μSv (let ${distance.toFixed(0)} km, hladina ${flightLevel} m)`;
    // Pro ladění:
    //console.log('Flight profile:', flightProfile, 'Letová hladina:', flightLevel);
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

  function updatePolyline(start, end) {
    if (polylineEntity) viewer.entities.remove(polylineEntity);

    // Výpočet vzdálenosti mezi body v metrech (přibližně, bez výšky)
    function toRad(deg) { return deg * Math.PI / 180; }
    const R = 6371000; // poloměr Země v metrech
    const dLat = toRad(end.lat - start.lat);
    const dLon = toRad(end.lon - start.lon);
    const lat1 = toRad(start.lat);
    const lat2 = toRad(end.lat);
    const a = Math.sin(dLat/2) * Math.sin(dLat/2) + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon/2) * Math.sin(dLon/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    const groundDistance = R * c;

    // Výpočet maximální délky stoupání/klesání podle úhlu 30°
    const maxClimbDist = flightLevel / Math.tan(Math.PI / 6); // tan(30°) ≈ 0.577
    let climbDist = Math.min(maxClimbDist, groundDistance/2);
    let cruiseDist = groundDistance - 2*climbDist;

    // Výpočet bodů podél trasy na nejkratší spojnici (ortodroma)
    function interpolateLatLon(lat1, lon1, lat2, lon2, f) {
      // Převod na radiány
      lat1 = toRad(lat1); lon1 = toRad(lon1);
      lat2 = toRad(lat2); lon2 = toRad(lon2);
      // Úhlová vzdálenost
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
    function toDeg(rad) { return rad * 180 / Math.PI; }
    // Oprava: použít sférickou interpolaci i pro vizuální polyline
    // Výpočet bodů pro polyline
    const climbFrac = climbDist / groundDistance;
    const startClimb = { lat: start.lat, lon: start.lon };
    const endClimb = interpolateLatLon(start.lat, start.lon, end.lat, end.lon, climbFrac);
    const startDescent = interpolateLatLon(start.lat, start.lon, end.lat, end.lon, 1 - climbFrac);
    const endDescent = { lat: end.lat, lon: end.lon };

    // Sestavení bodů pro polyline
    const positions = [
      Cartesian3.fromDegrees(startClimb.lon, startClimb.lat, 0),
      Cartesian3.fromDegrees(endClimb.lon, endClimb.lat, flightLevel),
      Cartesian3.fromDegrees(startDescent.lon, startDescent.lat, flightLevel),
      Cartesian3.fromDegrees(endDescent.lon, endDescent.lat, 0)
    ];

    polylineEntity = viewer.entities.add({
      polyline: {
        positions,
        width: 4,
        material: Color.YELLOW,
        clampToGround: false
      }
    });
  }

  function handlePointsChanged() {
    // Získat aktuální souřadnice bodů (letiště nebo vlastní)
    let start, end;
    if (marker1 && marker1.position && marker1.position.getValue) {
      const pos = marker1.position.getValue(viewer.clock.currentTime);
      const carto = Cartographic.fromCartesian(pos);
      start = { lat: CesiumMath.toDegrees(carto.latitude), lon: CesiumMath.toDegrees(carto.longitude) };
    }
    if (marker2 && marker2.position && marker2.position.getValue) {
      const pos = marker2.position.getValue(viewer.clock.currentTime);
      const carto = Cartographic.fromCartesian(pos);
      end = { lat: CesiumMath.toDegrees(carto.latitude), lon: CesiumMath.toDegrees(carto.longitude) };
    }
    if (start && end) {
      onPointsChanged(start, end, flightLevel);
      updatePolyline(start, end);
      // Plynulý přechod na trasu
      setTimeout(() => {
        flyToPolyline();
      }, 200);
    }
  }

  select1.addEventListener('change', () => {
    if (marker1) viewer.entities.remove(marker1);
    marker1 = showMarker(select1.value, 1);
    handlePointsChanged();
  });
  select2.addEventListener('change', () => {
    if (marker2) viewer.entities.remove(marker2);
    marker2 = showMarker(select2.value, 2);
    handlePointsChanged();
  });

  // Výchozí pozice pro zobrazení celé zeměkoule
  const globeLon = 14.26; // Praha, ale není podstatné, při velké výšce je vidět celá Země
  const globeLat = 50.100833;
  const globeHeight = 20000000; // větší výška pro celý glóbus

  function resetView() {
    // Pokud existuje polylineEntity (trasa), plynule na ni přeletět
    if (polylineEntity) {
      flyToPolyline();
    } else {
      // Jinak výchozí pohled na celou zeměkouli
      viewer.camera.flyTo({
        destination: Cartesian3.fromDegrees(globeLon, globeLat, globeHeight),
        orientation: {
          heading: 0.0,
          pitch: -1.5,
          roll: 0.0
        },
        duration: 2.5 // plynulý přechod
      });
    }
  }

  document.getElementById('resetView').addEventListener('click', resetView);

  // Po načtení rovnou nastav výchozí pohled
  resetView();

  // Zobrazit výchozí letiště
  select1.value = 0;
  select2.value = 1;
  marker1 = showMarker(0, 1);
  marker2 = showMarker(1, 2);
  viewer.zoomTo([marker1, marker2]);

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

  document.getElementById('pick1').addEventListener('click', () => {
    enablePickPoint(({lat, lon}) => {
      if (marker1) viewer.entities.remove(marker1);
      marker1 = viewer.entities.add({
        position: Cartesian3.fromDegrees(lon, lat, 0),
        point: { pixelSize: 12, color: Color.RED },
        label: { text: `Vlastní bod 1`, font: '16px sans-serif', pixelOffset: new Cartesian2(0, -20) }
      });
      select1.value = '';
      handlePointsChanged();
    });
  });
  document.getElementById('pick2').addEventListener('click', () => {
    enablePickPoint(({lat, lon}) => {
      if (marker2) viewer.entities.remove(marker2);
      marker2 = viewer.entities.add({
        position: Cartesian3.fromDegrees(lon, lat, 0),
        point: { pixelSize: 12, color: Color.BLUE },
        label: { text: `Vlastní bod 2`, font: '16px sans-serif', pixelOffset: new Cartesian2(0, -20) }
      });
      select2.value = '';
      handlePointsChanged();
    });
  });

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
});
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
