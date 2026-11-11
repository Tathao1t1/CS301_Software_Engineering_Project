from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    """Runtime settings, read from environment variables (DATABASE_URL, ...)."""

    database_url: str


settings = Settings()
