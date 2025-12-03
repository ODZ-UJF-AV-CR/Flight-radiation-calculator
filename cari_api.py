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
import threading
import json
import hashlib
import time



# Datový adresář pro dynamické soubory
APP_DIR = os.getcwd()
DATA_DIR = os.path.join(APP_DIR, "data")
os.makedirs(DATA_DIR, exist_ok=True)

# Vytvořit symlinky pro CARI soubory potřebné v pracovním adresáři
for static_file in ["CARI.INI", "SOLARMOD"]:
    link_path = os.path.join(DATA_DIR, static_file)
    target_path = os.path.join(APP_DIR, static_file)
    if not os.path.exists(link_path) and os.path.exists(target_path):
        try:
            os.symlink(target_path, link_path)
        except Exception as e:
            print(f"Warning: Could not create symlink for {static_file}: {e}")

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

class Point(BaseModel):
    lat: float
    lon: float
    alt_ft: float
    time_min: float

class FlightProfileRequest(BaseModel):
    date: str  # ve formátu YYYY/MM/DD
    points: List[Point]

def decimal_to_deg_min(val, is_lat):
    deg = int(abs(val))
    minutes = (abs(val) - deg) * 60
    if is_lat:
        hemi = 'N' if val >= 0 else 'S'
    else:
        hemi = 'E' if val >= 0 else 'W'
    return deg, minutes, hemi

flightprofile_lock = threading.Lock()

@app.post("/flightprofile")
def receive_points(req: FlightProfileRequest):
    if not flightprofile_lock.acquire(blocking=True, timeout=30):
            return JSONResponse(content={"status": "error", "error": "Výpočet již probíhá, zkuste to prosím za chvíli.", "dose_value": 0}, status_code=429)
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
        
        a_deg_path = os.path.join(DATA_DIR, "A.DEG")
        default_inp_path = os.path.join(DATA_DIR, "DEFAULT.INP")
        a_sum_path = os.path.join(DATA_DIR, "A.SUM")
        
        with open(a_deg_path, "w") as f:
            for l in lines:
                f.write(l + "\n")

        with open(default_inp_path, "w") as f:
            f.write(f"{date}\n")
            f.write(" 0\n")
            f.write(" 0\n")
            f.write(" 4\n")
            f.write("A.DEG\n")
            f.write("end of generated file\n")

        # Spustit CARI z /app (má přístup k CARI.INI, SOLARMOD) ale pracovní adresář v /app/data
        result = subprocess.run(
            [os.path.join(APP_DIR, "cari-7_linux_intel_exe")],
            capture_output=True,
            text=True,
            stdin=open(default_inp_path, 'r'),
            cwd=DATA_DIR
        )
        print("STDOUT:", result.stdout)
        if(result.returncode != 0):
            print("Error running the external program:", result.stderr)
            return JSONResponse(content={"status": "error", "error": result.stderr,"dose_value":0}, status_code=500)
        # Zpracování výstupu a vrácení dávky (příklad)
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
        flightprofile_lock.release()
    return {"status": "success", "dose_value": dose_value}

# Načtení ion_key z config.json při startu nebo z environment variables
ion_token = None
password = None

# Nejdřív zkusit načíst z environment variables
ion_token = os.environ.get('CESIUM_ION_KEY')
password = os.environ.get('APP_PASSWORD')

# Pokud nejsou v ENV, zkusit načíst z config.json
if not ion_token or not password:
    try:
        with open('config.json', 'r') as f:
            config = json.load(f)
            ion_token = ion_token or config.get('ion_key', None)
            password = password or config.get('password', None)
    except FileNotFoundError:
        print("Warning: config.json not found, using only environment variables")

@app.get("/ion_token")
def get_ion_token(request: Request):
    if not is_authenticated(request):
        return JSONResponse(content={"error": "Unauthorized"}, status_code=401)
    if ion_token:
        return {"ion_token": ion_token}
    else:
        return JSONResponse(content={"error": "ion_key not set"}, status_code=500)
    

# Rate limiting: login attempts globally (not per IP)
last_login_attempt = 0.0
LOGIN_RATE_LIMIT_SECONDS = 30

@app.post("/api/login")
def login(request: Request, data: dict = Body(...)):
    global last_login_attempt
    now = time.time()
    if now - last_login_attempt < LOGIN_RATE_LIMIT_SECONDS:
        retry_after = int(LOGIN_RATE_LIMIT_SECONDS - (now - last_login_attempt))
        return JSONResponse({"success": False, "error": f"Příliš časté pokusy o přihlášení. Zkuste znovu za {retry_after} s."}, status_code=429)
    last_login_attempt = now
    password = data.get("password", "")
    expected = hashlib.md5((password or "").encode("utf-8")).hexdigest()
    if password == password:
        response = JSONResponse({"success": True})
        response.set_cookie(key="flights_session", value=expected, httponly=True, max_age=60*60*8)
        return response
    return JSONResponse({"success": False, "error": "Špatné heslo."}, status_code=401)

@app.get("/api/is_authenticated")
def is_authenticated(request: Request):
    session = request.cookies.get("flights_session")
    expected = hashlib.md5((password or "").encode("utf-8")).hexdigest()
    print(f"Session: {session}, Expected: {expected}")
    return session == expected

