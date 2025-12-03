# syntax=docker/dockerfile:1

FROM debian:bookworm

# Install system dependencies
RUN apt-get update && \
    apt-get install -y python3 python3-pip python3-venv curl unzip && \
    apt-get clean && rm -rf /var/lib/apt/lists/*

# Install Python dependencies (do systemu – ok pro container)
RUN pip3 install fastapi uvicorn[standard] pydantic --break-system-packages

# Vytvořit ne-root uživatele (UID 10001, aby bylo jasné, že není root)
RUN useradd -m -u 10001 appuser

# Vytvořit a připravit workspace
RUN mkdir -p /app && chown -R appuser:appuser /app

WORKDIR /app

# Přepnout na appusera – od teď vše běží jako ne-root
USER appuser

# Copy backend and static files
COPY --chown=appuser:appuser cari_api.py config.json CARI_7exe.zip MV-DATES.zip ./
COPY --chown=appuser:appuser html ./html
COPY --chown=appuser:appuser cari_config/CARI.INI ./

# Rozbalit CARI a data – už jako appuser (má práva v /app)
RUN unzip CARI_7exe.zip && \
    rm CARI_7exe.zip && \
    mv CARI_7_DVD/* . && \
    rm -rf CARI_7_DVD

RUN unzip MV-DATES.zip && \
    rm MV-DATES.zip && \
    mv MV-DATES.L99 SOLARMOD

# Zajistit spustitelnost
RUN chmod +x cari-7_linux_intel_exe

# Vytvořit data adresář pro dynamické soubory (symlinky budou vytvořeny v Pythonu)
RUN mkdir -p /app/data

# Port
EXPOSE 8000

# Run FastAPI server
CMD ["uvicorn", "cari_api:app", "--host", "0.0.0.0", "--port", "8000"]
