// --- Jednoduchý i18n modul (vícejazyčnost) ---
// Přidání nového jazyka: doplňte klíč (např. "de") do objektu translations
// se stejnou sadou klíčů jako u "cs" / "en" a přidejte jej do LANGS níže.

export const LANGS = [
  { code: 'cs', label: 'CS' },
  { code: 'en', label: 'EN' },
];

export const translations = {
  cs: {
    flightLevelLabel: 'Letová hladina',
    flightDateLabel: 'Datum letu',
    resetView: 'Restartovat pohled',
    calculating: 'Výpočet dávky...',
    doseResultPrefix: 'Odhad dávky',
    flightTimePrefix: 'Odhadovaná doba letu',
    hoursShort: 'h',
    minutesShort: 'min',
    pickCustomPointTitle: 'Vybrat vlastní bod',
    customPointLabel: 'Vlastní bod',
    addWaypointTitle: 'Přidat přestupní bod',
    removeWaypointTitle: 'Odebrat tento bod',

    loginTitle: 'Přihlášení',
    loginPasswordPlaceholder: 'Zadejte heslo',
    loginButton: 'Přihlásit',
    loginErrorDefault: 'Chyba přihlášení',

    infoButtonTitle: 'O aplikaci',
    infoCloseTitle: 'Zavřít',

    infoAboutTitle: 'O aplikaci',
    infoAboutText:
      'Cosmic Odyssey - Flights je webová aplikace pro vizualizaci letových tras na 3D glóbusu (CesiumJS) ' +
      'a odhad radiační dávky, kterou posádka a cestující obdrží během letu ve vysoké nadmořské výšce. ' +
      'Dávka je počítána pomocí modelu CARI-7 vyvinutého americkým úřadem FAA, který zohledňuje kosmické ' +
      'záření v závislosti na zeměpisné poloze, letové hladině a datu letu (sluneční aktivitě).',

    infoWhatTitle: 'Co aplikace dělá',
    infoWhatText:
      'Zobrazuje interaktivní 3D mapu s trasou letu mezi zvolenými letišti.\n' +
      'Umožňuje přidat libovolný počet mezipřistání nebo vlastní bod kliknutím přímo na glóbus.\n' +
      'Počítá odhadovanou dávku kosmického záření (µSv) pro celou trasu podle letové hladiny a data letu.\n' +
      'Zobrazuje odhadovanou celkovou dobu letu.',

    infoHowTitle: 'Návod k obsluze',
    infoHowText:
      '1. Vyberte letiště odletu a příletu z rozbalovacích seznamů.\n' +
      '2. Tlačítkem "+" přidejte mezipřistání, tlačítkem "✕" jej odeberte.\n' +
      '3. Tlačítkem 🏳️ zvolíte vlastní bod trasy kliknutím přímo na glóbus.\n' +
      '4. Posuvníkem nastavte letovou hladinu (výšku letu v metrech).\n' +
      '5. Klikněte na pole s datem a vyberte datum letu.\n' +
      '6. Po chvíli se automaticky zobrazí odhad dávky a doba letu.\n' +
      '7. Tlačítkem "Restartovat pohled" vycentrujete kameru na aktuální trasu.',
  },
  en: {
    flightLevelLabel: 'Flight level',
    flightDateLabel: 'Flight date',
    resetView: 'Reset view',
    calculating: 'Calculating dose...',
    doseResultPrefix: 'Estimated dose',
    flightTimePrefix: 'Estimated flight time',
    hoursShort: 'h',
    minutesShort: 'min',
    pickCustomPointTitle: 'Pick a custom point',
    customPointLabel: 'Custom point',
    addWaypointTitle: 'Add a waypoint',
    removeWaypointTitle: 'Remove this point',

    loginTitle: 'Login',
    loginPasswordPlaceholder: 'Enter password',
    loginButton: 'Log in',
    loginErrorDefault: 'Login error',

    infoButtonTitle: 'About this application',
    infoCloseTitle: 'Close',

    infoAboutTitle: 'About this application',
    infoAboutText:
      'Cosmic Odyssey - Flights is a web application that visualizes flight routes on a 3D globe (CesiumJS) ' +
      'and estimates the radiation dose received by crew and passengers during a high-altitude flight. ' +
      'The dose is calculated using the CARI-7 model developed by the US FAA, which accounts for cosmic ' +
      'radiation depending on geographic location, flight level, and flight date (solar activity).',

    infoWhatTitle: 'What it does',
    infoWhatText:
      'Displays an interactive 3D map with the flight route between selected airports.\n' +
      'Lets you add any number of waypoints, or a custom point by clicking directly on the globe.\n' +
      'Calculates the estimated cosmic radiation dose (µSv) for the whole route based on flight level and date.\n' +
      'Shows the estimated total flight time.',

    infoHowTitle: 'How to use',
    infoHowText:
      '1. Choose the departure and arrival airport from the dropdown lists.\n' +
      '2. Use the "+" button to add a waypoint, and "✕" to remove it.\n' +
      '3. Use the 🏳️ button to pick a custom route point by clicking directly on the globe.\n' +
      '4. Use the slider to set the flight level (altitude in meters).\n' +
      '5. Click the date field to pick the flight date.\n' +
      '6. The estimated dose and flight time will appear automatically after a short delay.\n' +
      '7. Use the "Reset view" button to re-center the camera on the current route.',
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
  return (translations[currentLang] && translations[currentLang][key])
    || (translations.en && translations.en[key])
    || key;
}
