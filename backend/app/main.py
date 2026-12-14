from fastapi import FastAPI

from app.api.routes import courses, health, items, pool, reviews

# Everything is served under /api so the Vite dev proxy and, later, the Firebase Hosting
# rewrite to Cloud Run can forward one path prefix.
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
