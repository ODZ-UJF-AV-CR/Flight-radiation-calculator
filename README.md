# Flight radiation calculator (Cosmic Odyssey)

Tato aplikace vizalizuje trajektorii letu Pomocí CesiumJS a vypočítá přibližnou dávku v průběhu letu pomocí CARI-7 modelu. 

Aplikace byla vytvořena pomocí github copilot agenta.

## CesiumJS
Pro více informací navštivte https://cesium.com/platform/cesiumjs/

## CARI-7
Pro více informací navštivte https://www.faa.gov/data_research/research/med_humanfacs/aeromedical/radiobiology/cari7

## Spuštění projektu

### Předpoklady
  - Docker nebo Podman
  - Nastavte heslo a CesiumIon Key pomocí environment variables nebo v souboru `config.json`:
    - Environment variables (doporučeno pro production): `APP_PASSWORD` a `CESIUM_ION_KEY`
    - Nebo vytvořte `config.json` (viz vzorový soubor `config.json_sample`)
    - heslo je použito k zabezpečení vstupu na stránku 
    - CesiumIon Key je API klíč který získáte po registraci na Cesium Ion

### Spuštění na PC pomocí Docker Compose (nejjednodušší)

1. Zkopírujte vzorový `.env` soubor a vyplňte své hodnoty:
```bash
cp example.env .env
# upravte .env a nastavte APP_PASSWORD a CESIUM_ION_KEY
```

2. Sestavte a spusťte kontejner:
```bash
docker compose up -d --build
```

3. Přistupte k aplikaci na [http://localhost:8000](http://localhost:8000)

4. Zastavení kontejneru:
```bash
docker compose down
```

**Poznámka:** Soubor `.env` je v `.gitignore`, tj. se necommitne. Vzor najdete v `example.env`.

### Spuštění pomocí předpřipraveného image z GHCR (bez lokálního buildu)

Image se automaticky sestavuje a publikuje na GitHub Container Registry při každém push do `master` (viz `.github/workflows/docker-publish.yml`). Díky tomu není potřeba nic lokálně buildit.

1. Zkopírujte vzorový `.env` soubor a vyplňte své hodnoty:
```bash
cp example.env .env
```

2. Stáhněte a spusťte kontejner:
```bash
docker compose -f docker-compose.ghcr.yml pull
docker compose -f docker-compose.ghcr.yml up -d
```

3. Přistupte k aplikaci na [http://localhost:8000](http://localhost:8000)

4. Zastavení kontejneru:
```bash
docker compose -f docker-compose.ghcr.yml down
```

### Spuštění s Podmanem (doporučeno)

1. Sestavte image:
```bash
podman build -t flight-calculator -f cosmicOddyseyFlights.Dockerfile .
```

2. Vytvořte volume pro dočasná data:
```bash
podman volume create flight-data
```

3. Spusťte kontejner:
```bash
podman run -d -p 8000:8000 \
  -v flight-data:/app/data:Z \
  -e APP_PASSWORD="vaše_heslo" \
  -e CESIUM_ION_KEY="váš_ion_key" \
  --name flight-calculator \
  flight-calculator
```

4. Přistupte k aplikaci na [http://localhost:8000](http://localhost:8000)

**Poznámka:** Volume `/app/data` obsahuje rozbalené CARI soubory. Při každém restartu kontejneru se data čistí a rozbalí znovu.

### Spuštění s Dockerem

1. Sestavte kontejner:
```bash
sudo docker build -t cosmic_oddysey_flights -f cosmicOddyseyFlights.Dockerfile .
```

2. Vytvořte volume:
```bash
sudo docker volume create flight-data
```

3. Spusťte kontejner:
```bash
sudo docker run -d -p 0.0.0.0:8000:8000 \
  -v flight-data:/app/data \
  -e APP_PASSWORD="vaše_heslo" \
  -e CESIUM_ION_KEY="váš_ion_key" \
  --restart=always \
  --name cosmic_oddysey_flights \
  cosmic_oddysey_flights
```

4. Přistupte k aplikaci na [http://localhost:8000](http://localhost:8000)
 
 
 ![Běžící flight radiation calculator ve webovém prohlížeči](doc/img/flight_radiation_calculator_web_interface.png)
 
### Správa kontejneru

Zastavení kontejneru:
```bash
# Podman
podman stop flight-calculator

# Docker
sudo docker stop cosmic_oddysey_flights
```

Odstranění kontejneru:
```bash
# Podman
podman rm flight-calculator

# Docker
sudo docker rm cosmic_oddysey_flights
```

Zobrazení logů:
```bash
# Podman
podman logs flight-calculator

# Docker
sudo docker logs cosmic_oddysey_flights
```

### Nasazení jako systemd služba (Podman)

Pro automatické spouštění kontejneru po startu systému můžete vytvořit systemd unit soubor:

1. Vytvoření systemd unit souboru v `/etc/systemd/system/flight-calculator.service`:
```ini
[Unit]
Description=Flight Radiation Calculator
After=network-online.target
Wants=network-online.target

[Service]
Type=notify
NotifyAccess=all
Environment="APP_PASSWORD=<APP_PASS>"
Environment="CESIUM_ION_KEY=<CESIUM_KEY>"
ExecStartPre=-/usr/bin/podman rm -f flight-calculator
ExecStart=/usr/bin/podman run \
    --name flight-calculator \
    -p 8000:8000 \
    -v flight-data:/app/data:Z \
    --env APP_PASSWORD \
    --env CESIUM_ION_KEY \
    flight-calculator
ExecStop=/usr/bin/podman stop flight-calculator
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
```

2. Povolte a spusťte službu:
```bash
sudo systemctl daemon-reload
sudo systemctl enable flight-calculator.service
sudo systemctl start flight-calculator.service
```

3. Kontrola stavu služby:
```bash
sudo systemctl status flight-calculator.service
```

**Poznámka o bezpečnosti:** Environment variables s hesly a API klíči v systemd unit souborech nejsou ideálním řešením pro produkci. Pro citlivé údaje zvažte použití systemd credentials nebo external secrets manageru.
  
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
