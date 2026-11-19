# htr-service: page segmentation + the deployed fine-tuned TrOCR model, CPU only.
# Build from htr/ (the deployed models must exist at models/current and models/small):
#   docker build -t gradewise-htr htr
# Works as a Hugging Face Docker Space (port 7860) or any container host with >= 2 GB RAM.
FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /srv
# CPU-only PyTorch in its own layer (cached across code and requirement changes).
RUN pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu
COPY requirements-service.txt .
RUN pip install --no-cache-dir -r requirements-service.txt
COPY gradewise_htr gradewise_htr
COPY models/current models/current
# first-pass model of the small->base cascade (HTR_FAST_MODEL=none disables it)
COPY models/small models/small
RUN useradd -m app && chown -R app /srv
USER app
ENV HTR_MODEL=/srv/models/current PORT=7860 OMP_NUM_THREADS=2
EXPOSE 7860
# Set HTR_SERVICE_TOKEN in the host's secrets whenever the service is reachable from the internet.
CMD ["sh", "-c", "uvicorn gradewise_htr.service:app --host 0.0.0.0 --port ${PORT}"]
