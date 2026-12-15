# Production image for Cloud Run: the FastAPI backend plus the built frontend in one service.
# Build context is the repository root. Build the frontend on the host first (npm run build
# reads the Firebase web config from frontend/.env.local and copies the word clips from
# public/audio), then build this image with Cloud Build; see deploy/README.md.
FROM python:3.12.15-slim

COPY --from=ghcr.io/astral-sh/uv:0.13.5 /uv /uvx /bin/

ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PROJECT_ENVIRONMENT=/opt/venv \
    PATH="/opt/venv/bin:$PATH" \
    PYTHONUNBUFFERED=1

WORKDIR /app

# No Tesseract and no test tools: the Question Generator runs locally, never on Cloud Run.
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --frozen --no-dev

COPY backend/alembic.ini ./
COPY backend/migrations ./migrations
COPY backend/app ./app
COPY frontend/dist /app/static

RUN useradd --uid 10001 --no-create-home app
USER app

ENV STATIC_DIR=/app/static
# Cloud Run sets PORT. Migrations run on every start; they are no-ops when up to date.
CMD ["sh", "-c", "alembic upgrade head && exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8080}"]
