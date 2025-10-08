# Cosmic Oddysey: Flights

Tato aplikace vizalizuje trajektorii mezi lety a yypočítá přibližnou dávku v průběhu letu pomocí CARI-7 modelu

## Spuštění projektu
  - nastavte heslo a CesiumIon Key v souboru config.json (viz vzorový soubor
  - sestavte docker kontejner: docker build -t cosmic_oddysey_flights -f cosmicOddyseyFlights.Dockerfile .
  - spuste kontejner docker run -dp 8000 -n cosmic_oddysey_flights cosmic_oddysey_flights
  - užívejte si v prohlížeči na stránce http://localhost:8000
  - pro transfer docker image využijte docker save --output cosmic_oddysey_flights.tar cosmic_oddysey_flights
  - pro načtení docker load cosmic_oddysey_flights.tar

## CesiumJS
Pro více informací navštivte https://cesium.com/platform/cesiumjs/
