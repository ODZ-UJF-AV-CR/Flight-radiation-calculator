# Odyssey

Odyssey visualises a flight trajectory on a 3D globe and calculates the approximate radiation dose received during the flight with the CARI-7 model.

The application was created with the help of the GitHub Copilot agent.

Technical notes on how the dose is calculated (CARI-7 version and options, flight profile, known limitations) are in [notes.md](notes.md).

## globe.gl
The 3D globe is rendered with globe.gl. For more information, visit https://globe.gl/

## CARI-7
For more information, visit https://www.faa.gov/data_research/research/med_humanfacs/aeromedical/radiobiology/cari7

## Running the project

### Prerequisites
  - Docker or Podman
  - Set the password with an environment variable or in the `config.json` file:
    - Environment variable (recommended for production): `APP_PASSWORD`
    - Or create `config.json` (see the sample file `config.json_sample`)
    - the password protects access to the page; without a password the application is open to everyone

### Running on a PC with Docker Compose (the easiest way)

1. Copy the sample `.env` file and fill in your values:
```bash
cp example.env .env
# edit .env and set APP_PASSWORD
```

2. Build and start the container:
```bash
docker compose up -d --build
```

3. Open the application at [http://localhost:8000](http://localhost:8000)

4. Stop the container:
```bash
docker compose down
```

**Note:** The `.env` file is listed in `.gitignore`, so it is not committed. A template is in `example.env`.

### Running with Podman (recommended)

1. Build the image:
```bash
podman build -t flight-calculator -f cosmicOddyseyFlights.Dockerfile .
```

2. Create a volume for temporary data:
```bash
podman volume create flight-data
```

3. Start the container:
```bash
podman run -d -p 8000:8000 \
  -v flight-data:/app/data:Z \
  -e APP_PASSWORD="your_password" \
  --name flight-calculator \
  flight-calculator
```

4. Open the application at [http://localhost:8000](http://localhost:8000)

**Note:** The `/app/data` volume holds the extracted CARI files. On every container restart the data are cleaned and extracted again.

### Running with Docker

1. Build the container:
```bash
sudo docker build -t cosmic_oddysey_flights -f cosmicOddyseyFlights.Dockerfile .
```

2. Create a volume:
```bash
sudo docker volume create flight-data
```

3. Start the container:
```bash
sudo docker run -d -p 0.0.0.0:8000:8000 \
  -v flight-data:/app/data \
  -e APP_PASSWORD="your_password" \
  --restart=always \
  --name cosmic_oddysey_flights \
  cosmic_oddysey_flights
```

4. Open the application at [http://localhost:8000](http://localhost:8000)
 
 
 ![Odyssey running in a web browser](doc/img/flight_radiation_calculator_web_interface.png)
 
### Managing the container

Stopping the container:
```bash
# Podman
podman stop flight-calculator

# Docker
sudo docker stop cosmic_oddysey_flights
```

Removing the container:
```bash
# Podman
podman rm flight-calculator

# Docker
sudo docker rm cosmic_oddysey_flights
```

Showing the logs:
```bash
# Podman
podman logs flight-calculator

# Docker
sudo docker logs cosmic_oddysey_flights
```

### Deployment as a systemd service (Podman)

To start the container automatically after system boot, you can create a systemd unit file:

1. Create the systemd unit file `/etc/systemd/system/flight-calculator.service`:
```ini
[Unit]
Description=Flight Radiation Calculator
After=network-online.target
Wants=network-online.target

[Service]
Type=notify
NotifyAccess=all
Environment="APP_PASSWORD=<APP_PASS>"
ExecStartPre=-/usr/bin/podman rm -f flight-calculator
ExecStart=/usr/bin/podman run \
    --name flight-calculator \
    -p 8000:8000 \
    -v flight-data:/app/data:Z \
    --env APP_PASSWORD \
    flight-calculator
ExecStop=/usr/bin/podman stop flight-calculator
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
```

2. Enable and start the service:
```bash
sudo systemctl daemon-reload
sudo systemctl enable flight-calculator.service
sudo systemctl start flight-calculator.service
```

3. Check the service status:
```bash
sudo systemctl status flight-calculator.service
```

**Security note:** Environment variables with passwords in systemd unit files are not an ideal solution for production. For sensitive data, consider using systemd credentials or an external secrets manager.
  
To transfer the Docker image, export it:

```
   docker save --output cosmic_oddysey_flights.tar cosmic_oddysey_flights
```
  - to load the exported file on another PC:
```
   docker load --input cosmic_oddysey_flights.tar
```

## Adding airports

The offered airports can be extended in the file: html/airports.csv
