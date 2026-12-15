from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from app.api.routes import courses, health, items, pool, reviews
from app.config import settings

# Everything is served under /api, so the Vite dev proxy locally and the built frontend in a
# deployment share one origin with the backend.
app = FastAPI(
    title="Revision Platform API",
    version="0.1.0",
    openapi_url="/api/openapi.json",
    docs_url="/api/docs",
    redoc_url=None,
)

app.include_router(health.router, prefix="/api")
app.include_router(courses.router, prefix="/api")
app.include_router(items.router, prefix="/api")
app.include_router(pool.router, prefix="/api")
app.include_router(reviews.router, prefix="/api")


def mount_site(target: FastAPI, directory: str) -> None:
    """Serve the built frontend at /. Mounted after the routers, so /api paths match first."""
    target.mount("/", StaticFiles(directory=directory, html=True), name="site")


if settings.static_dir:
    mount_site(app, settings.static_dir)
