from pydantic import BaseModel, EmailStr, Field, field_validator

from app.monitoring.network import validate_url


class Credentials(BaseModel):
    email: EmailStr
    password: str = Field(min_length=10, max_length=128)


class Register(Credentials):
    name: str = Field(min_length=1, max_length=80)


class Profile(BaseModel):
    name: str = Field(min_length=1, max_length=80)


class PasswordChange(BaseModel):
    current_password: str = Field(max_length=128)
    new_password: str = Field(min_length=10, max_length=128)


class MonitorInput(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    url: str = Field(max_length=2048)
    interval_seconds: int = 300
    timeout_seconds: int = Field(default=10, ge=2, le=30)
    expected_status: int = Field(default=200, ge=100, le=599)
    notify: bool = True

    @field_validator("name")
    @classmethod
    def name_not_blank(cls, value):
        if not value.strip():
            raise ValueError("name_required")
        return value.strip()

    @field_validator("url")
    @classmethod
    def url_public(cls, value):
        validate_url(value)
        return value

    @field_validator("interval_seconds")
    @classmethod
    def interval_valid(cls, value):
        if value not in (60, 300, 600, 900, 1800, 3600):
            raise ValueError("invalid_interval")
        return value


class Toggle(BaseModel):
    paused: bool


class Preferences(BaseModel):
    down: bool = True
    recovered: bool = True
    created: bool = True
    configuration: bool = True
