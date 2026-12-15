# Odyssey

Odyssey visualises a flight trajectory on a 3D globe and calculates the approximate radiation dose received during the flight with the CARI-7 model.

![Odyssey running in a web browser](doc/img/flight_radiation_calculator_web_interface.png)

The application was created with the help of the GitHub Copilot agent.

## Documentation

- [INSTALL.md](INSTALL.md): how to configure, run and deploy the application (Docker Compose, prebuilt image, Podman, Docker, systemd).
- [notes.md](notes.md): technical notes on how the dose is calculated (CARI-7 version and options, flight profile, known limitations).

## Quick start

```bash
cp example.env .env   # optionally set APP_PASSWORD
docker compose up -d --build
```

Then open [http://localhost:8000](http://localhost:8000).

## Dose quantity

The result is the effective dose according to ICRP Publication 103, in µSv, for galactic cosmic radiation. It is not the ambient dose equivalent H\*(10).

## globe.gl
The 3D globe is rendered with globe.gl. For more information, visit https://globe.gl/

## CARI-7
For more information, visit https://www.faa.gov/data_research/research/med_humanfacs/aeromedical/radiobiology/cari7

## Adding airports

The offered airports can be extended in the file `html/airports.csv`.

## Authors

- Vít Hanousek
- Roman Dvořák

Universal Scientific Technologies and the Nuclear Physics Institute of the CAS.

## License

GNU General Public License v3, see [LICENSE](LICENSE).
