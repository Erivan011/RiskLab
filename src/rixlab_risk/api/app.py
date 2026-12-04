"""FastAPI application for RixLab Risk Engine."""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from rixlab_risk.api.routes import router as risk_router

app = FastAPI(
    title="RixLab Risk Engine",
    version="2.0.0",
    description="Quantitative risk analytics API",
)

# CORS for local development
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Configure properly for production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include routers
app.include_router(risk_router)


@app.get("/health")
async def health_check():
    """Health check endpoint."""
    return {"status": "healthy", "version": "2.0.0"}


@app.get("/docs")
async def docs_redirect():
    """Redirect to Swagger UI."""
    from fastapi.responses import RedirectResponse
    return RedirectResponse("/docs/html")