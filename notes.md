# Odyssey: technical notes

Notes on how the application calculates the dose, collected from the code in this repository (`cari_api.py`, `html/main.js`, `cari_config/`) and from the bundled CARI-7 archive. They describe the state of the code in December 2026.

## CARI-7

- **Version.** The bundled archive `CARI_7exe.zip` contains CARI-7 with documentation (`HELP.TXT`) dated 15 November 2018. The archive holds Intel-compiled binaries labelled v4.1.0 to v4.1.3; which of them corresponds to the executed file `cari-7_linux_intel_exe` has not been verified.
- **Run mode.** The unmodified Linux executable is run in batch mode (`MENUS = NO!` in `cari_config/CARI.INI`). It is started anew for every request.
- **GCR model.** ISO model of the local interstellar spectrum, modulated by the heliocentric potential (per the CARI-7 documentation).
- **Heliocentric potential.** Monthly values from the FAA table in `MV-DATES.zip` (`SOLARMOD/MV-DATES.L99`), currently covering January 1958 to October 2026. The calendar in the user interface ends on 31 December 2026. For dates after the last month in the table CARI-7 keeps using the last value, so November and December 2026 are calculated with the October 2026 potential until the table is extended.
- **Date handling.** The calculation is made for the selected day with hour 0, i.e. the daily average. For a specific day CARI-7 also applies its corrections for Forbush decreases (`FORBUSH/FORBUSH.DAT`, data up to February 2025) and for geomagnetic disturbances (Kp index), where the data are available.
- **Particles.** Total of all particles (PARTICLE = 0).
- **Dose quantity.** The back end requests TALLY = 2, the effective dose according to ICRP Publication 103 in µSv. Until December 2026 it requested TALLY = 4, the ambient dose equivalent H\*(10), so results and screenshots from before the change are about 12 % higher.
- **Solar particle events** are not included; CARI-7 calculates galactic cosmic radiation only.

Check values for Prague (PRG) to New York (JFK), 12 000 m, 1 January 2025: ICRP 103 effective dose 37.9 µSv (TALLY = 2), H\*(10) 42.6 µSv (TALLY = 4).

## pycari

The application can also calculate the dose with pycari, a Python reimplementation of CARI-7A (`pycari_dose.py`, request field `model: "pycari"`). The user chooses the model next to the "Calculate" button; the choice is stored in the browser.

- **Dose quantity and date handling** are the same as for CARI-7: effective dose according to ICRP 103 (`E103`), daily average for the selected day (`average="day"`), including the Forbush decrease and Kp corrections from the data bundled in pycari.
- **Flight profile.** The points from the browser are resampled every minute, the position along the great circle between consecutive points and the altitude linearly. The dose is the sum of dose rates times the step length, with weight 0.5 for the first and last point, as in CARI-7 for `.DEG` files.
- **Agreement.** Prague (PRG) to New York (JFK), 12 000 m, 1 January 2025: 37.910 µSv with pycari, 37.911 µSv with CARI-7.
- **Speed.** About 30 ms per request instead of about 20 s. Loading the model and compiling the Numba kernels takes about 5 s at start-up. pycari is thread-safe, so parallel requests are not a problem.
- **Data.** The bundled heliocentric potential and Forbush data cover up to October 2026 (pycari 0.1.0.dev0).

## Flight profile

The profile is generated in the browser (`getSegmentProfile` in `html/main.js`) and sent to the back end as a list of points.

- Each leg between two consecutive route points follows the great circle on a sphere of radius 6371 km.
- Each leg has four points: departure, top of climb, top of descent, arrival.
- Climb and descent are straight lines at an angle of π/40 rad = 4.5° to the ground (the code comment says 30°, which is wrong). For 12 000 m this is 152 km of ground distance. On short legs the aircraft climbs to the midpoint and descends again.
- Ground speed is 850 km/h in cruise and one third of it (283 km/h) during climb and descent.
- The cruising altitude is constant, set by the slider from 1 000 to 16 000 m in steps of 500 m.
- Every intermediate route point is treated as a landing: the profile descends to the ground there, also for a custom point picked on the globe.
- The back end writes the points to a CARI-7 flight file in the `DEG` format (`A.DEG`); CARI-7 interpolates between them.

## Front end and back end

- The globe is rendered with globe.gl (three.js, WebGL), loaded in `html/index.html`.
- The back end is FastAPI served by uvicorn, in a container based on Debian bookworm, running as a non-root user.
- Each request gets its own temporary working directory with symbolic links to the shared CARI-7 data.
- The history of the last 10 calculations is stored in the browser (`localStorage`).

## Known limitations

- **One calculation at a time.** There is no request queue. Parallel CARI-7 runs share data through the symbolic links, and in a test with several simultaneous runs some of them failed with an empty output. Serving more requests at once would need changes in the back end and in the deployment.
- **Start-up cost.** CARI-7 is started for every request and reads its databases each time. One calculation takes about 15 s. A persistent CARI-7 process would be faster, but CARI-7 has no such mode.
- **Simplified profile.** Constant cruising altitude, no winds, no deviations from the great circle, simplified climb and descent.
- **Date range.** Limited by the heliocentric potential table; new months have to be added to `MV-DATES.L99`.
