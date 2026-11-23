from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    """Runtime settings, read from environment variables (DATABASE_URL, ...)."""

    database_url: str
    # Development only (D41): the Firebase UID every request acts as. Unset outside development.
    auth_stub_uid: str | None = None

    # Question Generator (D39). No key means the generator cannot call Gemini.
    gemini_api_key: str | None = None
    # D39 asks for a stronger model than the grader's. On the free tier (D55) the Pro models
    # are closed to new keys, so this is the newest Flash model that answered (2026-11-16).
    gemini_generation_model: str = "gemini-3.6-flash"
    # Answer grading (D39, D61): the cheapest Flash tier. The same key grades answers, so on
    # the free tier only development test data may be graded (D26); real learners need Vertex AI.
    gemini_grading_model: str = "gemini-3.5-flash-lite"
    # Course materials, kept out of git (D28); see docker-compose.yml.
    slides_dir: str = "/slides"


settings = Settings()
