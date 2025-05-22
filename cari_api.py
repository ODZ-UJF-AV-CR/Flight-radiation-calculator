from fastapi import FastAPI, Request
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, FileResponse
from pydantic import BaseModel
from typing import List
import math
import re
import subprocess
import os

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

def decimal_to_deg_min(val, is_lat):
    deg = int(abs(val))
    minutes = (abs(val) - deg) * 60
    if is_lat:
        hemi = 'N' if val >= 0 else 'S'
    else:
        hemi = 'E' if val >= 0 else 'W'
    return deg, minutes, hemi

@app.post("/flightprofile")
def receive_points(points: List[Point]):
    try:
        lines = [
            "01/2002, FL-27                           ",
            "DEG MIN N/S DEG MIN E/W FEET TIME(MIN)   "
        ]
        for p in points:
            lat_deg, lat_min, lat_hemi = decimal_to_deg_min(p.lat, True)
            lon_deg, lon_min, lon_hemi = decimal_to_deg_min(p.lon, False)
            feet = int(round(p.alt_ft))
            time = round(p.time_min)
            line = f"{lat_deg}, {lat_min:.2f}, {lat_hemi}, {lon_deg}, {lon_min:.2f}, {lon_hemi}, {feet}, {time}"
            lines.append(line)
        with open("A.DEG", "w") as f:
            for l in lines:
                f.write(l + "\n")
        # Spuštění externího programu (přizpůsobte cestu)
        result = subprocess.run(["./cari-7_linux_intel_exe"], capture_output=True, text=True)
        print("STDOUT:", result.stdout)
        if(result.returncode != 0):
            print("Error running the external program:", result.stderr)
            return JSONResponse(content={"status": "error", "error": result.stderr,"dose_value":0}, status_code=500)
        # Zpracování výstupu a vrácení dávky (příklad)
        dose_value = 0.0

        with open("A.SUM", "r") as fsum:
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
    return {"status": "success", "dose_value": dose_value}
