from pathlib import Path
from typing import Literal
from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_ROOT = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    """Loads all configuration exclusively from backend/.env."""

    model_config = SettingsConfigDict(
        env_file=str(BACKEND_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    DATABASE_URL: str = "postgresql+psycopg://postgres:postgres@localhost:5432/abhyas_db"
    APP_HOST: str = "127.0.0.1"
    APP_PORT: int = 8000
    CORS_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173"
    STORAGE_PROVIDER: Literal["local", "s3"] = "local"
    AWS_ENDPOINT_URL_S3: str = ""
    AWS_ACCESS_KEY_ID: str = ""
    AWS_SECRET_ACCESS_KEY: str = ""
    AWS_REGION: str = "ap-southeast-1"
    S3_BUCKET_NAME: str = "uploads"
    UPLOAD_DIR: str = "./storage"
    MAX_UPLOAD_MB: int = 25
    DEFAULT_CANDIDATE_NAME: str = "Dhruv Mukati"
    AUTO_CREATE_TABLES: bool = True
    SQL_ECHO: bool = False
    TESSERACT_CMD: str = ""
    QUESTION_DPI: int = 300

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def storage_root(self) -> Path:
        raw = Path(self.UPLOAD_DIR)
        resolved = raw.resolve() if raw.is_absolute() else (BACKEND_ROOT / raw).resolve()
        resolved.mkdir(parents=True, exist_ok=True)
        (resolved / "pdfs").mkdir(parents=True, exist_ok=True)
        (resolved / "images").mkdir(parents=True, exist_ok=True)
        return resolved

    @property
    def max_upload_bytes(self) -> int:
        return max(1, self.MAX_UPLOAD_MB) * 1024 * 1024


settings = Settings()
