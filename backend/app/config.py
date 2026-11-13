from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    """Runtime settings, read from environment variables (DATABASE_URL, ...)."""

    database_url: str
    # Development only (D41): the Firebase UID every request acts as. Unset outside development.
    auth_stub_uid: str | None = None


settings = Settings()
