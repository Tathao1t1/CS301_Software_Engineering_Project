from typing import Literal, Self

from pydantic import model_validator
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    """Runtime settings, read from environment variables (DATABASE_URL, ...)."""

    database_url: str
    # Where the app runs. Defaults to production so a deployment that forgets to set it gets
    # the strict checks below; docker-compose.yml sets development and the tests set test.
    app_env: Literal["development", "test", "production"] = "production"

    # Sign-in (D19, D62). The Firebase project whose ID tokens are accepted.
    firebase_project_id: str | None = None
    # Development only: set when tokens come from the Firebase Auth Emulator, which does not
    # sign them. Same variable name the Firebase SDKs use.
    firebase_auth_emulator_host: str | None = None
    # Development only (D41): requests without a token act as this Firebase UID.
    auth_stub_uid: str | None = None

    # Question Generator (D39). No key means the generator cannot call Gemini.
    gemini_api_key: str | None = None
    # D39 asks for a stronger model than the grader's. On the free tier (D55) the Pro models
    # are closed to new keys, so this is the newest Flash model that answered (2026-11-16).
    gemini_generation_model: str = "gemini-3.6-flash"
    # Answer grading (D39, D61): the cheapest Flash tier, on the same free-tier key. Real
    # learners' answers are graded on the free tier too, with a notice at sign-in (D65).
    gemini_grading_model: str = "gemini-3.5-flash-lite"
    # Course materials, kept out of git (D28); see docker-compose.yml.
    slides_dir: str = "/slides"
    # Serve rendered slide pages to learners (D71). Off by default: whole slides reach learners
    # only where the professor has agreed; quotes and slide numbers show either way.
    show_slides: bool = False
    # Deployment only: the built frontend (frontend/dist), served at / next to /api so one
    # Cloud Run service serves the whole app (deploy/Dockerfile sets it). Unset locally, where
    # Vite serves the frontend.
    static_dir: str | None = None

    @model_validator(mode="after")
    def _real_sign_in_in_production(self) -> Self:
        """Refuse to start a production server that would accept unverified identities."""
        if self.app_env != "production":
            return self
        if self.auth_stub_uid is not None:
            raise ValueError("AUTH_STUB_UID must not be set in production.")
        if self.firebase_auth_emulator_host:
            raise ValueError("FIREBASE_AUTH_EMULATOR_HOST must not be set in production.")
        if self.firebase_project_id is None:
            raise ValueError("FIREBASE_PROJECT_ID must be set in production.")
        return self


settings = Settings()
