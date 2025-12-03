# Flight radiation calculator (Cosmic Odyssey)

Tato aplikace vizalizuje trajektorii letu Pomocí CesiumJS a vypočítá přibližnou dávku v průběhu letu pomocí CARI-7 modelu. 

Aplikace byla vytvořena pomocí github copilot agenta.

## CesiumJS
Pro více informací navštivte https://cesium.com/platform/cesiumjs/

## CARI-7
Pro více informací navštivte https://www.faa.gov/data_research/research/med_humanfacs/aeromedical/radiobiology/cari7

## Spuštění projektu
  - nastavte heslo a CesiumIon Key pomocí environment variables nebo v souboru `config.json`:
    - Environment variables (doporučeno pro production): `APP_PASSWORD` a `CESIUM_ION_KEY`
    - Nebo vytvořte `config.json` (viz vzorový soubor `config.json_sample`)
    - heslo je použito k zabezpečení vstupu na stránku 
    - CesiumIon Key je API klíč který získáte po registraci na Cesium Ion. 
  - sestavte docker kontejner:
```
   sudo docker build -t cosmic_oddysey_flights -f cosmicOddyseyFlights.Dockerfile .
```
  - spuste kontejner (s environment variables):
```
   sudo docker run -d -p 0.0.0.0:8000:8000 \
     -e APP_PASSWORD="vaše_heslo" \
     -e CESIUM_ION_KEY="váš_ion_key" \
     --restart=always --name cosmic_oddysey_flights cosmic_oddysey_flights
```
  - užívejte si v prohlížeči na stránce [http://localhost:8000](http://localhost:8000)
 
 
 ![Běžící flight radiation calculator ve webovém prohlížeči](doc/img/flight_radiation_calculator_web_interface.png)
 
Běžící kontejner pak lze vypnout pomocí 

    sudo docker stop cosmic_oddysey_flights  
  
Pro transfer docker image využijte export image:

```
   docker save --output cosmic_oddysey_flights.tar cosmic_oddysey_flights
```
  - pro načtení exportovaného souboru na jineém PC:
```
   docker load --input cosmic_oddysey_flights.tar
```

## Přidání letišť

Nabízená letiště je možné přidat v souboru: html/airports.csv
