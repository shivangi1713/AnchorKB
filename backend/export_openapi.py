import json
from pathlib import Path

from app.config import Settings
from app.main import create_app

if __name__ == "__main__":
    settings = Settings(
        _env_file=None,
        api_environment="development",
        db_host="127.0.0.1",
        db_port=5432,
        db_name="anchorkb",
        db_runtime_user="anchorkb_runtime",
        db_runtime_password="openapi-export-only",
    )
    contract = Path(__file__).resolve().parents[1] / "docs" / "openapi.json"
    contract.write_text(
        json.dumps(create_app(settings).openapi(), indent=2) + "\n",
        encoding="utf-8",
        newline="\n",
    )
