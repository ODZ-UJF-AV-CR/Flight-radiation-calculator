// --- Jednoduchý i18n modul (vícejazyčnost) ---
// Přidání nového jazyka: doplňte klíč (např. "de") do objektu translations
// se stejnou sadou klíčů jako u "cs" / "en" a přidejte jej do LANGS níže.

export const LANGS = [
  { code: 'cs', label: 'CS' },
  { code: 'en', label: 'EN' },
];

export const translations = {
  cs: {
    otherRegion: 'Jiné',
    chartButton: 'Průběh dávky',
    chartTitle: 'Dávkový příkon podél trajektorie (µSv/h)',
    chartAltitudeTitle: 'Výška letu (km)',
    chartTimeAxis: 'čas od odletu (h:min)',
    chartSinceDeparture: 'od odletu',
    chartAltitude: 'Výška',
    chartCumulative: 'Dávka od odletu',
    chartClose: 'Zavřít graf',
    chartAriaLabel: 'Graf dávkového příkonu a výšky letu v závislosti na čase',
    doseTotal: 'celkem',
    chartOnlyPycari: 'Průběh dávkového příkonu počítá jen model pycari. Přepněte model a stiskněte Spočítat.',
    airportClickHint: 'Kliknutím nastavíte jako cíl',
    randomAirportBtn: '🎲 Náhodné letiště',
    routeLabel: 'Trasa',
    flightLevelLabel: 'Letová hladina',
    flightDateLabel: 'Datum letu',
    modelLabel: 'Model',
    calculateBtn: 'Spočítat',
    calculating: 'Výpočet dávky...',
    pressCalculateHint: 'Stiskněte Spočítat',
    doseResultPrefix: 'Odhad efektivní dávky',
    flightTimePrefix: 'Odhadovaná doba letu',
    distancePrefix: 'Vzdálenost',
    hoursShort: 'h',
    minutesShort: 'min',
    pickCustomPointTitle: 'Vybrat vlastní bod',
    customPointLabel: 'Vlastní bod',
    shortPointLabel: 'Bod',
    addWaypointTitle: 'Přidat přestupní bod',
    removeWaypointTitle: 'Odebrat tento bod',

    calPrevYearAria: 'Předchozí rok',
    calPrevMonthAria: 'Předchozí měsíc',
    calNextMonthAria: 'Další měsíc',
    calNextYearAria: 'Další rok',
    weekdays: ['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne'],
    monthNames: [
      'Leden', 'Únor', 'Březen', 'Duben', 'Květen', 'Červen',
      'Červenec', 'Srpen', 'Září', 'Říjen', 'Listopad', 'Prosinec',
    ],

    historyDoseLabel: 'dávka',
    historyFromLabel: 'OD',
    historyToLabel: 'DO',
    historyDateLabel: 'rr/mm',
    historyFlLabel: 'FL',

    logoAlt: 'Logo',

    loginTitle: 'Přihlášení',
    loginPasswordPlaceholder: 'Zadejte heslo',
    loginButton: 'Přihlásit',
    loginErrorDefault: 'Chyba přihlášení',

    infoButtonTitle: 'O aplikaci',
    infoCloseTitle: 'Zavřít',
    buildCommitLabel: 'Commit',
    buildDateLabel: 'Sestaveno',

    infoAboutTitle: 'O aplikaci',
    infoAboutText:
      'Cosmic Odyssey - Flights je webová aplikace pro vizualizaci letových tras na 3D glóbusu ' +
      'a odhad radiační dávky, kterou posádka a cestující obdrží během letu ve vysoké nadmořské výšce. ' +
      'Dávka je počítána pomocí modelu CARI-7 vyvinutého americkým úřadem FAA, který zohledňuje kosmické ' +
      'záření v závislosti na zeměpisné poloze, letové hladině a datu letu (sluneční aktivitě).',

    infoWhatTitle: 'Co aplikace dělá',
    infoWhatText:
      'Zobrazuje interaktivní 3D glóbus s trasou letu mezi zvolenými letišti.\n' +
      'Umožňuje přidat libovolný počet mezipřistání nebo vlastní bod kliknutím přímo na glóbus.\n' +
      'Počítá odhadovanou dávku kosmického záření (µSv) i uletěnou vzdálenost pro celou trasu podle ' +
      'letové hladiny a data letu.\n' +
      'Zobrazuje odhadovanou celkovou dobu letu a ukládá historii posledních výpočtů pro rychlé porovnání.',

    infoAuthorsTitle: 'Autoři',
    infoAuthorsText:
      'Vít Hanousek, Roman Dvořák\n' +
      'Universal Scientific Technologies\n' +
      'Ústav jaderné fyziky AV ČR',
    infoHowTitle: 'Návod k obsluze',
    infoHowText:
      '1. Vyberte letiště odletu a příletu z rozbalovacích seznamů, nebo klikněte na "Náhodné letiště".\n' +
      '2. Tlačítkem "+" přidejte mezipřistání, tlačítkem "✕" jej odeberte.\n' +
      '3. Tlačítkem 🏳️ zvolíte vlastní bod trasy kliknutím přímo na glóbus.\n' +
      '4. Posuvníkem nastavte letovou hladinu (výšku letu v metrech).\n' +
      '5. V kalendáři vyberte datum letu.\n' +
      '6. Klikněte na "Spočítat" - zobrazí se odhad dávky, doba letu i vzdálenost.\n' +
      '7. V panelu historie dole si můžete kliknutím znovu zobrazit libovolný z předchozích výpočtů.',
  },
  en: {
    otherRegion: 'Other',
    chartButton: 'Dose profile',
    chartTitle: 'Dose rate along the trajectory (µSv/h)',
    chartAltitudeTitle: 'Flight altitude (km)',
    chartTimeAxis: 'time since departure (h:min)',
    chartSinceDeparture: 'since departure',
    chartAltitude: 'Altitude',
    chartCumulative: 'Dose since departure',
    chartClose: 'Close chart',
    chartAriaLabel: 'Chart of dose rate and flight altitude over time',
    doseTotal: 'total',
    chartOnlyPycari: 'Only the pycari model calculates the dose rate profile. Switch the model and press Calculate.',
    airportClickHint: 'Click to set as destination',
    randomAirportBtn: '🎲 Random airport',
    routeLabel: 'Route',
    flightLevelLabel: 'Flight level',
    flightDateLabel: 'Flight date',
    modelLabel: 'Model',
    calculateBtn: 'Calculate',
    calculating: 'Calculating dose...',
    pressCalculateHint: 'Press Calculate',
    doseResultPrefix: 'Estimated effective dose',
    flightTimePrefix: 'Estimated flight time',
    distancePrefix: 'Distance',
    hoursShort: 'h',
    minutesShort: 'min',
    pickCustomPointTitle: 'Pick a custom point',
    customPointLabel: 'Custom point',
    shortPointLabel: 'Point',
    addWaypointTitle: 'Add a waypoint',
    removeWaypointTitle: 'Remove this point',

    calPrevYearAria: 'Previous year',
    calPrevMonthAria: 'Previous month',
    calNextMonthAria: 'Next month',
    calNextYearAria: 'Next year',
    weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    monthNames: [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December',
    ],

    historyDoseLabel: 'dose',
    historyFromLabel: 'FROM',
    historyToLabel: 'TO',
    historyDateLabel: 'yy/mm',
    historyFlLabel: 'FL',

    logoAlt: 'Logo',

    loginTitle: 'Login',
    loginPasswordPlaceholder: 'Enter password',
    loginButton: 'Log in',
    loginErrorDefault: 'Login error',

    infoButtonTitle: 'About this application',
    infoCloseTitle: 'Close',
    buildCommitLabel: 'Commit',
    buildDateLabel: 'Built',

    infoAboutTitle: 'About this application',
    infoAboutText:
      'Cosmic Odyssey - Flights is a web application that visualizes flight routes on a 3D globe ' +
      'and estimates the radiation dose received by crew and passengers during a high-altitude flight. ' +
      'The dose is calculated using the CARI-7 model developed by the US FAA, which accounts for cosmic ' +
      'radiation depending on geographic location, flight level, and flight date (solar activity).',

    infoWhatTitle: 'What it does',
    infoWhatText:
      'Displays an interactive 3D globe with the flight route between selected airports.\n' +
      'Lets you add any number of waypoints, or a custom point by clicking directly on the globe.\n' +
      'Calculates the estimated cosmic radiation dose (µSv) and the flown distance for the whole route ' +
      'based on flight level and date.\n' +
      'Shows the estimated total flight time and keeps a history of recent calculations for quick comparison.',

    infoAuthorsTitle: 'Authors',
    infoAuthorsText:
      'Vít Hanousek, Roman Dvořák\n' +
      'Universal Scientific Technologies\n' +
      'Nuclear Physics Institute of the CAS',
    infoHowTitle: 'How to use',
    infoHowText:
      '1. Choose the departure and arrival airport from the dropdown lists, or click "Random airport".\n' +
      '2. Use the "+" button to add a waypoint, and "✕" to remove it.\n' +
      '3. Use the 🏳️ button to pick a custom route point by clicking directly on the globe.\n' +
      '4. Use the slider to set the flight level (altitude in meters).\n' +
      '5. Pick the flight date in the calendar.\n' +
      '6. Click "Calculate" to see the estimated dose, flight time, and distance.\n' +
      '7. Click any bar in the history panel below to reload a previous calculation.',
  },
};

const STORAGE_KEY = 'appLang';

function detectDefaultLang() {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored && translations[stored]) return stored;
  const nav = (navigator.language || 'en').slice(0, 2).toLowerCase();
  return translations[nav] ? nav : 'en';
}

let currentLang = detectDefaultLang();

export function getLang() {
  return currentLang;
}

export function setLang(lang) {
  if (!translations[lang] || lang === currentLang) return;
  currentLang = lang;
  localStorage.setItem(STORAGE_KEY, lang);
}

export function t(key) {
  const value = (translations[currentLang] && translations[currentLang][key]);
  if (value !== undefined) return value;
  return (translations.en && translations.en[key]) !== undefined ? translations.en[key] : key;
}
