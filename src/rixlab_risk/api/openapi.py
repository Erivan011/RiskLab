"""Swagger/OpenAPI configuration for RixLab API."""
from fastapi.openapi.docs import get_swagger_ui_html
from fastapi.openapi.utils import get_openapi


def custom_openapi(app):
    """Generate custom OpenAPI schema."""
    if app.openapi_schema:
        return app.openapi_schema
    
    openapi_schema = get_openapi(
        title="RixLab Risk Engine API",
        version="2.0.0",
        description="Quantitative risk analytics API",
        routes=app.routes,
    )
    
    openapi_schema["info"]["contact"] = {
        "name": "Erivan Santos",
        "url": "https://github.com/Erivan011",
    }
    
    openapi_schema["servers"] = [
        {"url": "http://localhost:8000", "description": "Local development"},
        {"url": "https://api.rixlab.com", "description": "Production"},
    ]
    
    app.openapi_schema = openapi_schema
    return app.openapi_schema