# syntax=docker/dockerfile:1

# Dockerfile for Cosmic Oddysey (FastAPI + CesiumJS static frontend)
FROM debian:bookworm

# Install system dependencies
RUN apt-get update && \
    apt-get install -y python3 python3-pip python3-venv curl unzip && \
    apt-get clean && rm -rf /var/lib/apt/lists/*

# Install Python dependencies
RUN pip3 install fastapi uvicorn[standard] pydantic --break-system-packages

# Set workdir
WORKDIR /app

# Copy backend and static files
COPY cari_api.py ./
COPY config.json ./
COPY html ./html
COPY CARI_7exe.zip ./
COPY MV-DATES.zip ./

RUN unzip CARI_7exe.zip && \
    rm CARI_7exe.zip && \
    mv CARI_7_DVD/* . && \
    rm -rf CARI_7_DVD

RUN unzip MV-DATES.zip && \
    rm MV-DATES.zip && \
    mv MV-DATES.L99 SOLARMOD
    
RUN chmod +x cari-7_linux_intel_exe

COPY cari_config/CARI.INI ./

# Vytvoření writable složky pro dočasné soubory
RUN mkdir -p /app/workdir && chmod 777 /app/workdir

# Expose port
EXPOSE 8000

# Run FastAPI server
CMD ["uvicorn", "cari_api:app", "--host", "0.0.0.0", "--port", "8000"]
