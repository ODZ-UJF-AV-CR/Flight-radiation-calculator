# syntax=docker/dockerfile:1

FROM debian:bookworm

# Install system dependencies
RUN apt-get update && \
    apt-get install -y python3 python3-pip python3-venv curl unzip git openssh-client && \
    apt-get clean && rm -rf /var/lib/apt/lists/*

# Install Python dependencies (do systemu – ok pro container)
RUN pip3 install fastapi uvicorn[standard] pydantic numpy --break-system-packages

# pycari (Python přepis CARI-7A) ze soukromého repozitáře roman-dvorak/cari-reverse.
# Přístup jedním ze dvou způsobů:
#   - token (PAT) jako BuildKit secret „github_token“ (GitHub Actions, viz docker-publish.yml):
#       docker build --secret id=github_token,env=GITHUB_TOKEN ...
#   - SSH agent hostitele (lokálně; docker-compose.yml ho předává):
#       docker build --ssh default ...
# Token se do image nedostane: je jen v secret mountu a v proměnných prostředí tohoto RUN.
# Bez přístupu build selže. Image jen s CARI-7: --build-arg PYCARI=0
# (hodnota je součástí cache klíče, takže se image s pycari a bez něj nepomíchají).
ARG PYCARI=1
ARG PYCARI_REF=master
RUN --mount=type=secret,id=github_token,required=false \
    --mount=type=ssh,required=false \
    if [ "$PYCARI" != "1" ]; then \
        echo "PYCARI=0: building without pycari, only CARI-7 will be available"; \
    elif [ -s /run/secrets/github_token ]; then \
        GIT_CONFIG_COUNT=1 \
        GIT_CONFIG_KEY_0="url.https://x-access-token:$(cat /run/secrets/github_token)@github.com/.insteadOf" \
        GIT_CONFIG_VALUE_0="https://github.com/" \
        pip3 install --break-system-packages \
            "pycari[fast] @ git+https://github.com/roman-dvorak/cari-reverse.git@${PYCARI_REF}" \
        || { echo "ERROR: pycari could not be installed with the github_token secret (does the token have read access to roman-dvorak/cari-reverse?)" >&2; exit 1; }; \
    else \
        mkdir -p -m 0700 ~/.ssh && ssh-keyscan github.com >> ~/.ssh/known_hosts 2>/dev/null && \
        pip3 install --break-system-packages \
            "pycari[fast] @ git+ssh://git@github.com/roman-dvorak/cari-reverse.git@${PYCARI_REF}" \
        || { echo "ERROR: pycari could not be installed. Build with a github_token secret or an SSH agent that can read cari-reverse (--ssh default), or pass --build-arg PYCARI=0 for a CARI-7 only image." >&2; exit 1; }; \
    fi

# Vytvořit ne-root uživatele (UID 10001, aby bylo jasné, že není root)
RUN useradd -m -u 10001 appuser

# Vytvořit a připravit workspace
RUN mkdir -p /app && chown -R appuser:appuser /app

WORKDIR /app

# Přepnout na appusera – od teď vše běží jako ne-root
USER appuser

# Copy backend and static files
COPY --chown=appuser:appuser cari_api.py pycari_dose.py config.json ./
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
# Cache zkompilovaných Numba kernelů pycari (site-packages nejsou zapisovatelné pro appusera)
ENV NUMBA_CACHE_DIR=/tmp/numba-cache

# Port
EXPOSE 8000

# Run FastAPI server
CMD ["uvicorn", "cari_api:app", "--host", "0.0.0.0", "--port", "8000"]
