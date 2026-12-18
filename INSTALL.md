# Installing and running Odyssey

## Prerequisites
  - Docker or Podman
  - Optionally set a password with an environment variable or in the `config.json` file:
    - Environment variable (recommended for production): `APP_PASSWORD`
    - Or create `config.json` (see the sample file `config.json_sample`)
    - the password protects access to the page; without a password the application is open to everyone

## Running on a PC with Docker Compose (the easiest way)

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

## Build version shown in the application

The info box ("ℹ️" button) shows the commit and the build date of the running image. Images built by the GitHub workflow have both set automatically. For a local build, pass them yourself, otherwise the line is hidden:

```bash
GIT_COMMIT=$(git rev-parse HEAD) BUILD_DATE=$(date -u +%Y-%m-%dT%H:%M:%SZ) docker compose up -d --build
```

With `podman build` or `docker build`, add `--build-arg GIT_COMMIT=$(git rev-parse HEAD) --build-arg BUILD_DATE=$(date -u +%Y-%m-%dT%H:%M:%SZ)`.

## The pycari model

Besides the CARI-7 executable, the application can calculate the dose with [pycari](https://github.com/roman-dvorak/cari-reverse), a Python reimplementation of CARI-7A. The user switches between the two models next to the "Calculate" button. pycari gives the same result in tens of milliseconds instead of about 15 seconds.

The `cari-reverse` repository is private, so the image build installs pycari over SSH using the SSH agent of the host:

- `docker compose up -d --build` forwards the agent automatically (`ssh: default` in `docker-compose.yml`).
- With `docker build` or `podman build`, add `--ssh default`.

The SSH key loaded in the agent (`ssh-add -l`) must have read access to the repository, otherwise the build fails. To build an image with CARI-7 only, pass `--build-arg PYCARI=0` (with Docker Compose: `docker compose build --build-arg PYCARI=0`). A different branch or tag of pycari can be selected with `--build-arg PYCARI_REF=<ref>`.

Instead of the SSH agent, the build can use a GitHub token passed as a BuildKit secret (it is not stored in the image):

```bash
GITHUB_TOKEN=<token> docker build --secret id=github_token,env=GITHUB_TOKEN -f cosmicOddyseyFlights.Dockerfile .
```

The GitHub workflow uses this way. It needs the Actions secret `CARI_REVERSE_TOKEN` in this repository: a fine-grained personal access token with access to the repository `roman-dvorak/cari-reverse` only and the permission *Contents: Read-only*. When the secret is missing (for example in a pull request from a fork), the workflow builds with `PYCARI=0` and the image contains CARI-7 only. When the token expires, the build fails with an error about pycari; create a new token and update the secret.

## Running the prebuilt image from GHCR (no local build)

The image is built and published to the GitHub Container Registry automatically on every push to `master` (see `.github/workflows/docker-publish.yml`), so nothing has to be built locally.

1. Copy the sample `.env` file and fill in your values:
```bash
cp example.env .env
```

2. Pull and start the container:
```bash
docker compose -f docker-compose.ghcr.yml pull
docker compose -f docker-compose.ghcr.yml up -d
```

3. Open the application at [http://localhost:8000](http://localhost:8000)

4. Stop the container:
```bash
docker compose -f docker-compose.ghcr.yml down
```

## Running with Podman (recommended)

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

## Running with Docker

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

## Managing the container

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

## Deployment as a systemd service (Podman)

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

## Transferring the Docker image

Export the image:

```
docker save --output cosmic_oddysey_flights.tar cosmic_oddysey_flights
```

Load the exported file on another PC:

```
docker load --input cosmic_oddysey_flights.tar
```
