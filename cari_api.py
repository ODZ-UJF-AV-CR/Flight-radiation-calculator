from fastapi import FastAPI, Request, Body
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, FileResponse
from pydantic import BaseModel
from typing import List
import math
import re
import subprocess
import os
import json
import hashlib
import time
import tempfile

import pycari_dose


# Datový adresář pro CARI běh
APP_DIR = os.getcwd()
DATA_DIR = os.path.join(APP_DIR, "data")

# Vždy smazat a znovu rozbalit CARI archivy
import zipfile
import shutil

print(f"[INIT] Cleaning /app/data...")
if os.path.exists(DATA_DIR):
    print(f"[INIT] Removing contents of {DATA_DIR}")
    for item in os.listdir(DATA_DIR):
        item_path = os.path.join(DATA_DIR, item)
        if os.path.isdir(item_path):
            shutil.rmtree(item_path)
        else:
            os.remove(item_path)
    print(f"[INIT] Cleaned {DATA_DIR}")
else:
    os.makedirs(DATA_DIR, exist_ok=True)
    print(f"[INIT] Created {DATA_DIR}")

# Vždy rozbalit CARI (při každém startu)
print(f"[INIT] Extracting CARI-7 to {DATA_DIR}...")
print(f"[INIT] APP_DIR: {APP_DIR}")

# Rozbalit CARI_7exe.zip
cari_zip = os.path.join(APP_DIR, "CARI_7exe.zip")
print(f"[INIT] CARI zip: {cari_zip}, exists: {os.path.exists(cari_zip)}")
if os.path.exists(cari_zip):
    print(f"[INIT] Extracting {cari_zip}...")
    with zipfile.ZipFile(cari_zip, 'r') as zip_ref:
        zip_ref.extractall(DATA_DIR)
    print(f"[INIT] Extracted. DATA_DIR contents: {os.listdir(DATA_DIR)}")
    
    # Přesunout obsah CARI_7_DVD do DATA_DIR (zachovat strukturu)
    cari_dvd_dir = os.path.join(DATA_DIR, "CARI_7_DVD")
    print(f"[INIT] CARI_7_DVD dir: {cari_dvd_dir}, exists: {os.path.exists(cari_dvd_dir)}")
    if os.path.exists(cari_dvd_dir):
        print(f"[INIT] Moving files from CARI_7_DVD...")
        for item in os.listdir(cari_dvd_dir):
            src = os.path.join(cari_dvd_dir, item)
            dst = os.path.join(DATA_DIR, item)
            print(f"[INIT]   Moving {item}: {src} -> {dst}")
            if os.path.isdir(src):
                if os.path.exists(dst):
                    print(f"[INIT]   Removing existing dir {dst}")
                    shutil.rmtree(dst)
                shutil.move(src, dst)
            else:
                if os.path.exists(dst):
                    print(f"[INIT]   Removing existing file {dst}")
                    os.remove(dst)
                shutil.move(src, dst)
        print(f"[INIT] Removing CARI_7_DVD dir")
        shutil.rmtree(cari_dvd_dir)

# Rozbalit MV-DATES.zip (obsahuje MV-DATES.L99, musíme vytvoit SOLARMOD/)
mv_zip = os.path.join(APP_DIR, "MV-DATES.zip")
print(f"[INIT] MV-DATES zip: {mv_zip}, exists: {os.path.exists(mv_zip)}")
if os.path.exists(mv_zip):
    print(f"[INIT] Extracting {mv_zip}...")
    with zipfile.ZipFile(mv_zip, 'r') as zip_ref:
        zip_ref.extractall(DATA_DIR)
    print(f"[INIT] Extracted. DATA_DIR contents: {os.listdir(DATA_DIR)}")
    
    # Vytvořit SOLARMOD/ a přesunout MV-DATES.L99 tam
    mv_file = os.path.join(DATA_DIR, "MV-DATES.L99")
    solarmod_dir = os.path.join(DATA_DIR, "SOLARMOD")
    solarmod_file = os.path.join(solarmod_dir, "MV-DATES.L99")
    
    print(f"[INIT] MV-DATES.L99 extracted to: {mv_file}, exists: {os.path.exists(mv_file)}")
    if os.path.exists(mv_file) and os.path.isfile(mv_file):
        print(f"[INIT] Creating SOLARMOD directory: {solarmod_dir}")
        os.makedirs(solarmod_dir, exist_ok=True)
        if os.path.exists(solarmod_file):
            print(f"[INIT] Removing existing {solarmod_file}")
            os.remove(solarmod_file)
        print(f"[INIT] Moving {mv_file} -> {solarmod_file}")
        shutil.move(mv_file, solarmod_file)
        print(f"[INIT] SOLARMOD structure created. Contents: {os.listdir(solarmod_dir)}")
    else:
        print(f"[INIT] Warning: MV-DATES.L99 not found after extraction")

# Nastavit spustitelnost CARI exe
cari_exe = os.path.join(DATA_DIR, "cari-7_linux_intel_exe")
print(f"[INIT] CARI exe: {cari_exe}, exists: {os.path.exists(cari_exe)}")
if os.path.exists(cari_exe):
    print(f"[INIT] Setting executable permissions")
    os.chmod(cari_exe, 0o755)

print(f"[INIT] CARI-7 extraction complete. Final DATA_DIR contents: {os.listdir(DATA_DIR)}")

# Vždy zkopírovat konfigurační soubory z cari_config (při každém startu)
print(f"[INIT] Copying config files from cari_config...")
cari_config_dir = os.path.join(APP_DIR, "cari_config")
if os.path.exists(cari_config_dir):
    for config_file in os.listdir(cari_config_dir):
        src = os.path.join(cari_config_dir, config_file)
        dst = os.path.join(DATA_DIR, config_file)
        if os.path.isfile(src):
            print(f"[INIT]   Copying {config_file}: {src} -> {dst}")
            shutil.copy2(src, dst)
    print(f"[INIT] Config files copied.")
else:
    print(f"[INIT] Warning: cari_config directory not found at {cari_config_dir}")

app = FastAPI()

# Povolit CORS pro všechny (nebo upravte dle potřeby)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Servírování statických souborů (frontend) na /static
app.mount("/static", StaticFiles(directory="html", html=True), name="static")

# Přesměrování / na index.html
@app.get("/")
def root():
    return FileResponse("html/index.html")

# Kiosk mód – bezobslužný přístup bez přihlášení
@app.get("/kiosk")
def kiosk():
    response = FileResponse("html/index.html")
    response.set_cookie(key="kiosk_mode", value="1", httponly=True)
    return response

class Point(BaseModel):
    lat: float
    lon: float
    alt_ft: float
    time_min: float

class FlightProfileRequest(BaseModel):
    date: str  # ve formátu YYYY/MM/DD
    points: List[Point]
    model: str = "cari7"  # "cari7" (binárka CARI-7) nebo "pycari" (Python přepis CARI-7A)

# Model pycari se načte (a Numba zkompiluje) při startu, aby první výpočet nečekal
if pycari_dose.available():
    try:
        print("[INIT] Loading pycari model...")
        _t0 = time.time()
        pycari_dose.get_model()
        pycari_dose.flight_dose("2025/01/01", [50.0, 40.0], [14.0, -74.0], [0.0, 0.0], [0.0, 2.0])
        print(f"[INIT] pycari ready in {time.time() - _t0:.1f} s")
    except Exception as e:
        print(f"[INIT] Warning: pycari failed to load: {e}")
else:
    print("[INIT] pycari not installed, only CARI-7 is available")

@app.get("/api/models")
def get_models():
    models = ["cari7"]
    if pycari_dose.available():
        models.append("pycari")
    return {"models": models}

def pycari_flight_dose(req: FlightProfileRequest):
    if not pycari_dose.available():
        return JSONResponse(content={"status": "error", "error": "pycari is not installed", "dose_value": 0}, status_code=503)
    try:
        p = req.points
        res = pycari_dose.flight_dose_profile(req.date, [x.lat for x in p], [x.lon for x in p],
                                              [x.alt_ft for x in p], [x.time_min for x in p])
    except Exception as e:
        print("Error (pycari):", str(e))
        return JSONResponse(content={"status": "error", "error": str(e), "dose_value": 0}, status_code=500)
    return {"status": "success", "dose_value": res["dose"], "model": "pycari", "series": res["series"]}

def decimal_to_deg_min(val, is_lat):
    deg = int(abs(val))
    minutes = (abs(val) - deg) * 60
    if is_lat:
        hemi = 'N' if val >= 0 else 'S'
    else:
        hemi = 'E' if val >= 0 else 'W'
    return deg, minutes, hemi

def prepare_work_dir():
    """Vytvoří dočasný pracovní adresář se symlinky na sdílená CARI data."""
    work_dir = tempfile.mkdtemp(prefix="cari_run_")
    for item in os.listdir(DATA_DIR):
        src = os.path.join(DATA_DIR, item)
        dst = os.path.join(work_dir, item)
        os.symlink(src, dst)
    return work_dir

@app.post("/flightprofile")
def receive_points(req: FlightProfileRequest):
    if req.model == "pycari":
        return pycari_flight_dose(req)
    if req.model != "cari7":
        return JSONResponse(content={"status": "error", "error": f"unknown model {req.model!r}", "dose_value": 0}, status_code=400)
    work_dir = None
    try:
        # Datum lze použít např. pro logování nebo další zpracování
        date = req.date
        points = req.points
        lines = [
            f"{date}, FL-27                           ",
            "DEG MIN N/S DEG MIN E/W FEET TIME(MIN)   "
        ]
        for p in points:
            lat_deg, lat_min, lat_hemi = decimal_to_deg_min(p.lat, True)
            lon_deg, lon_min, lon_hemi = decimal_to_deg_min(p.lon, False)
            feet = int(round(p.alt_ft))
            time = round(p.time_min)
            line = f"{lat_deg}, {lat_min:.2f}, {lat_hemi}, {lon_deg}, {lon_min:.2f}, {lon_hemi}, {feet}, {time}"
            lines.append(line)

        # Připravit izolovaný pracovní adresář pro tento požadavek
        work_dir = prepare_work_dir()

        a_deg_path = os.path.join(work_dir, "A.DEG")
        default_inp_path = os.path.join(work_dir, "DEFAULT.INP")
        a_sum_path = os.path.join(work_dir, "A.SUM")

        # Odstranit symlinky na soubory které budeme přepisovat
        for path in [a_deg_path, default_inp_path]:
            if os.path.islink(path):
                os.unlink(path)

        with open(a_deg_path, "w") as f:
            for l in lines:
                f.write(l + "\n")

        with open(default_inp_path, "w") as f:
            f.write(f"{date}\n")
            f.write(" 0\n")
            f.write(" 0\n")
            f.write(" 2\n")  # TALLY 2 = efektivní dávka dle ICRP 103 (4 by bylo H*(10))
            f.write("A.DEG\n")
            f.write("end of generated file\n")

        # Spustit CARI z dočasného pracovního adresáře
        cari_exe = os.path.join(DATA_DIR, "cari-7_linux_intel_exe")
        result = subprocess.run(
            [cari_exe],
            capture_output=True,
            text=True,
            stdin=open(default_inp_path, 'r'),
            cwd=work_dir
        )
        print("STDOUT:", result.stdout)
        if(result.returncode != 0):
            print("Error running the external program:", result.stderr)
            return JSONResponse(content={"status": "error", "error": result.stderr,"dose_value":0}, status_code=500)
        # Zpracování výstupu a vrácení dávky
        dose_value = 0.0

        with open(a_sum_path, "r") as fsum:
            lines_sum = fsum.readlines()
            if lines_sum:
                last_line = lines_sum[-1].strip()
                # Najít první číslo ve formátu float (vědecký zápis)
                match = re.search(r"([\d\.E\-\+]+)", last_line)
                dose_value = float(match.group(1)) if match else None
            else:
                dose_value = None

    except Exception as e:
        print("Error:", str(e))
        return JSONResponse(content={"status": "error", "error": str(e),"dose_value":0}, status_code=500)
    finally:
        if work_dir and os.path.exists(work_dir):
            shutil.rmtree(work_dir)
    return {"status": "success", "dose_value": dose_value, "model": "cari7"}

# Načtení hesla z environment variables nebo z config.json při startu
password = None

# Nejdřív zkusit načíst z environment variables
password = os.environ.get('APP_PASSWORD')

def _resolve_config_value(value):
    # Nevyřešený placeholder (např. "ENV:APP_PASSWORD") znamená, že hodnota není nastavena
    if isinstance(value, str) and value.startswith("ENV:"):
        return None
    return value

# Pokud nejsou v ENV, zkusit načíst z config.json
if not password:
    try:
        with open('config.json', 'r') as f:
            config = json.load(f)
            password = password or _resolve_config_value(config.get('password', None))
    except FileNotFoundError:
        print("Warning: config.json not found, using only environment variables")

# Rate limiting: login attempts globally (not per IP)
last_login_attempt = 0.0
LOGIN_RATE_LIMIT_SECONDS = 30

# Verze sestavení: commit a datum předané při buildu image (viz Dockerfile)
@app.get("/api/version")
def get_version():
    return {
        "commit": os.environ.get("GIT_COMMIT", "unknown"),
        "build_date": os.environ.get("BUILD_DATE", "unknown"),
    }

@app.post("/api/login")
def login(request: Request, data: dict = Body(...)):
    global last_login_attempt
    now = time.time()
    if now - last_login_attempt < LOGIN_RATE_LIMIT_SECONDS:
        retry_after = int(LOGIN_RATE_LIMIT_SECONDS - (now - last_login_attempt))
        return JSONResponse({"success": False, "error": f"Příliš časté pokusy o přihlášení. Zkuste znovu za {retry_after} s."}, status_code=429)
    last_login_attempt = now
    input_password = data.get("password", "")
    if not password or input_password == password:
        expected = hashlib.md5((password or "").encode("utf-8")).hexdigest()
        response = JSONResponse({"success": True})
        response.set_cookie(key="flights_session", value=expected, httponly=True, max_age=60*60*8)
        return response
    return JSONResponse({"success": False, "error": "Špatné heslo."}, status_code=401)

@app.get("/api/is_authenticated")
def is_authenticated(request: Request):
    # Kiosk mód – vždy autorizován
    if request.cookies.get("kiosk_mode") == "1":
        return True
    # Pokud není nastaveno žádné heslo, aplikace je přístupná bez přihlášení
    if not password:
        return True
    session = request.cookies.get("flights_session")
    expected = hashlib.md5((password or "").encode("utf-8")).hexdigest()
    return session == expected

