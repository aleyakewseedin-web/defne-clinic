from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    PROJECT_NAME: str = "Defne Family Clinic API"
    VERSION: str = "1.0.0"
    API_STR: str = "/api"
    SECRET_KEY: str = "temporary-dev-secret-key-change-in-production"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24
    CLINIC_TIMEZONE: str = "Europe/Istanbul"
    DATABASE_URL: str = "sqlite:///./defne_clinic.db"
    DEFAULT_BUFFER_MINUTES: int = 10
    BACK_TO_BACK_BREAK_MINUTES: int = 5

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore"
    )


settings = Settings()
