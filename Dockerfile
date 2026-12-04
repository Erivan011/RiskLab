FROM python:3.12-slim

# Security: non-root user
RUN useradd -m -s /bin/bash appuser
WORKDIR /app
USER appuser

# Security: copy without root
COPY --chown=appuser:appuser requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY --chown=appuser:appuser src/ src/
COPY --chown=appuser:appuser tests/ tests/ 2>/dev/null || true

# Security: health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/health')" || exit 1

EXPOSE 8000
CMD ["uvicorn", "rixlab_risk.api.app:app", "--host", "0.0.0.0", "--port", "8000"]