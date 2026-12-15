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
COPY --chown=appuser:appuser cari_api.py config.json ./
COPY --chown=appuser:appuser html ./html
COPY --chown=appuser:appuser cari_config ./cari_config
# Zkopírovat archivy - rozbalí se při startu do /app/data
COPY --chown=appuser:appuser CARI_7exe.zip MV-DATES.zip ./

# Vytvořit data adresář (bude namountován jako volume)
RUN mkdir -p /app/data

# Verze sestavení (zobrazuje se v aplikaci v okně "O aplikaci")
ARG GIT_COMMIT=unknown
ARG BUILD_DATE=unknown
ENV GIT_COMMIT=${GIT_COMMIT} BUILD_DATE=${BUILD_DATE}

# Port
EXPOSE 8000

# Run FastAPI server
CMD ["uvicorn", "cari_api:app", "--host", "0.0.0.0", "--port", "8000"]
